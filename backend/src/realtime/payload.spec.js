const { clientOrderEvent, pointOrderEvent, readyNotice } = require('./payload');

const order = {
  id: 'order-1',
  status: 'READY',
  revision: 4,
  updatedAt: new Date('2026-12-10T00:00:00.000Z'),
  total: 25000,
  bindingType: 'GLUE',
  bindingPrice: 15000,
  commissionBps: 0,
  commissionAmount: 0,
  pickupCode: '123456',
  printPoint: { id: 'point-1', name: 'Лист', address: 'Кирова, 20', ownerId: 'owner-1' },
  payment: { status: 'SUCCEEDED', amount: 25000 },
};

describe('socket payloads', () => {
  it('gives the pickup code only to the client', () => {
    expect(clientOrderEvent(order).pickupCode).toBe('123456');
    expect(pointOrderEvent(order).pickupCode).toBeUndefined();
    expect(pointOrderEvent(order).paymentStatus).toBeUndefined();
    expect(pointOrderEvent(order).commissionAmount).toBe(0);
  });

  it('builds the ready notice for the client banner', () => {
    expect(readyNotice(order)).toEqual({
      orderId: 'order-1',
      revision: 4,
      printPoint: { name: 'Лист', address: 'Кирова, 20' },
      pickupCode: '123456',
    });
  });
});
