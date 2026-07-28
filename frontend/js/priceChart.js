let priceChart;
let importanceChart;

function money(value) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return '--';
  return Number(value).toLocaleString('en-NG', { style: 'currency', currency: 'NGN', maximumFractionDigits: 2 });
}

function buildPriceChart(history) {
  const prices = history.prices || [];
  const indicators = history.indicators || [];
  const predictionRows = history.predictions || [];
  const labels = prices.map((row) => row.date);
  const byDate = new Map(indicators.map((row) => [row.date, row]));
  const predByDate = new Map(predictionRows.map((row) => [row.targetDate, row]));

  const datasets = [
    {
      label: 'Actual close',
      data: prices.map((row) => row.close),
      borderColor: '#157a5b',
      tension: 0.2,
      pointRadius: 0
    },
    {
      label: 'MA 7',
      data: labels.map((date) => byDate.get(date)?.ma7 ?? null),
      borderColor: '#2364aa',
      tension: 0.2,
      pointRadius: 0,
      hidden: !document.querySelector('#toggleMa').checked
    },
    {
      label: 'MA 21',
      data: labels.map((date) => byDate.get(date)?.ma21 ?? null),
      borderColor: '#7a5195',
      tension: 0.2,
      pointRadius: 0,
      hidden: !document.querySelector('#toggleMa').checked
    },
    {
      label: 'Bollinger upper',
      data: labels.map((date) => byDate.get(date)?.bbUpper ?? null),
      borderColor: '#9a6700',
      tension: 0.2,
      pointRadius: 0,
      hidden: !document.querySelector('#toggleBands').checked
    },
    {
      label: 'Bollinger lower',
      data: labels.map((date) => byDate.get(date)?.bbLower ?? null),
      borderColor: '#b23a48',
      tension: 0.2,
      pointRadius: 0,
      hidden: !document.querySelector('#toggleBands').checked
    },
    {
      label: 'LSTM prediction',
      data: labels.map((date) => predByDate.get(date)?.predictedClose ?? null),
      borderColor: '#101820',
      borderDash: [6, 4],
      tension: 0.2,
      pointRadius: 2,
      hidden: !document.querySelector('#togglePredictions').checked
    },
    {
      label: 'Random Forest prediction',
      data: labels.map((date) => predByDate.get(date)?.predictedCloseRF ?? null),
      borderColor: '#e76f51',
      borderDash: [2, 4],
      tension: 0.2,
      pointRadius: 2,
      hidden: !document.querySelector('#togglePredictions').checked
    }
  ];

  if (priceChart) priceChart.destroy();
  priceChart = new Chart(document.querySelector('#priceChart'), {
    type: 'line',
    data: { labels, datasets },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      scales: { y: { ticks: { callback: (value) => money(value) } } }
    }
  });
}

function buildImportanceChart(importances) {
  if (importanceChart) importanceChart.destroy();
  importanceChart = new Chart(document.querySelector('#importanceChart'), {
    type: 'bar',
    data: {
      labels: importances.map((item) => item.feature),
      datasets: [{ label: 'Permutation importance', data: importances.map((item) => item.importance), backgroundColor: '#2364aa' }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      indexAxis: 'y'
    }
  });
}
