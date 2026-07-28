const test = require('node:test');
const assert = require('node:assert/strict');
const { addTechnicalIndicators, createNextDayDataset, validatePriceRow } = require('../ml/features');

test('validates malformed rows without throwing', () => {
  const result = validatePriceRow({ date: 'bad', open: '10', high: '5', low: '7', close: '8', volume: 'x' });
  assert.equal(result.ok, false);
  assert.match(result.errors.join(' '), /invalid date/);
  assert.match(result.errors.join(' '), /volume/);
  assert.match(result.errors.join(' '), /high/);
});

test('computes shared indicators and next-day targets', () => {
  const rows = Array.from({ length: 30 }, (_, index) => ({
    date: new Date(Date.UTC(2024, 0, index + 1)).toISOString().slice(0, 10),
    open: 100 + index,
    high: 102 + index,
    low: 99 + index,
    close: 101 + index,
    volume: 1000 + index
  }));

  const featured = addTechnicalIndicators(rows);
  assert.ok(featured.length > 0);
  assert.equal(featured[0].date, '2024-01-21');
  assert.equal(Number.isFinite(featured[0].ma7), true);
  assert.equal(Number.isFinite(featured[0].ma21), true);
  assert.equal(Number.isFinite(featured[0].rsi14), true);
  assert.equal(Number.isFinite(featured[0].bbUpper), true);

  const samples = createNextDayDataset(featured);
  assert.equal(samples[0].target, featured[1].close);
});
