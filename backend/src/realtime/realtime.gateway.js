const { Server } = require('socket.io');
const { Injectable, Inject } = require('@nestjs/common');
const { RealtimeService, socketError } = require('./realtime.service');
const { clientOrderEvent, pointOrderEvent, feedItem, readyNotice, visibleToPoint } = require('./payload');

@Injectable()
class RealtimeGateway {
  constructor(realtime) {
    this.realtime = realtime;
    this.orderRooms = new Map();
    this.feeds = new Map();
  }

  attach(httpServer) {
    this.io = new Server(httpServer, { cors: { origin: true } });
    this.realtime.attach(this);
    this.io.of('/realtime').on('connection', (socket) => {
      socket.onAny((event, body) => {
        this.onEvent(socket, event, body).catch((error) => {
          console.error(error);
          socket.emit('error', socketError('INTERNAL_ERROR'));
        });
      });
      socket.on('disconnect', () => {
        this.forget(socket);
      });
    });
  }

  async onEvent(socket, event, body) {
    const token = socket.handshake && socket.handshake.auth && socket.handshake.auth.token;
    const user = await this.realtime.authenticate(token);
    if (!user) {
      socket.emit('error', socketError('UNAUTHORIZED'));
      socket.disconnect(true);
      return;
    }
    if (event !== 'subscribe') {
      return;
    }
    const result = await this.realtime.subscribe(user, body || {});
    if (result.error) {
      socket.emit('error', socketError(result.error));
      return;
    }
    socket.data.user = user;
    this.join(socket, result.room);
    socket.emit('subscribed', result.subscribed);
    socket.emit(result.snapshot.event, result.snapshot.body);
  }

  join(socket, room) {
    this.forget(socket);
    if (room.type === 'order') {
      const set = this.orderRooms.get(room.orderId) || new Set();
      set.add(socket);
      this.orderRooms.set(room.orderId, set);
      socket.data.room = room;
      return;
    }
    const set = this.feeds.get(room.userId) || new Set();
    set.add(socket);
    this.feeds.set(room.userId, set);
    socket.data.room = room;
  }

  forget(socket) {
    const room = socket.data && socket.data.room;
    if (!room) {
      return;
    }
    const map = room.type === 'order' ? this.orderRooms : this.feeds;
    const key = room.type === 'order' ? room.orderId : room.userId;
    const set = map.get(key);
    if (set) {
      set.delete(socket);
      if (set.size === 0) {
        map.delete(key);
      }
    }
    socket.data.room = null;
  }

  publish(order, kind) {
    const clientEvent = kind === 'created' ? 'order.snapshot' : 'order.status.changed';
    const tellClient = kind === 'created' || kind === 'payment_failed' || kind === 'client_cancel' || kind === 'paid' || kind === 'status' || kind === 'ready' || kind === 'point_cancel';
    const tellPointRoom = kind === 'status' || kind === 'ready' || kind === 'point_cancel';
    const tellFeed = kind === 'paid' || tellPointRoom;
    for (const socket of this.orderRooms.get(order.id) || []) {
      const role = socket.data.user && socket.data.user.role;
      if (role === 'CLIENT' && tellClient) {
        socket.emit(clientEvent, clientOrderEvent(order));
      }
      if (role === 'PrintProvider' && tellPointRoom) {
        socket.emit('order.status.changed', pointOrderEvent(order));
      }
    }
    if (tellFeed && visibleToPoint(order)) {
      const item = feedItem(order);
      for (const socket of this.feeds.get(order.printPoint.ownerId) || []) {
        socket.emit('point.order.updated', item);
      }
    }
    if (kind === 'ready') {
      const notice = readyNotice(order);
      for (const socket of this.orderRooms.get(order.id) || []) {
        if (socket.data.user && socket.data.user.role === 'CLIENT') {
          socket.emit('notification.ready', notice);
        }
      }
    }
  }
}

Inject(RealtimeService)(RealtimeGateway, undefined, 0);

module.exports = { RealtimeGateway };
