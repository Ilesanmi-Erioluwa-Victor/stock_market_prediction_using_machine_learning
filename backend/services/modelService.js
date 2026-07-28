const fs = require("fs");
const path = require("path");
const { RandomForestRegression } = require("ml-random-forest");
const {
  addTechnicalIndicators,
  createLstmSequences,
  createNextDayDataset,
  FEATURE_COLUMNS,
} = require("../../ml/features");
const {
  inverseScaleValue,
  scaleSequenceSamples,
} = require("../../ml/dataUtils");
const { loadTensorflow } = require("../../ml/tfBackend");
const {
  getHistoricalPrices,
  getLatestMetadata,
  savePrediction,
} = require("./dataService");

const LOOKBACK_DAYS = 60;
const ML_MODEL_DIR = path.join(__dirname, "..", "..", "ml", "models");
const MODEL_PATH = path.join(ML_MODEL_DIR, "lstm-model");
const SCALER_PATH = path.join(ML_MODEL_DIR, "scaler-params.json");
const RF_MODEL_PATH = path.join(ML_MODEL_DIR, "random-forest-model.json");
const METADATA_PATH = path.join(ML_MODEL_DIR, "model-metadata.json");

let tf;
let lstmModel = null;
let rfModel = null;
let scaler = null;
let metadata = null;
let loadState = { loaded: false, warnings: [] };

async function loadModels() {
  const warnings = [];
  const loadedTf = loadTensorflow();
  tf = loadedTf.tf;
  if (!loadedTf.nativeBindings)
    warnings.push(
      `Using ${loadedTf.backendName}; @tensorflow/tfjs-node was unavailable.`,
    );

  if (fs.existsSync(path.join(MODEL_PATH, "model.json"))) {
    lstmModel = await tf.loadLayersModel(
      `file://${path.join(MODEL_PATH, "model.json")}`,
    );
  } else {
    warnings.push("LSTM model artifact is missing.");
  }

  if (fs.existsSync(RF_MODEL_PATH)) {
    rfModel = RandomForestRegression.load(
      JSON.parse(fs.readFileSync(RF_MODEL_PATH, "utf8")),
    );
  } else {
    warnings.push("Random Forest model artifact is missing.");
  }

  if (fs.existsSync(SCALER_PATH)) {
    scaler = JSON.parse(fs.readFileSync(SCALER_PATH, "utf8"));
  } else {
    warnings.push("Scaler params are missing.");
  }

  if (fs.existsSync(METADATA_PATH)) {
    metadata = JSON.parse(fs.readFileSync(METADATA_PATH, "utf8"));
  } else {
    metadata = await getLatestMetadata().catch(() => null);
  }

  loadState = { loaded: Boolean(lstmModel && rfModel && scaler), warnings };
  return loadState;
}

async function predictNextDay() {
  const rows = await getHistoricalPrices();
  if (!rows.length) {
    return {
      status: "insufficient_data",
      message: "No historical price data has been uploaded yet.",
    };
  }
  const featureRows = addTechnicalIndicators(rows);
  const baseSamples = createNextDayDataset(featureRows);
  const lstmSequences = createLstmSequences(baseSamples, LOOKBACK_DAYS);

  if (!lstmModel || !rfModel || !scaler) {
    return {
      status: "model_unavailable",
      message: "Models are not trained or loaded yet.",
      loadState,
    };
  }
  if (!lstmSequences.length) {
    return {
      status: "insufficient_data",
      message: `At least ${LOOKBACK_DAYS + 21} uploaded trading rows are needed for LSTM indicators and lookback windows.`,
    };
  }

  const latestSequence = lstmSequences[lstmSequences.length - 1];
  const latestRfSample = baseSamples[baseSamples.length - 1];
  const x = tf.tensor3d(
    scaleSequenceSamples([latestSequence], scaler).map(
      (sample) => sample.features,
    ),
  );
  const lstmScaled = (await lstmModel.predict(x).data())[0];
  tf.dispose([x]);

  const predictedClose = inverseScaleValue(
    lstmScaled,
    scaler.targetMin,
    scaler.targetMax,
  );
  const predictedCloseRF = rfModel.predict([latestRfSample.features])[0];
  const latestDate = featureRows[featureRows.length - 1].date;

  const response = {
    status: "ok",
    ticker: "FLOURMILL",
    sourceScope:
      "Predictions use the most recently uploaded dataset, not a live NGX market feed.",
    latestDate,
    targetDate: "next trading day",
    predictedClose,
    predictedCloseRF,
    featureColumns: FEATURE_COLUMNS,
    modelVersion: metadata?.version || "unversioned",
    metrics: metadata
      ? { lstmMetrics: metadata.lstmMetrics, rfMetrics: metadata.rfMetrics }
      : null,
    disclaimer:
      "This prediction is for academic demonstration purposes only and is not financial advice. Past performance and model accuracy do not guarantee future results.",
  };

  await savePrediction({
    targetDate: response.targetDate,
    predictedClose,
    predictedCloseRF,
    actualClose: null,
    modelVersion: response.modelVersion,
  }).catch(() => {});

  return response;
}

function getRuntimeMetadata() {
  return metadata;
}

module.exports = { getRuntimeMetadata, loadModels, predictNextDay };
