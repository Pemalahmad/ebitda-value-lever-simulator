import assert from 'node:assert/strict';
import test from 'node:test';
import { htfSweepCisd } from '../src/engine/charts/index.js';

const DAY = 86_400_000;
const MONDAY = Date.UTC(2026, 0, 5);
// days[w][d] = [open, high, low, close] for week w, weekday d (Mon–Fri).
const build = (weeks) => weeks.flatMap((days, w) => days.map(([open, high, low, close], d) =>
  ({ time: MONDAY + (w * 7 + d) * DAY, open, high, low, close, volume: 100 })));
const flat = (low, high) => Array.from({ length: 5 }, () => [low + .5, high, low, low + .6]);

const sweepWeek = [[9, 9.1, 8.5, 8.6], [8.6, 8.7, 7.9, 8.0], [8.0, 8.1, 7.5, 7.8], [7.8, 8.3, 7.7, 8.2], [8.2, 8.6, 8.1, 8.5]];

test('a weekly low sweep followed by a daily close above the run open is a bullish CISD', () => {
  const daily = build([flat(10, 11), flat(8, 9.5), flat(9, 10), sweepWeek,
    [[8.5, 8.9, 8.4, 8.8], [8.8, 9.4, 8.7, 9.3], [9.3, 9.6, 9.2, 9.5], [9.5, 9.7, 9.4, 9.6], [9.6, 9.8, 9.5, 9.7]]]);
  const [setup, ...rest] = htfSweepCisd(daily, 'W', { pivotN: 1 });
  assert.equal(rest.length, 0);
  assert.deepEqual(setup, { side: 'bull', htfIndex: 3, sweptLevel: 8, sweepExtreme: 7.5, cisdIndex: 21, cisdLevel: 9, known: 21 });
});

test('no close beyond the run open within ten days means no setup', () => {
  const daily = build([flat(10, 11), flat(8, 9.5), flat(9, 10), sweepWeek, flat(8.2, 8.8), flat(8.2, 8.8)]);
  assert.deepEqual(htfSweepCisd(daily, 'W', { pivotN: 1 }), []);
});

test('HTF sweep + CISD never depends on future bars', () => {
  const daily = Array.from({ length: 900 }, (_, i) => {
    const mid = 40 + 9 * Math.sin(i / 37) + 4 * Math.sin(i / 11) + 1.5 * Math.sin(i / 3);
    return { time: MONDAY + Math.floor(i / 5) * 7 * DAY + (i % 5) * DAY, open: mid - .3 * Math.cos(i), high: mid + .9, low: mid - .9, close: mid + .3 * Math.cos(i), volume: 100 };
  });
  const all = htfSweepCisd(daily, 'W');
  assert.ok(all.length > 0, 'fixture produces setups');
  for (let k = 120; k <= daily.length; k += 97) {
    assert.deepEqual(htfSweepCisd(daily.slice(0, k), 'W'), all.filter((s) => s.known < k));
  }
});
