import assert from 'node:assert/strict';
import test from 'node:test';
import { resample, atr, rsi, swings } from '../src/engine/charts/index.js';

const DAY = 86_400_000;
export const bar = (date, open, high, low, close, volume = 100) => ({ time: Date.parse(`${date}T00:00:00Z`), open, high, low, close, volume });
const fromCloses = (closes, start = Date.UTC(2026, 0, 5)) => closes.map((c, i) => ({ time: start + i * DAY, open: c, high: c + 1, low: c - 1, close: c, volume: 100 }));

test('weekly resample folds a short holiday week into one bar', () => {
  const week = [bar('2026-04-06', 10, 12, 9, 11, 5), bar('2026-04-07', 11, 13, 10, 12, 6), bar('2026-04-09', 12, 12.5, 8, 9, null),
    bar('2026-04-13', 9, 10, 8.5, 9.5, 2)];
  const [first, second] = resample(week, 'W');
  assert.deepEqual(first, { time: week[0].time, open: 10, high: 13, low: 8, close: 9, volume: 11 });
  assert.equal(second.open, 9);
  assert.equal(resample(week, 'W').length, 2);
});

test('monthly resample yields one bar per calendar month', () => {
  const bars = [bar('2026-01-30', 1, 2, 1, 2), bar('2026-02-02', 2, 3, 2, 3), bar('2026-02-27', 3, 4, 3, 4)];
  const months = resample(bars, 'M');
  assert.equal(months.length, 2);
  assert.deepEqual([months[1].open, months[1].close, months[1].high], [2, 4, 4]);
});

test('RSI is null until the lookback, 100 for a straight rise and 50 when flat', () => {
  const up = rsi(fromCloses(Array.from({ length: 20 }, (_, i) => 10 + i)));
  assert.equal(up[13], null);
  assert.equal(up.at(-1), 100);
  assert.equal(rsi(fromCloses(Array(20).fill(10))).at(-1), 50);
});

test('ATR stays finite on flat bars and missing volume', () => {
  const flat = Array.from({ length: 20 }, (_, i) => ({ time: i * DAY, open: 5, high: 5, low: 5, close: 5, volume: null }));
  const values = atr(flat);
  assert.equal(values[12], null);
  assert.equal(values.at(-1), 0);
  assert.ok(values.slice(13).every(Number.isFinite));
});

test('swings are strict fractal pivots confirmed n bars later', () => {
  const highs = [1, 2, 5, 2, 1, 2, 3, 3, 1, 0, 1];
  const bars = highs.map((h, i) => ({ time: i * DAY, open: h, high: h, low: h - 0.5, close: h, volume: 1 }));
  const found = swings(bars, 2);
  assert.deepEqual(found.filter((s) => s.kind === 'high'), [{ kind: 'high', index: 2, known: 4, price: 5 }]);
  assert.ok(!found.some((s) => s.kind === 'high' && (s.index === 6 || s.index === 7)), 'equal highs are not strict pivots');
});

test('swings never use future bars', () => {
  const closes = Array.from({ length: 80 }, (_, i) => 50 + 10 * Math.sin(i / 4) + (i % 7));
  const bars = fromCloses(closes);
  const all = swings(bars, 2);
  for (let k = 10; k <= bars.length; k += 7) {
    assert.deepEqual(swings(bars.slice(0, k), 2), all.filter((s) => s.known < k));
  }
});

test('a Saudi Sunday-to-Thursday week is one weekly bar', () => {
  const days = ['2026-04-05', '2026-04-06', '2026-04-07', '2026-04-08', '2026-04-09', '2026-04-12'];
  const weeks = resample(days.map((d, i) => bar(d, 10 + i, 11 + i, 9 + i, 10.5 + i)), 'W');
  assert.equal(weeks.length, 2);
  assert.equal(weeks[0].close, 14.5);
});
