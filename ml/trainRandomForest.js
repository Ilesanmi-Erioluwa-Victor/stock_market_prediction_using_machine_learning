const fs = require('fs');
const path = require('path');
const { RandomForestRegression } = require('ml-random-forest');
const { FEATURE_COLUMNS, createNextDayDataset } = require('./features');
const { chronologicalSplit, loadFeatureRows } = require('./dataUtils');
const { regressionMetrics, rmse } = require('./metrics');

const MODEL_DIR = path.join(__dirname, 'models');
const MODEL_PATH = path.join(MODEL_DIR, 'random-forest-model.json');
const IMPORTANCE_PATH = path.join(MODEL_DIR, 'random-forest-importance.json');

function permutationImportance(model, testSamples, baselinePredictions) {
  const baseline = rmse(
    testSamples.map((sample) => sample.target),
    baselinePredictions
  );

  return FEATURE_COLUMNS.map((feature, featureIndex) => {
    const permuted = testSamples.map((sample, rowIndex) => {
      const sourceIndex = (rowIndex * 17 + 11) % testSamples.length;
      const copied = [...sample.features];
      copied[featureIndex] = testSamples[sourceIndex].features[featureIndex];
      return copied;
    });
    const predictions = model.predict(permuted);
    const score = rmse(
      testSamples.map((sample) => sample.target),
      predictions
    );
    return { feature, importance: Math.max(0, score - baseline) };
  }).sort((a, b) => b.importance - a.importance);
}

function trainRandomForest() {
  const featureRows = loadFeatureRows();
  const samples = createNextDayDataset(featureRows);
  const { train, test } = chronologicalSplit(samples);

  if (train.length < 50 || test.length < 10) {
    throw new Error('Insufficient data after chronological split for Random Forest training.');
  }

  const model = new RandomForestRegression({
    nEstimators: 120,
    maxFeatures: Math.max(1, Math.round(Math.sqrt(FEATURE_COLUMNS.length))),
    replacement: true,
    seed: 42
  });

  model.train(
    train.map((sample) => sample.features),
    train.map((sample) => sample.target)
  );

  const predictions = model.predict(test.map((sample) => sample.features));
  const metrics = regressionMetrics(test, predictions);
  const featureImportances = permutationImportance(model, test, predictions);

  fs.mkdirSync(MODEL_DIR, { recursive: true });
  fs.writeFileSync(MODEL_PATH, JSON.stringify(model.toJSON(), null, 2));
  fs.writeFileSync(IMPORTANCE_PATH, JSON.stringify(featureImportances, null, 2));

  const output = {
    model: 'randomForest',
    trainedAt: new Date().toISOString(),
    datasetDateRangeStart: featureRows[0].date,
    datasetDateRangeEnd: featureRows[featureRows.length - 1].date,
    trainRows: train.length,
    testRows: test.length,
    metrics,
    featureImportances
  };
  console.log(JSON.stringify(output, null, 2));
  return output;
}

if (require.main === module) {
  trainRandomForest();
}

module.exports = { MODEL_PATH, trainRandomForest };
