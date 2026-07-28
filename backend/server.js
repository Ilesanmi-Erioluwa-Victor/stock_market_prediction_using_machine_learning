const path = require('path');
const fs = require('fs');
const express = require('express');
const cors = require('cors');
const config = require('./config');
const predictRoutes = require('./routes/predict');
const historyRoutes = require('./routes/history');
const statsRoutes = require('./routes/stats');
const adminRoutes = require('./routes/admin');
const { bootstrapAdmin } = require('./services/authService');
const { connectDb } = require('./services/dataService');
const { loadModels } = require('./services/modelService');
const { writeHistoricalCsv } = require('../ml/dataUtils');
const { getHistoricalPrices } = require('./services/dataService');

const RAW_CSV = path.join(__dirname, '..', 'ml', 'data', 'raw', 'flourmill.csv');
const PROCESSED_CSV = path.join(__dirname, '..', 'ml', 'data', 'processed', 'historical-prices.csv');

async function seedDataIfEmpty() {
  if (fs.existsSync(PROCESSED_CSV)) return;
  if (!fs.existsSync(RAW_CSV)) {
    console.warn('No raw CSV found at', RAW_CSV);
    return;
  }
  try {
    const rows = await getHistoricalPrices();
    if (rows.length) {
      writeHistoricalCsv(rows);
      console.log('Seeded', rows.length, 'rows from MongoDB');
      return;
    }
  } catch {}
  const { parse } = require('csv-parse/sync');
  const content = fs.readFileSync(RAW_CSV, 'utf8');
  const records = parse(content, { columns: true, skip_empty_lines: true, trim: true });
  writeHistoricalCsv(records);
  console.log('Seeded', records.length, 'rows from raw CSV');
}

async function main() {
  if (!config.jwtSecret) throw new Error('JWT_SECRET is required.');
  await connectDb();
  await bootstrapAdmin();
  await seedDataIfEmpty();
  const modelState = await loadModels();
  if (modelState.warnings.length) {
    console.warn('Model startup warnings:', modelState.warnings.join(' | '));
  }

  const app = express();
  app.use(cors());
  app.use(express.json());
  app.use(express.static(path.join(__dirname, '..', 'frontend')));

  app.get('/api/health', (_req, res) => res.json({ status: 'ok', modelState }));
  app.use('/api/predict', predictRoutes);
  app.use('/api/history', historyRoutes);
  app.use('/api/stats', statsRoutes);
  app.use('/api/admin', adminRoutes);

  app.use((error, _req, res, _next) => {
    console.error(error);
    res.status(500).json({ error: error.message || 'server error' });
  });

  app.listen(config.port, () => {
    console.log(`StockSense listening on port ${config.port}`);
  });
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}

module.exports = { main };
