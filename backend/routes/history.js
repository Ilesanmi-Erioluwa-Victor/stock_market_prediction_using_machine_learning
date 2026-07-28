const express = require("express");
const { addTechnicalIndicators } = require("../../ml/features");
const {
  getHistoricalPrices,
  getPredictionsWithActuals,
} = require("../services/dataService");

const router = express.Router();

router.get("/", async (_req, res, next) => {
  try {
    const prices = await getHistoricalPrices();
    const predictions = await getPredictionsWithActuals();
    res.json({
      ticker: "FLOURMILL",
      prices,
      indicators: prices.length ? addTechnicalIndicators(prices) : [],
      predictions,
    });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
