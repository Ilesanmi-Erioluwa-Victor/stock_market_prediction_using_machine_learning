const fs = require("fs");
const path = require("path");
const { parse } = require("csv-parse/sync");
const { spawn } = require("child_process");
const express = require("express");
const { validatePriceRow } = require("../../ml/features");
const { writeHistoricalCsv } = require("../../ml/dataUtils");
const upload = require("../middleware/upload");
const requireAdmin = require("../middleware/requireAdmin");
const { login } = require("../services/authService");
const {
  getHistoricalPrices,
  saveModelMetadata,
  upsertHistoricalPrices,
} = require("../services/dataService");
const { loadModels } = require("../services/modelService");

const router = express.Router();
let retrainInProgress = false;
const TRAINING_STATUS_PATH = path.join(
  __dirname,
  "..",
  "..",
  "ml",
  "models",
  "training-status.json",
);
const METADATA_PATH = path.join(
  __dirname,
  "..",
  "..",
  "ml",
  "models",
  "model-metadata.json",
);

function writeTrainingStatus(status) {
  fs.writeFileSync(TRAINING_STATUS_PATH, JSON.stringify(status, null, 2));
}

function readTrainingStatus() {
  try {
    return JSON.parse(fs.readFileSync(TRAINING_STATUS_PATH, "utf8"));
  } catch {
    return { status: "idle", step: null, error: null, metadata: null };
  }
}

router.post("/login", async (req, res, next) => {
  try {
    const token = await login(req.body.email, req.body.password);
    if (!token)
      return res.status(401).json({ error: "invalid email or password" });
    return res.json({ token });
  } catch (error) {
    return next(error);
  }
});

router.post(
  "/upload-data",
  requireAdmin,
  upload.single("file"),
  async (req, res, next) => {
    try {
      if (!req.file)
        return res.status(400).json({ error: "CSV file is required." });
      const csv = fs.readFileSync(req.file.path, "utf8");
      const records = parse(csv, {
        columns: true,
        skip_empty_lines: true,
        trim: true,
      });
      const source = req.body.source || "manual CSV upload";
      const validRows = [];
      const invalidRows = [];

      records.forEach((row, index) => {
        const result = validatePriceRow(row, index);
        if (result.ok) validRows.push({ ...result.value, source });
        else
          invalidRows.push({
            rowNumber: result.rowNumber,
            errors: result.errors,
          });
      });

      const writeResult = await upsertHistoricalPrices(validRows);
      fs.rmSync(req.file.path, { force: true });

      return res.json({
        acceptedRows: validRows.length,
        rejectedRows: invalidRows,
        upsertedCount: writeResult.upsertedCount || 0,
        modifiedCount: writeResult.modifiedCount || 0,
        note: "Out-of-order and duplicate dates are handled by sorting during training and upserting by unique date.",
      });
    } catch (error) {
      return next(error);
    }
  },
);

const EPOCH_RE = /^Epoch\s+(\d+)\s*\/\s*(\d+)/m;

function runScript(scriptName, onProgress) {
  return new Promise((resolve, reject) => {
    const child = spawn(
      process.execPath,
      [path.join(__dirname, "..", "..", "ml", scriptName)],
      {
        cwd: path.join(__dirname, "..", ".."),
        env: process.env,
      },
    );
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => {
      const text = chunk.toString();
      stdout += text;
      if (onProgress) {
        const match = text.match(EPOCH_RE);
        if (match) {
          onProgress({
            current: Number(match[1]),
            total: Number(match[2]),
            label: `Epoch ${match[1]}/${match[2]}`,
          });
        }
      }
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
    });
    child.on("close", (code) => {
      if (code === 0) resolve({ stdout, stderr });
      else
        reject(
          new Error(
            `${scriptName} failed with exit code ${code}: ${stderr || stdout}`,
          ),
        );
    });
  });
}

router.post("/retrain", requireAdmin, async (_req, res, next) => {
  if (retrainInProgress)
    return res
      .status(409)
      .json({ error: "A retraining job is already running." });
  retrainInProgress = true;
  writeTrainingStatus({ status: "starting", step: null, progress: null, error: null, metadata: null });

  ;(async () => {
    try {
      const prices = await getHistoricalPrices();
      if (prices.length < 150) {
        writeTrainingStatus({ status: "failed", step: null, progress: null, error: "Insufficient data for retraining.", metadata: null });
        retrainInProgress = false;
        return;
      }
      writeHistoricalCsv(prices);
      writeTrainingStatus({ status: "running", step: "randomForest", progress: null, error: null, metadata: null });

      await runScript("trainRandomForest.js");
      writeTrainingStatus({ status: "running", step: "lstm", progress: null, error: null, metadata: null });

      await runScript("trainLstm.js", (p) => {
        writeTrainingStatus({ status: "running", step: "lstm", progress: p, error: null, metadata: null });
      });
      writeTrainingStatus({ status: "running", step: "evaluate", progress: null, error: null, metadata: null });

      await runScript("evaluate.js");

      const metadata = JSON.parse(fs.readFileSync(METADATA_PATH, "utf8"));
      await saveModelMetadata(metadata);
      await loadModels();
      writeTrainingStatus({ status: "completed", step: null, progress: null, error: null, metadata });
    } catch (error) {
      writeTrainingStatus({ status: "failed", step: null, progress: null, error: error.message, metadata: null });
    } finally {
      retrainInProgress = false;
    }
  })();

  return res.json({ status: "started" });
});

router.get("/retrain-status", requireAdmin, (_req, res) => {
  return res.json(readTrainingStatus());
});

module.exports = router;
