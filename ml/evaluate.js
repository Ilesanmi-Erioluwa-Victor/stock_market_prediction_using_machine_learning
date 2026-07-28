const fs = require('fs');
const path = require('path');
const { RandomForestRegression } = require('ml-random-forest');
const { createLstmSequences, createNextDayDataset } = require('./features');
const {
  chronologicalSplit,
  inverseScaleValue,
  loadFeatureRows,
  scaleSequenceSamples
} = require('./dataUtils');
const { regressionMetrics } = require('./metrics');
const { loadTensorflow } = require('./tfBackend');
const { LOOKBACK_DAYS, MODEL_PATH, SCALER_PATH } = require('./trainLstm');
const { MODEL_PATH: RF_MODEL_PATH } = require('./trainRandomForest');

const MODEL_DIR = path.join(__dirname, 'models');
const EVALUATION_PATH = path.join(MODEL_DIR, 'evaluation.json');
const METADATA_PATH = path.join(MODEL_DIR, 'model-metadata.json');

async function evaluate() {
  const featureRows = loadFeatureRows();
  const baseSamples = createNextDayDataset(featureRows);
  const rfSamples = chronologicalSplit(baseSamples).test;
  const lstmSamples = chronologicalSplit(createLstmSequences(baseSamples, LOOKBACK_DAYS)).test;

  if (!fs.existsSync(RF_MODEL_PATH)) throw new Error('Random Forest model is missing. Run npm run train:rf first.');
  if (!fs.existsSync(path.join(MODEL_PATH, 'model.json'))) throw new Error('LSTM model is missing. Run npm run train:lstm first.');
  if (!fs.existsSync(SCALER_PATH)) throw new Error('Scaler params are missing. Run npm run train:lstm first.');

  const rfModel = RandomForestRegression.load(JSON.parse(fs.readFileSync(RF_MODEL_PATH, 'utf8')));
  const rfPredictions = rfModel.predict(rfSamples.map((sample) => sample.features));
  const rfMetrics = regressionMetrics(rfSamples, rfPredictions);

  const { tf, backendName, nativeBindings } = loadTensorflow();
  const scaler = JSON.parse(fs.readFileSync(SCALER_PATH, 'utf8'));
  const lstmModel = await tf.loadLayersModel(`file://${path.join(MODEL_PATH, 'model.json')}`);
  const scaledLstmSamples = scaleSequenceSamples(lstmSamples, scaler);
  const xTest = tf.tensor3d(scaledLstmSamples.map((sample) => sample.features));
  const lstmRaw = Array.from((await lstmModel.predict(xTest).data()));
  const lstmPredictions = lstmRaw.map((value) => inverseScaleValue(value, scaler.targetMin, scaler.targetMax));
  const lstmMetrics = regressionMetrics(lstmSamples, lstmPredictions);
  tf.dispose([xTest]);

  const featureImportancesPath = path.join(MODEL_DIR, 'random-forest-importance.json');
  const featureImportances = fs.existsSync(featureImportancesPath)
    ? JSON.parse(fs.readFileSync(featureImportancesPath, 'utf8'))
    : [];

  const version = `stocksense-${new Date().toISOString().replace(/[:.]/g, '-')}`;
  const evaluation = {
    version,
    backendName,
    nativeBindings,
    generatedAt: new Date().toISOString(),
    datasetDateRangeStart: featureRows[0].date,
    datasetDateRangeEnd: featureRows[featureRows.length - 1].date,
    lstmMetrics,
    rfMetrics,
    featureImportances,
    predictedVsActual: lstmSamples.map((sample, index) => {
      const rfMatch = rfSamples.find((rfSample) => rfSample.targetDate === sample.targetDate);
      const rfIndex = rfMatch ? rfSamples.indexOf(rfMatch) : -1;
      return {
        targetDate: sample.targetDate,
        actualClose: sample.target,
        previousClose: sample.previousClose,
        predictedClose: lstmPredictions[index],
        predictedCloseRF: rfIndex >= 0 ? rfPredictions[rfIndex] : null
      };
    })
  };

  fs.writeFileSync(EVALUATION_PATH, JSON.stringify(evaluation, null, 2));
  fs.writeFileSync(
    METADATA_PATH,
    JSON.stringify(
      {
        version,
        trainedAt: evaluation.generatedAt,
        datasetDateRangeStart: evaluation.datasetDateRangeStart,
        datasetDateRangeEnd: evaluation.datasetDateRangeEnd,
        lstmMetrics,
        rfMetrics,
        featureImportances,
        tensorflowBackend: backendName,
        tensorflowNativeBindings: nativeBindings
      },
      null,
      2
    )
  );

  console.log(JSON.stringify(evaluation, null, 2));
  return evaluation;
}

if (require.main === module) {
  evaluate().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}

module.exports = { EVALUATION_PATH, METADATA_PATH, evaluate };
