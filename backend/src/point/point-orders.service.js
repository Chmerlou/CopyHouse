const { randomInt } = require('crypto');
const { Injectable, Inject } = require('@nestjs/common');
const { PrismaService } = require('../prisma/prisma.service');
const { apiError } = require('../common/api-error');
const { isUuid } = require('../common/ids');
const { parseDate, parseSort } = require('../common/list-query');
const { pageResult, parseLimit, parsePage } = require('../common/pagination');
const { toOrderPoint } = require('../orders/orders.service');
const { visibleToPoint } = require('../realtime/payload');
const { RealtimeService } = require('../realtime/realtime.service');

const LETTER_SENDER = 'CopyHouse <noreply@copyhouse.local>';

const OPEN_STATUSES = ['PAID', 'PRINTING', 'READY', 'ISSUED'];

@Injectable()
class PointOrdersService {
  constructor(prisma, realtime) {
    this.prisma = prisma;
    this.realtime = realtime || { publish() { return Promise.resolve(); } };
  }

  async list(user, query) {
    const page = parsePage(query && query.page);
    const limit = parseLimit(query && query.limit);
    const status = parseVisibleStatus(query && query.status);
    const createdFrom = parseDate(query && query.createdFrom, 'createdFrom');
    const createdTo = parseDate(query && query.createdTo, 'createdTo');
    const sortOrder = parseSort(query);
    const where = visibleOrdersWhere(user.id, status);
    if (createdFrom || createdTo) {
      where.createdAt = {};
      if (createdFrom) where.createdAt.gte = createdFrom;
      if (createdTo) where.createdAt.lte = createdTo;
    }
    if (query && query.printPointId !== undefined && query.printPointId !== '') {
      where.printPointId = await this.ownPointId(user, query.printPointId);
    }
    const [orders, totalItems] = await Promise.all([
      this.prisma.order.findMany({
        where,
        include: pointInclude,
        orderBy: { createdAt: sortOrder },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.order.count({ where }),
    ]);
    return pageResult(orders.map(toOrderPoint), totalItems, page, limit);
  }

  async getOne(user, orderId) {
    const order = await this.ownOrder(user, orderId);
    if (!visibleToPoint(order)) {
      throw apiError('ORDER_NOT_VISIBLE');
    }
    return toOrderPoint(order);
  }

  async start(user, orderId) {
    const order = await this.ownOrder(user, orderId);
    if (order.status !== 'PAID') throw apiError('INVALID_STATUS_TRANSITION');
    const updated = await this.changeStatus(order.id, { status: 'PRINTING' }, 'status');
    return toOrderPoint(updated);
  }

  async ready(user, orderId) {
    const order = await this.ownOrder(user, orderId);
    if (order.status !== 'PRINTING') throw apiError('INVALID_STATUS_TRANSITION');
    const updated = await this.assignCode(order);
    await this.realtime.publish(updated.id, 'ready');
    return toOrderPoint(updated);
  }

  async issue(user, orderId, body) {
    const order = await this.ownOrder(user, orderId);
    if (order.status === 'ISSUED') throw apiError('ORDER_ALREADY_ISSUED');
    if (order.status !== 'READY') throw apiError('INVALID_STATUS_TRANSITION');
    const code = body && typeof body.code === 'string' ? body.code.trim() : '';
    if (!/^\d{6}$/.test(code)) {
      throw apiError('VALIDATION_ERROR', { message: 'Код выдачи должен состоять из 6 цифр' });
    }
    if (code !== order.pickupCode) throw apiError('INVALID_PICKUP_CODE');
    const updated = await this.changeStatus(order.id, { status: 'ISSUED' }, 'status');
    return toOrderPoint(updated);
  }

  async cancel(user, orderId, body) {
    const reason = body && typeof body.reason === 'string' ? body.reason.trim() : '';
    if (!reason || reason.length > 500) {
      throw apiError('VALIDATION_ERROR', {
        details: [{ field: 'reason', message: 'Укажите причину отмены' }],
      });
    }
    const order = await this.ownOrder(user, orderId);
    if (order.status !== 'PAID' && order.status !== 'PRINTING') {
      throw apiError('ORDER_NOT_CANCELLABLE');
    }
    const updated = await this.prisma.$transaction(async (tx) => {
      if (order.payment && order.payment.status === 'SUCCEEDED') {
        await tx.payment.update({
          where: { id: order.payment.id },
          data: { status: 'REFUNDED' },
        });
      }
      const row = await tx.order.update({
        where: { id: order.id },
        data: { status: 'CANCELLED', cancelReason: reason, revision: { increment: 1 } },
        include: pointInclude,
      });
      await tx.orderEvent.create({
        data: { orderId: row.id, revision: row.revision, kind: 'point_cancel' },
      });
      return row;
    });
    await this.realtime.publish(updated.id, 'point_cancel');
    return toOrderPoint(updated);
  }

  async changeStatus(orderId, data, kind) {
    const updated = await this.prisma.$transaction(async (tx) => {
      const row = await tx.order.update({
        where: { id: orderId },
        data: { ...data, revision: { increment: 1 } },
        include: pointInclude,
      });
      await tx.orderEvent.create({
        data: { orderId: row.id, revision: row.revision, kind },
      });
      return row;
    });
    await this.realtime.publish(updated.id, kind);
    return updated;
  }

  async ownPointId(user, printPointId) {
    if (!isUuid(printPointId)) throw apiError('PRINT_POINT_NOT_FOUND');
    const point = await this.prisma.printPoint.findUnique({ where: { id: printPointId } });
    if (!point) throw apiError('PRINT_POINT_NOT_FOUND');
    if (point.ownerId !== user.id) throw apiError('PRINT_POINT_NOT_OWNER');
    return point.id;
  }

  async ownOrder(user, orderId) {
    if (!isUuid(orderId)) throw apiError('NOT_FOUND');
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      include: pointInclude,
    });
    if (!order) throw apiError('NOT_FOUND');
    if (!order.printPoint || order.printPoint.ownerId !== user.id) {
      throw apiError('ORDER_NOT_IN_POINT');
    }
    return order;
  }

  async assignCode(order) {
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const pickupCode = String(randomInt(0, 1000000)).padStart(6, '0');
      try {
        return await this.prisma.$transaction(async (tx) => {
          const row = await tx.order.update({
            where: { id: order.id, status: 'PRINTING' },
            data: { status: 'READY', pickupCode, revision: { increment: 1 } },
            include: pointInclude,
          });
          await tx.orderEvent.create({
            data: { orderId: row.id, revision: row.revision, kind: 'ready' },
          });
          await tx.notification.create({
            data: {
              orderId: row.id,
              type: 'READY',
              recipientEmail: row.user.email,
              sender: LETTER_SENDER,
              subject: 'Заказ готов',
              body: `Заказ готов. Заберите его по коду ${pickupCode} в точке ${row.printPoint.name} по адресу ${row.printPoint.address}.`,
            },
          });
          return row;
        });
      } catch (error) {
        if (error?.code === 'P2025') throw apiError('INVALID_STATUS_TRANSITION');
        if (!error || error.code !== 'P2002') throw error;
        const target = error.meta && error.meta.target;
        const fields = Array.isArray(target) ? target.join(' ') : String(target || '');
        if (!fields.includes('pickup')) throw error;
      }
    }
    throw apiError('INTERNAL_ERROR');
  }
}

const pointInclude = { printPoint: true, document: true, payment: true, user: true };

function visibleOrdersWhere(ownerId, status) {
  const owner = { printPoint: { ownerId } };
  if (!status) {
    return {
      ...owner,
      OR: [
        { status: { in: OPEN_STATUSES } },
        { status: 'CANCELLED', payment: { status: 'REFUNDED' } },
      ],
    };
  }
  if (status === 'CANCELLED') {
    return { ...owner, status: 'CANCELLED', payment: { status: 'REFUNDED' } };
  }
  return { ...owner, status };
}

function parseVisibleStatus(value) {
  if (value === undefined || value === null || value === '') return '';
  if (value === 'CREATED') {
    throw apiError('VALIDATION_ERROR', {
      details: [{ field: 'status', message: 'Неоплаченный заказ точка не видит' }],
    });
  }
  if (![...OPEN_STATUSES, 'CANCELLED'].includes(value)) {
    throw apiError('VALIDATION_ERROR', {
      details: [{ field: 'status', message: 'Неизвестный статус заказа' }],
    });
  }
  return value;
}

Inject(PrismaService)(PointOrdersService, undefined, 0);
Inject(RealtimeService)(PointOrdersService, undefined, 1);

module.exports = { PointOrdersService };
