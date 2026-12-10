function ratingAvgHundredths(ratingSum, ratingCount) {
  if (!ratingCount) {
    return undefined;
  }
  return Math.floor((ratingSum * 100 + ratingCount / 2) / ratingCount);
}

function publicRating(point) {
  const ratingCount = point.ratingCount || 0;
  const view = { ratingCount };
  const average = ratingAvgHundredths(point.ratingSum || 0, ratingCount);
  if (average !== undefined) {
    view.ratingAvgHundredths = average;
  }
  return view;
}

function stripControls(value) {
  let result = '';
  for (const char of value) {
    const code = char.charCodeAt(0);
    const control = code <= 8 || code === 11 || code === 12 || (code >= 14 && code <= 31) || code === 127;
    if (!control) {
      result += char;
    }
  }
  return result;
}

function filterReviewText(value) {
  if (value === undefined || value === null || value === '') {
    return { text: null };
  }
  if (typeof value !== 'string') {
    return { error: { field: 'text', message: 'Текст отзыва не длиннее 1000 символов' } };
  }
  const trimmed = value.trim();
  if ([...trimmed].length > 1000) {
    return { error: { field: 'text', message: 'Текст отзыва не длиннее 1000 символов' } };
  }
  const cleaned = stripControls(trimmed).replace(/[<>]/g, '').trim();
  return { text: cleaned.length > 0 ? cleaned : null };
}

module.exports = { ratingAvgHundredths, publicRating, filterReviewText };
