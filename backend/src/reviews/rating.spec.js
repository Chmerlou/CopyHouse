const { filterReviewText, ratingAvgHundredths } = require('./rating');

describe('ratingAvgHundredths', () => {
  it('rounds 5 and 3 to 400', () => {
    expect(ratingAvgHundredths(8, 2)).toBe(400);
  });

  it('rounds 5, 4 and 4 to 433', () => {
    expect(ratingAvgHundredths(13, 3)).toBe(433);
  });

  it('omits the average when there are no reviews', () => {
    expect(ratingAvgHundredths(0, 0)).toBeUndefined();
  });
});

describe('filterReviewText', () => {
  it('drops markup and keeps a short review', () => {
    expect(filterReviewText('  привет <b>мир</b>  ')).toEqual({ text: 'привет bмир/b' });
  });

  it('rejects text longer than 1000 characters after trim', () => {
    expect(filterReviewText(` ${'а'.repeat(1001)} `).error.field).toBe('text');
  });
});
