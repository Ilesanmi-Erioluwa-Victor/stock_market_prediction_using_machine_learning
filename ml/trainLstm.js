const fs = require('fs');
const path = require('path');
const { FEATURE_COLUMNS, createLstmSequences, createNextDayDataset } = require('./features');
const {
  chronologicalSplit,
  fitMinMax,
  inverseScaleValue,
  loadFeatureRows,
  scaleSequenceSamples
} = require('./dataUtils');
const { regressionMetrics } = require('./metrics');
const { loadTensorflow } = require('./tfBackend');

const { tf, backendName, nativeBindings, nativeError } = loadTensorflow();
const MODEL_DIR = path.join(__dirname, 'models');
const MODEL_PATH = path.join(MODEL_DIR, 'lstm-model');
const SCALER_PATH = path.join(MODEL_DIR, 'scaler-params.json');
const HISTORY_PATH = path.join(MODEL_DIR, 'lstm-history.json');
const LOOKBACK_DAYS = 60;

async function trainLstm() {
  const featureRows = loadFeatureRows();
  const baseSamples = createNextDayDataset(featureRows);
  const sequenceSamples = createLstmSequences(baseSamples, LOOKBACK_DAYS);
  const { train, test } = chronologicalSplit(sequenceSamples);

  if (train.length < 80 || test.length < 10) {
    throw new Error('Insufficient data after chronological split for LSTM training.');
  }

  const flatTrainingSamples = train.flatMap((sample) =>
    sample.features.map((step) => ({
      features: step,
      target: sample.target
    }))
  );
  const scaler = fitMinMax(flatTrainingSamples);
  const scaledTrain = scaleSequenceSamples(train, scaler);
  const scaledTest = scaleSequenceSamples(test, scaler);

  const xTrain = tf.tensor3d(scaledTrain.map((sample) => sample.features));
  const yTrain = tf.tensor2d(scaledTrain.map((sample) => [sample.target]));
  const xTest = tf.tensor3d(scaledTest.map((sample) => sample.features));
  const yTest = tf.tensor2d(scaledTest.map((sample) => [sample.target]));

  const model = tf.sequential();
  model.add(tf.layers.lstm({ units: 64, returnSequences: true, inputShape: [LOOKBACK_DAYS, FEATURE_COLUMNS.length] }));
  model.add(tf.layers.dropout({ rate: 0.2 }));
  model.add(tf.layers.lstm({ units: 32 }));
  model.add(tf.layers.dropout({ rate: 0.2 }));
  model.add(tf.layers.dense({ units: 1 }));
  model.compile({ optimizer: tf.train.adam(0.001), loss: 'meanSquaredError' });

  const history = await model.fit(xTrain, yTrain, {
    epochs: 120,
    batchSize: 16,
    validationSplit: 0.15,
    shuffle: false,
    callbacks: [tf.callbacks.earlyStopping({ monitor: 'val_loss', patience: 12 })]
  });

  const rawPredictions = Array.from((await model.predict(xTest).data()));
  const predictions = rawPredictions.map((value) => inverseScaleValue(value, scaler.targetMin, scaler.targetMax));
  const metrics = regressionMetrics(test, predictions);

  fs.mkdirSync(MODEL_DIR, { recursive: true });
  fs.rmSync(MODEL_PATH, { recursive: true, force: true });
  await model.save(`file://${MODEL_PATH}`);
  fs.writeFileSync(
    SCALER_PATH,
    JSON.stringify({ ...scaler, featureColumns: FEATURE_COLUMNS, lookbackDays: LOOKBACK_DAYS }, null, 2)
  );
  fs.writeFileSync(
    HISTORY_PATH,
    JSON.stringify(
      {
        backendName,
        nativeBindings,
        nativeError: nativeError || null,
        history: history.history
      },
      null,
      2
    )
  );

  tf.dispose([xTrain, yTrain, xTest, yTest]);

  const output = {
    model: 'lstm',
    backendName,
    nativeBindings,
    trainedAt: new Date().toISOString(),
    datasetDateRangeStart: featureRows[0].date,
    datasetDateRangeEnd: featureRows[featureRows.length - 1].date,
    trainRows: train.length,
    testRows: test.length,
    metrics
  };
  console.log(JSON.stringify(output, null, 2));
  return output;
}

if (require.main === module) {
  trainLstm().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}

module.exports = { LOOKBACK_DAYS, MODEL_PATH, SCALER_PATH, trainLstm };
