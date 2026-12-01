// Series basics for the Charts tool: resampling, ATR, RSI and swing pivots.
// Bars are { time (UTC ms), open, high, low, close, volume|null } in ascending time.

const DAY = 86_400_000;

// Weeks run Saturday to Friday so both GCC calendars (Sun–Thu in Saudi Arabia,
// Mon–Fri in the UAE, Qatar, Kuwait and Bahrain) fall inside one weekly bar.
const weekKey = (time) => {
  const day = Math.floor(time / DAY);
  const weekday = (new Date(time).getUTCDay() + 1) % 7; // Saturday = 0
  return day - weekday;
};
const monthKey = (time) => { const d = new Date(time); return d.getUTCFullYear() * 12 + d.getUTCMonth(); };

export function resample(bars, unit) {
  const key = unit === 'M' ? monthKey : weekKey;
  const out = [];
  let current = null;
  let currentKey = null;
  for (const b of bars) {
    const k = key(b.time);
    if (k !== currentKey) {
      current = { time: b.time, open: b.open, high: b.high, low: b.low, close: b.close, volume: b.volume ?? 0 };
      currentKey = k;
      out.push(current);
    } else {
      current.high = Math.max(current.high, b.high);
      current.low = Math.min(current.low, b.low);
      current.close = b.close;
      current.volume += b.volume ?? 0;
    }
  }
  return out;
}

// Wilder average true range; null until n bars exist.
export function atr(bars, n = 14) {
  const out = Array(bars.length).fill(null);
  let value = 0;
  bars.forEach((b, i) => {
    const prev = bars[i - 1]?.close;
    const tr = prev == null ? b.high - b.low : Math.max(b.high - b.low, Math.abs(b.high - prev), Math.abs(b.low - prev));
    if (i < n) { value += tr / n; if (i === n - 1) out[i] = value; return; }
    value = (value * (n - 1) + tr) / n;
    out[i] = value;
  });
  return out;
}

// Wilder RSI on closes; null until n changes exist. Flat prices read 50.
export function rsi(bars, n = 14) {
  const out = Array(bars.length).fill(null);
  let gain = 0;
  let loss = 0;
  const read = () => (gain === 0 && loss === 0 ? 50 : loss === 0 ? 100 : 100 - 100 / (1 + gain / loss));
  for (let i = 1; i < bars.length; i += 1) {
    const change = bars[i].close - bars[i - 1].close;
    const up = Math.max(change, 0);
    const down = Math.max(-change, 0);
    if (i <= n) {
      gain += up / n;
      loss += down / n;
      if (i === n) out[i] = read();
    } else {
      gain = (gain * (n - 1) + up) / n;
      loss = (loss * (n - 1) + down) / n;
      out[i] = read();
    }
  }
  return out;
}

// Strict fractal pivots: a high above the n highs on each side (lows mirrored).
// Each pivot is only known n bars after it forms.
export function swings(bars, n = 2) {
  const out = [];
  for (let i = n; i + n < bars.length; i += 1) {
    let isHigh = true;
    let isLow = true;
    for (let k = i - n; k <= i + n; k += 1) {
      if (k === i) continue;
      if (bars[k].high >= bars[i].high) isHigh = false;
      if (bars[k].low <= bars[i].low) isLow = false;
    }
    if (isHigh) out.push({ kind: 'high', index: i, known: i + n, price: bars[i].high });
    if (isLow) out.push({ kind: 'low', index: i, known: i + n, price: bars[i].low });
  }
  return out;
}
