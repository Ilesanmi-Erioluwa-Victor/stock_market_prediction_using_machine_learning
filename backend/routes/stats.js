const express = require('express');
const { getLatestMetadata } = require('../services/dataService');
const { getRuntimeMetadata } = require('../services/modelService');

const router = express.Router();

router.get('/', async (_req, res, next) => {
  try {
    const metadata = getRuntimeMetadata() || (await getLatestMetadata());
    if (!metadata) {
      return res.json({ status: 'unavailable', message: 'No model metadata is available. Train and evaluate the models first.' });
    }
    return res.json(metadata);
  } catch (error) {
    return next(error);
  }
});

module.exports = router;
