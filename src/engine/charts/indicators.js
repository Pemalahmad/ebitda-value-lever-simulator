// Technical indicators for the Charts workspace. Every function is causal (bar i uses bars 0..i only)
// and returns arrays aligned to the input, with null during warm-up.
// Bars are { time, open, high, low, close, volume|null } in ascending time.
import { atr } from './series.js';

const closes = (bars) => bars.map((b) => b.close);

/** Simple moving average of `values` over n; null until n values exist. */
export function sma(values, n) {
  const out = Array(values.length).fill(null);
  let sum = 0;
  values.forEach((v, i) => {
    sum += v;
    if (i >= n) sum -= values[i - n];
    if (i >= n - 1) out[i] = sum / n;
  });
  return out;
}

/** Exponential moving average, k = 2/(n+1), seeded with the SMA of the first n consecutive values. */
export function ema(values, n) {
  const out = Array(values.length).fill(null);
  const k = 2 / (n + 1);
  let run = 0;
  let prev = null;
  values.forEach((v, i) => {
    if (v == null || !Number.isFinite(v)) { run = 0; prev = null; return; }   // a gap re-seeds the average
    if (prev == null) {
      run += 1;
      if (run === n) {
        let sum = 0;
        for (let j = i - n + 1; j <= i; j += 1) sum += values[j];
        prev = sum / n;
        out[i] = prev;
      }
      return;
    }
    prev = v * k + prev * (1 - k);
    out[i] = prev;
  });
  return out;
}

/** MACD line (EMA fast − EMA slow), its signal EMA and the histogram. */
export function macd(bars, { fast = 12, slow = 26, signal = 9 } = {}) {
  const c = closes(bars);
  const f = ema(c, fast);
  const s = ema(c, slow);
  const line = c.map((_, i) => (f[i] == null || s[i] == null ? null : f[i] - s[i]));
  const sig = ema(line, signal);
  return { macd: line, signal: sig, hist: line.map((v, i) => (v == null || sig[i] == null ? null : v - sig[i])) };
}

/** Bollinger bands: SMA n ± k population standard deviations of the last n closes. */
export function bollinger(bars, n = 20, k = 2) {
  const c = closes(bars);
  const mid = sma(c, n);
  const upper = Array(c.length).fill(null);
  const lower = Array(c.length).fill(null);
  mid.forEach((m, i) => {
    if (m == null) return;
    let sq = 0;
    for (let j = i - n + 1; j <= i; j += 1) sq += (c[j] - m) ** 2;
    const sd = Math.sqrt(sq / n);
    upper[i] = m + k * sd;
    lower[i] = m - k * sd;
  });
  return { mid, upper, lower };
}

/** Stochastic oscillator: %K = close's place in the n-bar high-low range; %D = SMA d of %K. */
export function stochastic(bars, n = 14, d = 3) {
  const k = bars.map((b, i) => {
    if (i < n - 1) return null;
    let hi = -Infinity;
    let lo = Infinity;
    for (let j = i - n + 1; j <= i; j += 1) { hi = Math.max(hi, bars[j].high); lo = Math.min(lo, bars[j].low); }
    return hi === lo ? 50 : (b.close - lo) / (hi - lo) * 100;
  });
  const dLine = Array(k.length).fill(null);
  for (let i = n - 1 + d - 1; i < k.length; i += 1) {
    let sum = 0;
    for (let j = i - d + 1; j <= i; j += 1) sum += k[j];
    dLine[i] = sum / d;
  }
  return { k, d: dLine };
}

/** On-balance volume: running total of volume, added on up closes and subtracted on down closes. */
export function obv(bars) {
  let total = 0;
  return bars.map((b, i) => {
    if (i > 0) {
      const change = b.close - bars[i - 1].close;
      total += change > 0 ? (b.volume ?? 0) : change < 0 ? -(b.volume ?? 0) : 0;
    }
    return total;
  });
}

/** Wilder ADX with +DI and −DI. DI from bar n, ADX from bar 2n − 1. */
export function adx(bars, n = 14) {
  const len = bars.length;
  const plus = Array(len).fill(null);
  const minus = Array(len).fill(null);
  const value = Array(len).fill(null);
  let sTr = 0;
  let sPlus = 0;
  let sMinus = 0;
  let dxSum = 0;
  let prevAdx = null;
  for (let i = 1; i < len; i += 1) {
    const b = bars[i];
    const p = bars[i - 1];
    const up = b.high - p.high;
    const down = p.low - b.low;
    const pdm = up > down && up > 0 ? up : 0;
    const mdm = down > up && down > 0 ? down : 0;
    const tr = Math.max(b.high - b.low, Math.abs(b.high - p.close), Math.abs(b.low - p.close));
    if (i <= n) { sTr += tr; sPlus += pdm; sMinus += mdm; } else {
      sTr = sTr - sTr / n + tr; sPlus = sPlus - sPlus / n + pdm; sMinus = sMinus - sMinus / n + mdm;
    }
    if (i < n) continue;
    plus[i] = sTr ? 100 * sPlus / sTr : 0;
    minus[i] = sTr ? 100 * sMinus / sTr : 0;
    const total = plus[i] + minus[i];
    const dx = total ? 100 * Math.abs(plus[i] - minus[i]) / total : 0;
    if (i < 2 * n - 1) { dxSum += dx; continue; }
    if (i === 2 * n - 1) { dxSum += dx; prevAdx = dxSum / n; } else prevAdx = (prevAdx * (n - 1) + dx) / n;
    value[i] = prevAdx;
  }
  return { adx: value, plus, minus };
}

/** Supertrend: an ATR band around the bar midpoint that trails price; dir is 1 (up) or −1 (down). */
export function supertrend(bars, n = 10, mult = 3) {
  const a = atr(bars, n);
  const line = Array(bars.length).fill(null);
  const dir = Array(bars.length).fill(null);
  let upper = null;
  let lower = null;
  let trend = 1;
  bars.forEach((b, i) => {
    if (a[i] == null) return;
    const mid = (b.high + b.low) / 2;
    const basicUpper = mid + mult * a[i];
    const basicLower = mid - mult * a[i];
    const prevClose = bars[i - 1]?.close;
    upper = upper == null || basicUpper < upper || prevClose > upper ? basicUpper : upper;
    lower = lower == null || basicLower > lower || prevClose < lower ? basicLower : lower;
    if (trend === -1 && b.close > upper) trend = 1;
    else if (trend === 1 && b.close < lower) trend = -1;
    dir[i] = trend;
    line[i] = trend === 1 ? lower : upper;
  });
  return { line, dir };
}
