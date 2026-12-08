import { createServer } from 'node:http';
import { Server } from 'socket.io';

const statuses = ['CREATED', 'PAID', 'PRINTING', 'READY', 'ISSUED'];
const main = makeOrder('b50fd71b-f479-49d5-9205-c8337092f3dd');
const incoming = makeOrder('a3f2a765-d995-4f34-955d-a024a803a9b5');
const orders = new Map([[main.orderId, main], [incoming.orderId, incoming]]);
const printPoint = { name: 'CopyHouse', address: 'ул. Кирова, 12' };
const printPointId = 'ae3b39f1-0c53-47c0-8497-60a67230a335';
const pickupCode = '481059';
const roles = new Map([['demo-client', 'CLIENT'], ['demo-point', 'PrintProvider'], ['demo-admin', 'ADMIN']]);

const http = createServer();
const io = new Server(http, { transports: ['websocket'], serveClient: false, maxHttpBufferSize: 1024 });
const realtime = io.of('/realtime');

realtime.on('connection', (socket) => {
  const role = roles.get(socket.handshake.auth.token);
  if (!role) {
    socket.emit('error', { code: 'UNAUTHORIZED', message: 'Требуется авторизация' });
    socket.disconnect();
    return;
  }

  socket.on('subscribe', (request) => {
    if (request?.channel === 'point-orders') {
      if (role !== 'PrintProvider') return forbidden(socket);
      socket.data.subscription = { channel: 'point-orders' };
    } else if (request?.channel === 'order') {
      if (role === 'ADMIN') return forbidden(socket);
      const order = orders.get(request.orderId);
      if (role === 'CLIENT' && order !== main) {
        return socket.emit('error', { code: 'ORDER_NOT_OWNER', message: 'Заказ принадлежит другому пользователю' });
      }
      if (!order) return socket.emit('error', { code: 'NOT_FOUND', message: 'Не найдено' });
      if (role === 'PrintProvider' && !visibleToPoint(order)) {
        return socket.emit('error', { code: 'ORDER_NOT_VISIBLE', message: 'Неоплаченный заказ точка не видит' });
      }
      socket.data.subscription = { channel: 'order', orderId: order.orderId };
    } else {
      return forbidden(socket);
    }

    socket.emit('subscribed', socket.data.subscription);
    sendSnapshot(socket);
  });

  socket.on('demo:command', (command) => {
    if (!socket.data.subscription) return;
    if (command === 'disconnect') return socket.conn.close();
    if (role !== 'CLIENT') return;

    if (command === 'reset') {
      for (const order of orders.values()) transition(order, 'CREATED', null);
      for (const viewer of realtime.sockets.values()) sendSnapshot(viewer);
      return;
    }
    if (command === 'new-order' && incoming.status === 'CREATED') {
      publish(transition(incoming, 'PAID', 'SUCCEEDED'));
    }
    if (command === 'payment-failure' && main.status === 'CREATED') {
      publish(transition(main, 'CREATED', 'FAILED'));
    }
    if (command === 'next' && main.status !== 'ISSUED') {
      publish(transition(main, statuses[statuses.indexOf(main.status) + 1], 'SUCCEEDED'));
    }
  });
});

http.listen(3101, '127.0.0.1', () => console.log('Mock Socket.IO: http://127.0.0.1:3101/realtime'));

function makeOrder(orderId) {
  return { orderId, revision: 1, status: 'CREATED', paymentStatus: null, updatedAt: new Date().toISOString() };
}

function transition(order, status, paymentStatus) {
  if (order.status === status && order.paymentStatus === paymentStatus) return null;
  Object.assign(order, { status, paymentStatus, revision: order.revision + 1, updatedAt: new Date().toISOString() });
  return order;
}

function visibleToPoint(order) {
  return ['PAID', 'PRINTING', 'READY', 'ISSUED'].includes(order.status) ||
    (order.status === 'CANCELLED' && order.paymentStatus === 'REFUNDED');
}

function orderFields({ orderId, status, revision, updatedAt }) {
  return { orderId, status, revision, updatedAt, total: 25000, bindingType: 'GLUE', bindingPrice: 15000,
    commissionBps: 0, commissionAmount: 0 };
}

function orderView(socket, order) {
  const view = { ...orderFields(order), printPoint };
  if (socket.handshake.auth.token === 'demo-client') {
    view.paymentStatus = order.paymentStatus;
    if (order.status === 'READY' || order.status === 'ISSUED') view.pickupCode = pickupCode;
  }
  return view;
}

function pointRow(order) {
  return { ...orderFields(order), printPointId, printPoint: { name: printPoint.name } };
}

function sendSnapshot(socket) {
  const subscription = socket.data.subscription;
  if (subscription?.channel === 'point-orders') {
    socket.emit('point.orders.snapshot', { channel: 'point-orders', orders: [...orders.values()].filter(visibleToPoint).map(pointRow) });
  } else if (subscription?.channel === 'order') {
    const order = orders.get(subscription.orderId);
    if (socket.handshake.auth.token === 'demo-client' || visibleToPoint(order)) {
      socket.emit('order.snapshot', orderView(socket, order));
    }
  }
}

function publish(order) {
  if (!order) return;
  for (const socket of realtime.sockets.values()) {
    const subscription = socket.data.subscription;
    if (subscription?.channel === 'order' && subscription.orderId === order.orderId &&
        (socket.handshake.auth.token === 'demo-client' || visibleToPoint(order))) {
      socket.emit('order.status.changed', orderView(socket, order));
    }
    if (subscription?.channel === 'point-orders' && visibleToPoint(order)) {
      socket.emit('point.order.updated', pointRow(order));
    }
  }
}

function forbidden(socket) {
  socket.emit('error', { code: 'FORBIDDEN', message: 'Недостаточно прав' });
}
