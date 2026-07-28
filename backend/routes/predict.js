const express = require('express');
const { predictNextDay } = require('../services/modelService');

const router = express.Router();

router.get('/', async (_req, res, next) => {
  try {
    const prediction = await predictNextDay();
    res.status(prediction.status === 'ok' ? 200 : 409).json(prediction);
  } catch (error) {
    next(error);
  }
});

module.exports = router;
