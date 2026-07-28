const fs = require('fs');
const path = require('path');
const { parse } = require('csv-parse/sync');
const { addTechnicalIndicators, validatePriceRow } = require('./features');

const DATA_PATH = path.join(__dirname, 'data', 'processed', 'historical-prices.csv');

function readHistoricalCsv(filePath = DATA_PATH) {
  if (!fs.existsSync(filePath)) {
    throw new Error(`Historical dataset not found at ${filePath}. Upload/export real FLOURMILL OHLCV data first.`);
  }
  const content = fs.readFileSync(filePath, 'utf8');
  const records = parse(content, { columns: true, skip_empty_lines: true, trim: true });
  const valid = [];
  const invalid = [];
  records.forEach((row, index) => {
    const result = validatePriceRow(row, index);
    if (result.ok) valid.push(result.value);
    else invalid.push(result);
  });
  if (invalid.length) {
    const details = invalid.slice(0, 5).map((row) => `row ${row.rowNumber}: ${row.errors.join(', ')}`).join('; ');
    throw new Error(`CSV contains invalid rows. ${details}`);
  }
  return valid;
}

function writeHistoricalCsv(rows, filePath = DATA_PATH) {
  const header = 'date,open,high,low,close,volume,source\n';
  const body = rows
    .map((row) => [row.date, row.open, row.high, row.low, row.close, row.volume, row.source || 'MongoDB Atlas'].join(','))
    .join('\n');
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${header}${body}\n`);
}

function loadFeatureRows(filePath = DATA_PATH) {
  const rawRows = readHistoricalCsv(filePath);
  const featureRows = addTechnicalIndicators(rawRows);
  if (featureRows.length < 100) {
    throw new Error('Insufficient engineered rows. Provide at least 100 trading rows; five years is recommended.');
  }
  return featureRows;
}

function chronologicalSplit(rows, trainRatio = 0.8) {
  const splitIndex = Math.floor(rows.length * trainRatio);
  return {
    train: rows.slice(0, splitIndex),
    test: rows.slice(splitIndex)
  };
}

function fitMinMax(samples) {
  const featureCount = samples[0].features.length;
  const featureMin = Array(featureCount).fill(Infinity);
  const featureMax = Array(featureCount).fill(-Infinity);
  let targetMin = Infinity;
  let targetMax = -Infinity;

  for (const sample of samples) {
    sample.features.forEach((value, index) => {
      featureMin[index] = Math.min(featureMin[index], value);
      featureMax[index] = Math.max(featureMax[index], value);
    });
    targetMin = Math.min(targetMin, sample.target);
    targetMax = Math.max(targetMax, sample.target);
  }

  return { featureMin, featureMax, targetMin, targetMax };
}

function scaleValue(value, min, max) {
  if (max === min) return 0;
  return (value - min) / (max - min);
}

function inverseScaleValue(value, min, max) {
  return value * (max - min) + min;
}

function scaleSamples(samples, scaler) {
  return samples.map((sample) => ({
    ...sample,
    features: sample.features.map((value, index) => scaleValue(value, scaler.featureMin[index], scaler.featureMax[index])),
    target: scaleValue(sample.target, scaler.targetMin, scaler.targetMax)
  }));
}

function scaleSequenceSamples(samples, scaler) {
  return samples.map((sample) => ({
    ...sample,
    features: sample.features.map((step) =>
      step.map((value, index) => scaleValue(value, scaler.featureMin[index], scaler.featureMax[index]))
    ),
    target: scaleValue(sample.target, scaler.targetMin, scaler.targetMax)
  }));
}

module.exports = {
  DATA_PATH,
  chronologicalSplit,
  fitMinMax,
  inverseScaleValue,
  loadFeatureRows,
  readHistoricalCsv,
  scaleSamples,
  scaleSequenceSamples,
  writeHistoricalCsv
};
