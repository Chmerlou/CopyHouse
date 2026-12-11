const { PointOrdersService } = require('./point-orders.service');

const ORDER = {
  id: '11111111-1111-4111-8111-111111111201',
  status: 'PAID',
  createdAt: new Date('2026-11-26T10:00:00.000Z'),
  updatedAt: new Date('2026-11-26T10:00:00.000Z'),
  printPoint: { id: 'point-1', name: 'Лист', city: 'Калуга', address: 'Кирова, 20', ownerId: 'owner-1' },
  document: { id: 'doc-1', originalName: 'a.pdf', pageCount: 2 },
  colorMode: 'BW',
  copies: 1,
  pageCount: 2,
  unitPrice: 500,
  subtotal: 1000,
  commissionBps: 0,
  commissionAmount: 0,
  total: 1000,
  currency: 'RUB',
  payment: null,
  pickupCode: null,
};

describe('PointOrdersService list', () => {
  function createService() {
    const prisma = {
      order: {
        findMany: jest.fn().mockResolvedValue([ORDER]),
        count: jest.fn().mockResolvedValue(1),
      },
    };
    return { service: new PointOrdersService(prisma), prisma };
  }

  it('hides unpaid orders and sorts new ones first', async () => {
    const { service, prisma } = createService();

    const page = await service.list({ id: 'owner-1' }, {});

    expect(prisma.order.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: {
        printPoint: { ownerId: 'owner-1' },
        OR: [
          { status: { in: ['PAID', 'PRINTING', 'READY', 'ISSUED'] } },
          { status: 'CANCELLED', payment: { status: 'REFUNDED' } },
        ],
      },
      orderBy: { createdAt: 'desc' },
    }));
    expect(page.items[0].pickupCode).toBeUndefined();
  });

  it('applies the date range and ascending sort', async () => {
    const { service, prisma } = createService();

    await service.list({ id: 'owner-1' }, {
      createdFrom: '2026-11-01T00:00:00.000Z',
      createdTo: '2026-11-30T23:59:59.000Z',
      sortBy: 'createdAt',
      sortOrder: 'asc',
    });

    expect(prisma.order.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({
        createdAt: {
          gte: new Date('2026-11-01T00:00:00.000Z'),
          lte: new Date('2026-11-30T23:59:59.000Z'),
        },
      }),
      orderBy: { createdAt: 'asc' },
    }));
  });

  it('rejects a filter for an unpaid order before reading orders', async () => {
    const { service, prisma } = createService();

    await expect(service.list({ id: 'owner-1' }, { status: 'CREATED' })).rejects.toMatchObject({
      response: { code: 'VALIDATION_ERROR', statusCode: 400 },
    });
    expect(prisma.order.findMany).not.toHaveBeenCalled();
  });

  it('hides an unpaid order card with its own code', async () => {
    const prisma = {
      order: {
        findUnique: jest.fn().mockResolvedValue({ ...ORDER, status: 'CREATED' }),
      },
    };
    const service = new PointOrdersService(prisma);

    await expect(service.getOne({ id: 'owner-1' }, ORDER.id)).rejects.toMatchObject({
      response: { code: 'ORDER_NOT_VISIBLE', statusCode: 404 },
    });
  });

  it('rejects an unknown sort field before reading orders', async () => {
    const { service, prisma } = createService();

    await expect(service.list({ id: 'owner-1' }, { sortBy: 'total' })).rejects.toMatchObject({
      response: { code: 'VALIDATION_ERROR', statusCode: 400 },
    });
    expect(prisma.order.findMany).not.toHaveBeenCalled();
  });
});

it('rejects a ready transition already completed by another employee', async () => {
  const update = jest.fn().mockRejectedValue(Object.assign(new Error('No matching order'), { code: 'P2025' }));
  const tx = { order: { update }, orderEvent: { create: jest.fn() }, notification: { create: jest.fn() } };
  const prisma = {
    order: { findUnique: jest.fn().mockResolvedValue({ ...ORDER, status: 'PRINTING' }) },
    $transaction: (callback) => callback(tx),
  };
  const realtime = { publish: jest.fn() };

  await expect(new PointOrdersService(prisma, realtime).ready({ id: 'owner-1' }, ORDER.id)).rejects.toMatchObject({
    response: { statusCode: 409, code: 'INVALID_STATUS_TRANSITION' },
  });
  expect(update).toHaveBeenCalledWith(expect.objectContaining({ where: { id: ORDER.id, status: 'PRINTING' } }));
  expect(tx.orderEvent.create).not.toHaveBeenCalled();
  expect(tx.notification.create).not.toHaveBeenCalled();
  expect(realtime.publish).not.toHaveBeenCalled();
});
