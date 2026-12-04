import assert from 'node:assert/strict';
import test from 'node:test';
import { initialView, zoomView, panView, priceScale, niceTicks, timeTicks } from '../src/ui/components/quant/charts/viewport.js';

const DAY = 86_400_000;
const bars = Array.from({ length: 1000 }, (_, i) => ({ time: Date.UTC(2023, 0, 2) + i * DAY, open: 10, high: 10 + (i % 50) / 10, low: 9 - (i % 30) / 10, close: 10, volume: 1 }));

test('the first view shows the latest 120 bars, or all of a short history', () => {
  assert.deepEqual(initialView(1000), { start: 880, end: 1000 });
  assert.deepEqual(initialView(40), { start: 0, end: 40 });
});

test('zoom clamps between 20 bars and the full history', () => {
  const tight = zoomView({ start: 880, end: 1000 }, 1000, .01, .5);
  assert.ok(Math.abs(tight.end - tight.start - 20) < 1e-9);
  const wide = zoomView({ start: 880, end: 1000 }, 1000, 100, .5);
  assert.deepEqual(wide, { start: 0, end: 1000 });
});

test('zoom keeps the bar under the cursor in place', () => {
  const before = { start: 500, end: 700 };
  const anchor = .25;
  const after = zoomView(before, 1000, .5, anchor);
  const barBefore = before.start + (before.end - before.start) * anchor;
  const barAfter = after.start + (after.end - after.start) * anchor;
  assert.ok(Math.abs(barBefore - barAfter) <= 1);
});

test('pan clamps at both ends and keeps the span', () => {
  assert.deepEqual(panView({ start: 10, end: 110 }, 1000, -50), { start: 0, end: 100 });
  assert.deepEqual(panView({ start: 880, end: 980 }, 1000, 50), { start: 900, end: 1000 });
});

test('price scale reads only the visible bars, with padding', () => {
  const view = { start: 0, end: 5 };
  const { min, max } = priceScale(bars, view, 0);
  assert.equal(max, Math.max(...bars.slice(0, 5).map((b) => b.high)));
  assert.equal(min, Math.min(...bars.slice(0, 5).map((b) => b.low)));
});

test('nice ticks are ascending round steps inside the range', () => {
  const ticks = niceTicks(10.5, 14.3);
  assert.ok(ticks.length >= 3 && ticks.length <= 10);
  assert.ok(ticks.every((t, i) => t >= 10.5 && t <= 14.3 && (i === 0 || t > ticks[i - 1])));
  assert.deepEqual(niceTicks(10.5, 14.3), [10.5, 11, 11.5, 12, 12.5, 13, 13.5, 14]);
});

test('time ticks fall inside the view and are spaced for the width', () => {
  const ticks = timeTicks(bars, { start: 0, end: 1000 }, 800);
  assert.ok(ticks.length >= 2 && ticks.length <= 12);
  assert.ok(ticks.every(({ index, label }) => index >= 0 && index < 1000 && typeof label === 'string' && label));
});

test('study axes use round steps that cover the data', async () => {
  const { niceScale } = await import('../src/ui/components/quant/niceScale.js');
  assert.deepEqual(niceScale(54.55, 220.6, 5).ticks, [50, 100, 150, 200, 250]);
  assert.deepEqual(niceScale(-4.37, 4.03, 6).ticks, [-6, -4, -2, 0, 2, 4, 6]);
  assert.deepEqual(niceScale(0, .45, 4).ticks, [0, .2, .4, .6]);
  const flat = niceScale(100, 100);
  assert.ok(flat.min < 100 && flat.max > 100, 'a flat series still gets a range');
});

test('date axes tick on calendar boundaries inside the range', async () => {
  const { timeScaleTicks } = await import('../src/ui/components/quant/niceScale.js');
  const day = (s) => Date.parse(`${s}T00:00:00Z`);
  const years = timeScaleTicks(day('2010-02-22'), day('2026-12-01'), 5).map((t) => new Date(t).toISOString().slice(0, 10));
  assert.ok(years.length >= 4 && years.length <= 9);
  assert.ok(years.every((d) => d.endsWith('-01-01')), 'multi-year ranges tick on 1 January');
  const months = timeScaleTicks(day('2026-03-14'), day('2026-11-20'), 5).map((t) => new Date(t).toISOString().slice(0, 10));
  assert.ok(months.every((d) => d.endsWith('-01')) && months[0] >= '2026-03-14' && months.at(-1) <= '2026-11-20');
  assert.ok(months.length >= 3 && months.length <= 9);
});

test('the indicator pane uses a fixed range for bounded oscillators and fits the visible values otherwise', async () => {
  const { paneRange } = await import('../src/ui/components/quant/charts/viewport.js');
  assert.deepEqual(paneRange({ min: 0, max: 100, lines: [] }, 0, 3), [0, 100]);
  const fitted = paneRange({ lines: [{ values: [null, 2, 4, 99] }] }, 0, 3);
  assert.ok(fitted[0] < 2 && fitted[1] > 4 && fitted[1] < 99, 'only visible bars count');
  const withHist = paneRange({ lines: [{ values: [2, 3] }], hist: [1, 2] }, 0, 2);
  assert.ok(withHist[0] <= 0, 'a histogram keeps its zero line in view');
  assert.deepEqual(paneRange({ lines: [{ values: [5, 5] }] }, 0, 2), [4, 6]);
  assert.deepEqual(paneRange({ lines: [{ values: [null] }] }, 0, 1), [0, 1]);
});
