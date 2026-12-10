function clientOrderEvent(order) {
  const body = commonOrderEvent(order);
  body.paymentStatus = paymentStatus(order);
  if (order.status === 'READY' || order.status === 'ISSUED') {
    body.pickupCode = order.pickupCode;
  }
  return body;
}

function pointOrderEvent(order) {
  return commonOrderEvent(order);
}

function feedItem(order) {
  return {
    orderId: order.id,
    status: order.status,
    revision: order.revision,
    updatedAt: iso(order.updatedAt),
    printPointId: order.printPoint.id,
    printPoint: { name: order.printPoint.name },
    total: order.total,
    bindingType: order.bindingType || null,
    bindingPrice: order.bindingPrice || 0,
    commissionBps: order.commissionBps,
    commissionAmount: order.commissionAmount,
  };
}

function readyNotice(order) {
  return {
    orderId: order.id,
    revision: order.revision,
    printPoint: {
      name: order.printPoint.name,
      address: order.printPoint.address,
    },
    pickupCode: order.pickupCode,
  };
}

function visibleToPoint(order) {
  if (order.status === 'PAID' || order.status === 'PRINTING' || order.status === 'READY' || order.status === 'ISSUED') {
    return true;
  }
  return order.status === 'CANCELLED' && order.payment && order.payment.status === 'REFUNDED';
}

function commonOrderEvent(order) {
  return {
    orderId: order.id,
    status: order.status,
    revision: order.revision,
    updatedAt: iso(order.updatedAt),
    printPoint: {
      name: order.printPoint.name,
      address: order.printPoint.address,
    },
    total: order.total,
    bindingType: order.bindingType || null,
    bindingPrice: order.bindingPrice || 0,
    commissionBps: order.commissionBps,
    commissionAmount: order.commissionAmount,
  };
}

function paymentStatus(order) {
  if (!order.payment || order.payment.status === 'PENDING') {
    return null;
  }
  return order.payment.status;
}

function iso(value) {
  return value instanceof Date ? value.toISOString() : value;
}

module.exports = {
  clientOrderEvent,
  pointOrderEvent,
  feedItem,
  readyNotice,
  visibleToPoint,
};
