const { SMA, RSI, BollingerBands } = require('technicalindicators');

const FEATURE_COLUMNS = [
  'open',
  'high',
  'low',
  'close',
  'volume',
  'ma7',
  'ma21',
  'rsi14',
  'bbUpper',
  'bbMiddle',
  'bbLower',
  'pctChange',
  'logReturn'
];

function toNumber(value) {
  if (value === null || value === undefined || value === '') return NaN;
  return Number(String(value).replace(/,/g, '').trim());
}

function normalizeDate(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString().slice(0, 10);
}

function validatePriceRow(row, index = 0) {
  const errors = [];
  const date = normalizeDate(row.date || row.Date);
  const open = toNumber(row.open || row.Open);
  const high = toNumber(row.high || row.High);
  const low = toNumber(row.low || row.Low);
  const close = toNumber(row.close || row.Close || row.Price);
  const volume = toNumber(row.volume || row.Volume || 0);

  if (!date) errors.push('invalid date');
  for (const [name, value] of Object.entries({ open, high, low, close, volume })) {
    if (!Number.isFinite(value)) errors.push(`${name} must be numeric`);
  }
  if (Number.isFinite(high) && Number.isFinite(low) && high < low) {
    errors.push('high must be greater than or equal to low');
  }
  if (Number.isFinite(open) && Number.isFinite(high) && Number.isFinite(low) && (open > high || open < low)) {
    errors.push('open must be between high and low');
  }
  if (Number.isFinite(close) && Number.isFinite(high) && Number.isFinite(low) && (close > high || close < low)) {
    errors.push('close must be between high and low');
  }

  return {
    ok: errors.length === 0,
    rowNumber: index + 1,
    errors,
    value: { date, open, high, low, close, volume }
  };
}

function sortRows(rows) {
  return [...rows].sort((a, b) => new Date(a.date) - new Date(b.date));
}

function addTechnicalIndicators(rows) {
  const sorted = sortRows(rows).map((row, index) => ({
    date: normalizeDate(row.date),
    open: toNumber(row.open),
    high: toNumber(row.high),
    low: toNumber(row.low),
    close: toNumber(row.close),
    volume: toNumber(row.volume),
    source: row.source || 'manual upload',
    originalIndex: index
  }));

  const closes = sorted.map((row) => row.close);
  const ma7 = SMA.calculate({ period: 7, values: closes });
  const ma21 = SMA.calculate({ period: 21, values: closes });
  const rsi14 = RSI.calculate({ period: 14, values: closes });
  const bands = BollingerBands.calculate({ period: 20, values: closes, stdDev: 2 });

  return sorted
    .map((row, index) => {
      const previousClose = index > 0 ? sorted[index - 1].close : null;
      return {
        ...row,
        ma7: index >= 6 ? ma7[index - 6] : null,
        ma21: index >= 20 ? ma21[index - 20] : null,
        rsi14: index >= 14 ? rsi14[index - 14] : null,
        bbUpper: index >= 19 ? bands[index - 19].upper : null,
        bbMiddle: index >= 19 ? bands[index - 19].middle : null,
        bbLower: index >= 19 ? bands[index - 19].lower : null,
        pctChange: previousClose ? (row.close - previousClose) / previousClose : null,
        logReturn: previousClose ? Math.log(row.close / previousClose) : null
      };
    })
    .filter((row) => FEATURE_COLUMNS.every((key) => Number.isFinite(row[key])));
}

function createNextDayDataset(featureRows) {
  const rows = sortRows(featureRows);
  const samples = [];
  for (let i = 0; i < rows.length - 1; i += 1) {
    samples.push({
      date: rows[i].date,
      targetDate: rows[i + 1].date,
      features: FEATURE_COLUMNS.map((key) => rows[i][key]),
      target: rows[i + 1].close,
      previousClose: rows[i].close
    });
  }
  return samples;
}

function createLstmSequences(samples, lookback = 60) {
  const sequences = [];
  for (let i = lookback - 1; i < samples.length; i += 1) {
    const window = samples.slice(i - lookback + 1, i + 1);
    sequences.push({
      date: samples[i].date,
      targetDate: samples[i].targetDate,
      features: window.map((sample) => sample.features),
      target: samples[i].target,
      previousClose: samples[i].previousClose
    });
  }
  return sequences;
}

module.exports = {
  FEATURE_COLUMNS,
  addTechnicalIndicators,
  createLstmSequences,
  createNextDayDataset,
  normalizeDate,
  sortRows,
  toNumber,
  validatePriceRow
};
