const { Injectable, Inject } = require('@nestjs/common');
const { JwtService } = require('@nestjs/jwt');
const { PrismaService } = require('../prisma/prisma.service');
const { errorBody } = require('../common/api-error');
const { isUuid } = require('../common/ids');
const { tokenVersionMatches } = require('../auth/jwt.strategy');
const { toUser } = require('../common/user-input');
const {
  clientOrderEvent,
  pointOrderEvent,
  feedItem,
  visibleToPoint,
} = require('./payload');

const orderInclude = { printPoint: true, payment: true };

@Injectable()
class RealtimeService {
  constructor(prisma, jwt) {
    this.prisma = prisma;
    this.jwt = jwt;
    this.gateway = null;
  }

  attach(gateway) {
    this.gateway = gateway;
  }

  async publish(orderId, kind) {
    if (!this.gateway) {
      return;
    }
    try {
      const order = await this.prisma.order.findUnique({
        where: { id: orderId },
        include: orderInclude,
      });
      if (!order) {
        return;
      }
      this.gateway.publish(order, kind);
    } catch (error) {
      console.error(error);
    }
  }

  async authenticate(token) {
    if (!token || typeof token !== 'string') {
      return null;
    }
    let payload;
    try {
      payload = await this.jwt.verifyAsync(token);
    } catch {
      return null;
    }
    if (!payload || typeof payload.sub !== 'string') {
      return null;
    }
    const user = await this.prisma.user.findUnique({ where: { id: payload.sub } });
    if (!user || !tokenVersionMatches(payload, user)) {
      return null;
    }
    return toUser(user);
  }

  async subscribe(user, body) {
    const channel = body && body.channel;
    if (channel === 'point-orders') {
      if (!user || user.role !== 'PrintProvider') {
        return { error: 'FORBIDDEN' };
      }
      const orders = await this.prisma.order.findMany({
        where: {
          printPoint: { ownerId: user.id },
          OR: [
            { status: { in: ['PAID', 'PRINTING', 'READY', 'ISSUED'] } },
            { status: 'CANCELLED', payment: { status: 'REFUNDED' } },
          ],
        },
        include: orderInclude,
        orderBy: { createdAt: 'desc' },
      });
      return {
        room: { type: 'feed', userId: user.id },
        subscribed: { channel: 'point-orders' },
        snapshot: { event: 'point.orders.snapshot', body: { channel: 'point-orders', orders: orders.map(feedItem) } },
      };
    }
    if (channel !== 'order' || !isUuid(body && body.orderId)) {
      return { error: 'NOT_FOUND' };
    }
    if (!user || user.role === 'ADMIN') {
      return { error: 'FORBIDDEN' };
    }
    const order = await this.prisma.order.findUnique({
      where: { id: body.orderId },
      include: orderInclude,
    });
    if (!order) {
      return { error: 'NOT_FOUND' };
    }
    if (user.role === 'CLIENT') {
      if (order.userId !== user.id) {
        return { error: 'ORDER_NOT_OWNER' };
      }
    } else if (user.role === 'PrintProvider') {
      if (!order.printPoint || order.printPoint.ownerId !== user.id) {
        return { error: 'ORDER_NOT_IN_POINT' };
      }
      if (!visibleToPoint(order)) {
        return { error: 'ORDER_NOT_VISIBLE' };
      }
    } else {
      return { error: 'FORBIDDEN' };
    }
    const projection = user.role === 'CLIENT' ? clientOrderEvent(order) : pointOrderEvent(order);
    return {
      room: { type: 'order', orderId: order.id },
      subscribed: { channel: 'order', orderId: order.id },
      snapshot: { event: 'order.snapshot', body: projection },
    };
  }
}

function socketError(code) {
  const body = errorBody(code);
  return { code: body.code, message: body.message };
}

Inject(PrismaService)(RealtimeService, undefined, 0);
Inject(JwtService)(RealtimeService, undefined, 1);

module.exports = { RealtimeService, socketError, orderInclude };
