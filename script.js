const input = document.getElementById('imageInput');
const canvas = document.getElementById('chartCanvas');
const ctx = canvas.getContext('2d');
const results = document.getElementById('results');

input.addEventListener('change', async (event) => {
  const file = event.target.files?.[0];
  if (!file) return;

  const image = await loadImage(file);
  drawImageFit(image);

  try {
    const series = extractSeriesFromCanvas();
    const plan = createTradePlan(series);
    drawDetectedLine(series);
    renderResults(plan);
  } catch (error) {
    results.className = 'results';
    results.textContent = error.message;
  }
});

function loadImage(file) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = URL.createObjectURL(file);
  });
}

function drawImageFit(img) {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const scale = Math.min(canvas.width / img.width, canvas.height / img.height);
  const w = img.width * scale;
  const h = img.height * scale;
  const x = (canvas.width - w) / 2;
  const y = (canvas.height - h) / 2;
  ctx.drawImage(img, x, y, w, h);
}

function extractSeriesFromCanvas() {
  const { width, height } = canvas;
  const { data } = ctx.getImageData(0, 0, width, height);
  const ys = [];

  for (let x = 0; x < width; x++) {
    let bestY = -1;
    let bestScore = 0;

    for (let y = 1; y < height - 1; y++) {
      const i = (y * width + x) * 4;
      const up = ((y - 1) * width + x) * 4;
      const down = ((y + 1) * width + x) * 4;

      const lum = 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
      const lumUp = 0.2126 * data[up] + 0.7152 * data[up + 1] + 0.0722 * data[up + 2];
      const lumDown = 0.2126 * data[down] + 0.7152 * data[down + 1] + 0.0722 * data[down + 2];

      const gradient = Math.abs(lumDown - lumUp);
      const darkness = 255 - lum;
      const score = gradient * 0.6 + darkness * 0.4;

      if (score > bestScore) {
        bestScore = score;
        bestY = y;
      }
    }

    ys.push(bestScore > 35 ? bestY : null);
  }

  const filled = interpolateMissing(ys);
  if (filled.filter((v) => v !== null).length < width * 0.4) {
    throw new Error('Could not detect a clear chart line. Try a cleaner screenshot.');
  }

  const clean = filled.map((y) => (y === null ? height / 2 : y));
  const prices = clean.map((y) => height - y);
  const min = Math.min(...prices);
  const max = Math.max(...prices);
  if (max - min < 1) throw new Error('Detected signal is too flat for a trade setup.');

  return prices.map((p) => ((p - min) / (max - min)) * 100);
}

function interpolateMissing(arr) {
  const out = [...arr];
  for (let i = 0; i < out.length; i++) {
    if (out[i] !== null) continue;

    let left = i - 1;
    while (left >= 0 && out[left] === null) left--;
    let right = i + 1;
    while (right < out.length && out[right] === null) right++;

    if (left >= 0 && right < out.length) {
      const t = (i - left) / (right - left);
      out[i] = out[left] * (1 - t) + out[right] * t;
    } else if (left >= 0) {
      out[i] = out[left];
    } else if (right < out.length) {
      out[i] = out[right];
    }
  }
  return out;
}

function createTradePlan(series) {
  const tail = series.slice(-30);
  const entry = tail[tail.length - 1];

  const slope = linearSlope(tail);
  const vol = Math.max(1.5, averageAbsDiff(tail));

  let bias, stopLoss, takeProfit;
  if (slope >= 0) {
    bias = 'Long';
    const support = Math.min(...tail.slice(-10));
    stopLoss = Math.max(0, Math.min(entry - vol * 1.2, support - vol * 0.4));
    const risk = Math.max(0.1, entry - stopLoss);
    takeProfit = Math.min(100, entry + 2 * risk);
  } else {
    bias = 'Short';
    const resistance = Math.max(...tail.slice(-10));
    stopLoss = Math.min(100, Math.max(entry + vol * 1.2, resistance + vol * 0.4));
    const risk = Math.max(0.1, stopLoss - entry);
    takeProfit = Math.max(0, entry - 2 * risk);
  }

  const confidence = Math.min(95, Math.max(5, 30 + Math.abs(slope) * 45 + (1 / vol) * 25));

  return {
    bias,
    confidence,
    entry,
    stopLoss,
    takeProfit,
    explanation: `Slope ${slope.toFixed(3)}, volatility ${vol.toFixed(2)}. Uses recent swing level and 1:2 R/R.`,
  };
}

function linearSlope(values) {
  const n = values.length;
  const meanX = (n - 1) / 2;
  const meanY = values.reduce((a, b) => a + b, 0) / n;
  let num = 0, den = 0;
  for (let i = 0; i < n; i++) {
    num += (i - meanX) * (values[i] - meanY);
    den += (i - meanX) ** 2;
  }
  return den ? num / den : 0;
}

function averageAbsDiff(values) {
  let sum = 0;
  for (let i = 1; i < values.length; i++) sum += Math.abs(values[i] - values[i - 1]);
  return sum / Math.max(1, values.length - 1);
}

function drawDetectedLine(series) {
  const { width, height } = canvas;
  ctx.save();
  ctx.strokeStyle = '#16f2aa';
  ctx.lineWidth = 2;
  ctx.beginPath();
  series.forEach((v, i) => {
    const x = (i / (series.length - 1)) * width;
    const y = height - (v / 100) * height;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.stroke();
  ctx.restore();
}

function renderResults(plan) {
  results.className = 'results';
  results.innerHTML = `
    <div class="metric"><div class="label">Bias</div><div class="value">${plan.bias}</div></div>
    <div class="metric"><div class="label">Confidence</div><div class="value">${plan.confidence.toFixed(1)}%</div></div>
    <div class="metric"><div class="label">Entry (normalized)</div><div class="value">${plan.entry.toFixed(2)}</div></div>
    <div class="metric"><div class="label">Stop Loss</div><div class="value">${plan.stopLoss.toFixed(2)}</div></div>
    <div class="metric"><div class="label">Take Profit</div><div class="value">${plan.takeProfit.toFixed(2)}</div></div>
    <p>${plan.explanation}</p>
  `;
}
