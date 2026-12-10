const POSTGRES_INT_MAX = 2147483647;

function rateFor(colorMode, point) {
  if (colorMode === 'BW') {
    return point.pricePerPageBw;
  }
  if (colorMode === 'COLOR') {
    return point.pricePerPageColor;
  }
  return null;
}

function calculatePrice({ pageCount, copies, unitPrice, commissionBps, bindingPrice = 0 }) {
  if (!Number.isInteger(pageCount) || pageCount < 1) {
    return { ok: false };
  }
  if (!Number.isInteger(copies) || copies < 1 || copies > 100) {
    return { ok: false };
  }
  if (!Number.isInteger(unitPrice) || unitPrice < 0) {
    return { ok: false };
  }
  if (!Number.isInteger(commissionBps) || commissionBps < 0) {
    return { ok: false };
  }
  if (!Number.isInteger(bindingPrice) || bindingPrice < 0) {
    return { ok: false };
  }

  const subtotal = pageCount * copies * unitPrice;
  const commissionBase = subtotal + bindingPrice;
  const commissionAmount = Math.floor((commissionBase * commissionBps) / 10000);
  const total = commissionBase;
  if (
    !Number.isSafeInteger(subtotal) ||
    !Number.isSafeInteger(commissionBase) ||
    !Number.isSafeInteger(commissionAmount) ||
    subtotal > POSTGRES_INT_MAX ||
    commissionBase > POSTGRES_INT_MAX ||
    commissionAmount > POSTGRES_INT_MAX ||
    total > POSTGRES_INT_MAX
  ) {
    return { ok: false };
  }

  return {
    ok: true,
    unitPrice,
    subtotal,
    printSubtotal: subtotal,
    bindingPrice,
    commissionBps,
    commissionAmount,
    total,
    currency: 'RUB',
  };
}

module.exports = { POSTGRES_INT_MAX, rateFor, calculatePrice };
