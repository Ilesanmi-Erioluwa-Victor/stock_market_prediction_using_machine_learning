function mae(actual, predicted) {
  return actual.reduce((sum, value, index) => sum + Math.abs(value - predicted[index]), 0) / actual.length;
}

function rmse(actual, predicted) {
  const mse = actual.reduce((sum, value, index) => sum + (value - predicted[index]) ** 2, 0) / actual.length;
  return Math.sqrt(mse);
}

function mape(actual, predicted) {
  return (
    (actual.reduce((sum, value, index) => sum + Math.abs((value - predicted[index]) / value), 0) / actual.length) *
    100
  );
}

function directionalAccuracy(previousClose, actual, predicted) {
  let correct = 0;
  actual.forEach((value, index) => {
    const actualDirection = Math.sign(value - previousClose[index]);
    const predictedDirection = Math.sign(predicted[index] - previousClose[index]);
    if (actualDirection === predictedDirection) correct += 1;
  });
  return (correct / actual.length) * 100;
}

function regressionMetrics(samples, predictions) {
  const actual = samples.map((sample) => sample.target);
  const previousClose = samples.map((sample) => sample.previousClose);
  return {
    mape: mape(actual, predictions),
    rmse: rmse(actual, predictions),
    mae: mae(actual, predictions),
    directionalAccuracy: directionalAccuracy(previousClose, actual, predictions)
  };
}

module.exports = { directionalAccuracy, mae, mape, regressionMetrics, rmse };
