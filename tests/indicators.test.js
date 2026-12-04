import assert from 'node:assert/strict';
import test from 'node:test';
import { adx, bollinger, ema, macd, obv, sma, stochastic, supertrend } from '../src/engine/charts/index.js';

const DAY = 86_400_000;
// A clean ramp: close rises 1 a day, high/low one point either side.
const ramp = (n, start = 100, step = 1) => Array.from({ length: n }, (_, i) => {
  const close = start + i * step;
  return { time: i * DAY, open: close - step / 2, high: close + 1, low: close - 1, close, volume: 1000 };
});
const near = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol, `${a} ≈ ${b}`);

test('SMA and EMA are null until n values, then match hand-worked values', () => {
  assert.deepEqual(sma([1, 2, 3, 4, 5], 3), [null, null, 2, 3, 4]);
  // EMA seeds with the SMA, then k = 2 / (n + 1) = 0.5.
  assert.deepEqual(ema([1, 2, 3, 4, 5], 3), [null, null, 2, 3, 4]);
  assert.deepEqual(ema([1, null, 3], 2), [null, null, null], 'a gap before the seed delays it');
});

test('MACD on a steady ramp settles at the EMA lag gap: 7 × the daily step, histogram near zero', () => {
  const { macd: line, signal, hist } = macd(ramp(300));
  assert.equal(line[24], null);
  near(line.at(-1), 7, 1e-6);
  near(signal.at(-1), 7, 1e-6);
  near(hist.at(-1), 0, 1e-6);
});

test('Bollinger bands use the population standard deviation of the last n closes', () => {
  const bars = ramp(20, 1);
  const { mid, upper, lower } = bollinger(bars, 20, 2);
  near(mid[19], 10.5);
  near(upper[19], 10.5 + 2 * Math.sqrt(399 / 12));
  near(lower[19], 10.5 - 2 * Math.sqrt(399 / 12));
  assert.equal(mid[18], null);
});

test('Stochastic %K places the close in the n-bar high-low range', () => {
  const { k, d } = stochastic(ramp(40), 14, 3);
  near(k.at(-1), 14 / 15 * 100);
  near(d.at(-1), 14 / 15 * 100);
  assert.equal(k[12], null);
});

test('OBV adds volume on up closes, subtracts it on down closes and holds on flat ones', () => {
  const bars = [10, 11, 10, 10, 12].map((close, i) => ({ time: i, open: close, high: close, low: close, close, volume: [5, 6, 7, 8, 9][i] }));
  assert.deepEqual(obv(bars), [0, 6, -1, -1, 8]);
});

test('ADX reads a one-way ramp as a pure trend: +DI leads, −DI is zero, ADX goes to 100', () => {
  const { adx: value, plus, minus } = adx(ramp(120), 14);
  assert.ok(plus.at(-1) > 0);
  near(minus.at(-1), 0);
  near(value.at(-1), 100, 1e-6);
  assert.equal(value[20], null, 'ADX needs 2n bars');
});

test('Supertrend follows a rise, then flips down on a crash', () => {
  const up = ramp(60);
  assert.equal(supertrend(up).dir.at(-1), 1);
  const crash = [...up, ...Array.from({ length: 15 }, (_, i) => {
    const close = 150 - i * 6;
    return { time: (60 + i) * DAY, open: close + 3, high: close + 4, low: close - 1, close, volume: 1000 };
  })];
  const st = supertrend(crash);
  assert.equal(st.dir.at(-1), -1);
  assert.ok(st.line.at(-1) > crash.at(-1).close, 'the line sits above price in a downtrend');
});
