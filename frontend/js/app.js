const state = {
  token: localStorage.getItem('stocksenseToken') || null,
  history: null
};

const BASE = window.API_BASE_URL || '';

async function api(path, options = {}) {
  const headers = options.headers || {};
  if (state.token) headers.Authorization = `Bearer ${state.token}`;
  const response = await fetch(BASE + path, { ...options, headers });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || data.message || `Request failed: ${response.status}`);
  return data;
}

function setText(selector, text) {
  document.querySelector(selector).textContent = text;
}

function formatMetric(value, suffix = '') {
  if (value === null || value === undefined) return '--';
  return `${Number(value).toFixed(2)}${suffix}`;
}

async function loadPrediction() {
  try {
    const prediction = await api('/api/predict');
    setText('#predictionStatus', prediction.status);
    setText('#lstmPrediction', money(prediction.predictedClose));
    setText('#rfPrediction', money(prediction.predictedCloseRF));
    setText('#predictionMeta', `Latest uploaded trading date: ${prediction.latestDate}. Model version: ${prediction.modelVersion}.`);
  } catch (error) {
    setText('#predictionStatus', 'Unavailable');
    setText('#predictionMeta', error.message);
  }
}

async function loadHistory() {
  state.history = await api('/api/history');
  buildPriceChart(state.history);
}

async function loadStats() {
  try {
    const stats = await api('/api/stats');
    const rows = [
      ['MAPE', formatMetric(stats.lstmMetrics?.mape, '%'), formatMetric(stats.rfMetrics?.mape, '%')],
      ['RMSE', formatMetric(stats.lstmMetrics?.rmse), formatMetric(stats.rfMetrics?.rmse)],
      ['MAE', formatMetric(stats.lstmMetrics?.mae), formatMetric(stats.rfMetrics?.mae)],
      [
        'Directional accuracy',
        formatMetric(stats.lstmMetrics?.directionalAccuracy, '%'),
        formatMetric(stats.rfMetrics?.directionalAccuracy, '%')
      ]
    ];
    document.querySelector('#metricsBody').innerHTML = rows
      .map(([metric, lstm, rf]) => `<tr><td>${metric}</td><td>${lstm}</td><td>${rf}</td></tr>`)
      .join('');
    buildImportanceChart(stats.featureImportances || []);
  } catch (error) {
    document.querySelector('#metricsBody').innerHTML = `<tr><td colspan="3">${error.message}</td></tr>`;
    buildImportanceChart([]);
  }
}

document.querySelectorAll('#toggleMa, #toggleBands, #togglePredictions').forEach((input) => {
  input.addEventListener('change', () => {
    if (state.history) buildPriceChart(state.history);
  });
});

function applyAuthState() {
  const loggedIn = !!state.token;
  setText('#authStatus', loggedIn ? 'Signed in' : 'Signed out');
  document.querySelector('#logoutBtn').hidden = !loggedIn;
  document.querySelector('#loginForm').hidden = loggedIn;
  if (loggedIn) document.querySelector('#admin').hidden = false;
}

document.querySelector('#loginForm').addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = new FormData(event.currentTarget);
  try {
    const result = await api('/api/admin/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: form.get('email'), password: form.get('password') })
    });
    state.token = result.token;
    localStorage.setItem('stocksenseToken', state.token);
    applyAuthState();
  } catch (error) {
    setText('#authStatus', error.message);
  }
});

document.querySelector('#logoutBtn').addEventListener('click', () => {
  state.token = null;
  localStorage.removeItem('stocksenseToken');
  applyAuthState();
});

document.querySelector('#uploadForm').addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = new FormData(event.currentTarget);
  try {
    setText('#adminStatus', 'Uploading');
    const result = await api('/api/admin/upload-data', { method: 'POST', body: form });
    setText('#adminStatus', 'Uploaded');
    const note = result.acceptedRows > 0
      ? `Uploaded ${result.acceptedRows} rows. Click "Retrain models" to update the LSTM and Random Forest with this new data.`
      : '';
    setText('#adminOutput', note + '\n' + JSON.stringify(result, null, 2));
    await loadHistory();
  } catch (error) {
    setText('#adminStatus', 'Upload failed');
    setText('#adminOutput', error.message);
  }
});

document.querySelector('#retrainButton').addEventListener('click', async () => {
  try {
    setText('#adminStatus', 'Starting...');
    await api('/api/admin/retrain', { method: 'POST' });
    setText('#adminStatus', 'Retraining (RF)...');
    setText('#adminOutput', '');

    const poll = setInterval(async () => {
      try {
        const status = await api('/api/admin/retrain-status');
        if (status.step) {
          const prog = status.progress ? ` ${status.progress.label}` : '';
          setText('#adminStatus', `Retraining (${status.step})${prog}`);
        }
        if (status.status === 'completed') {
          clearInterval(poll);
          setText('#adminStatus', 'Retrained');
          setText('#adminOutput', JSON.stringify(status.metadata, null, 2));
          await Promise.all([loadPrediction(), loadStats()]);
        } else if (status.status === 'failed') {
          clearInterval(poll);
          setText('#adminStatus', 'Retrain failed');
          setText('#adminOutput', status.error);
        }
      } catch (err) {
        clearInterval(poll);
        setText('#adminStatus', 'Retrain failed');
        setText('#adminOutput', err.message);
      }
    }, 5000);
  } catch (error) {
    setText('#adminStatus', 'Retrain failed');
    setText('#adminOutput', error.message);
  }
});

function toggleAdmin() {
  const section = document.querySelector('#admin');
  const wasHidden = section.hidden;
  section.hidden = false;
  if (wasHidden) section.scrollIntoView({ behavior: 'smooth' });
}

document.querySelector('#adminToggle').addEventListener('click', () => {
  const section = document.querySelector('#admin');
  section.hidden = !section.hidden;
  if (!section.hidden) section.scrollIntoView({ behavior: 'smooth' });
});

document.querySelector('#navAdmin').addEventListener('click', (e) => {
  e.preventDefault();
  toggleAdmin();
});

applyAuthState();

async function checkPendingRetrain() {
  try {
    const status = await api('/api/admin/retrain-status');
    if (status.status === 'running') {
      setText('#adminStatus', `Retraining (${status.step})...`);
      setText('#adminOutput', '');
      const poll = setInterval(async () => {
        try {
          const s = await api('/api/admin/retrain-status');
          if (s.step) {
            const prog = s.progress ? ` ${s.progress.label}` : '';
            setText('#adminStatus', `Retraining (${s.step})${prog}`);
          }
          if (s.status === 'completed') {
            clearInterval(poll);
            setText('#adminStatus', 'Retrained');
            setText('#adminOutput', JSON.stringify(s.metadata, null, 2));
            await Promise.all([loadPrediction(), loadStats()]);
          } else if (s.status === 'failed') {
            clearInterval(poll);
            setText('#adminStatus', 'Retrain failed');
            setText('#adminOutput', s.error);
          }
        } catch {}
      }, 5000);
    }
  } catch {}
}

Promise.allSettled([loadPrediction(), loadHistory(), loadStats(), checkPendingRetrain()]);
