const path = require('path');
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

async function main() {
  if (!config.jwtSecret) throw new Error('JWT_SECRET is required.');
  await connectDb();
  await bootstrapAdmin();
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
