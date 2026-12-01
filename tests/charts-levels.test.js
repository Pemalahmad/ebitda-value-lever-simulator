import assert from 'node:assert/strict';
import test from 'node:test';
import { volumeProfile, levelsAt, confluenceZones, smcTargets, chartContext } from '../src/engine/charts/index.js';

const DAY = 86_400_000;
const b = (i, low, high, volume) => ({ time: i * DAY, open: low, high, low, close: high, volume });

test('volume profile spreads volume over each bar range and finds POC and the 70% value area', () => {
  const profile = volumeProfile([b(0, 10, 12, 100), b(1, 11, 12, 60), b(2, 13, 14, 40)], 4);
  assert.deepEqual(profile.bins.map((x) => x.volume), [50, 110, 0, 40]);
  assert.deepEqual({ poc: profile.poc, val: profile.val, vah: profile.vah }, { poc: 11.5, val: 10, vah: 12 });
});

test('volume profile handles flat bars, null volume and an all-zero window', () => {
  const profile = volumeProfile([b(0, 10, 10, 30), b(1, 10, 14, null), b(2, 13, 14, 10)], 4);
  assert.equal(profile.bins[0].volume, 30);
  assert.ok(profile.bins.every((x) => Number.isFinite(x.volume)));
  assert.equal(volumeProfile([b(0, 10, 11, 0), b(1, 11, 12, null)], 4), null);
});

const wave = Array.from({ length: 220 }, (_, i) => {
  const mid = 20 + 4 * Math.sin(i / 9) + 2 * Math.sin(i / 23);
  return { time: Date.UTC(2025, 0, 1) + i * DAY, open: mid - .2, high: mid + .6, low: mid - .6, close: mid + .2, volume: 1000 + (i % 11) * 90 };
});

test('level reader returns at most 8 scored levels and ignores bars after the evaluated one', () => {
  const i = 150;
  const full = levelsAt(wave, i, chartContext(wave));
  const prefix = wave.slice(0, i + 1);
  assert.deepEqual(levelsAt(prefix, i, chartContext(prefix)), full);
  assert.ok(full.length > 0 && full.length <= 8);
  assert.ok(full.every((l) => Number.isFinite(l.score) && Number.isFinite(l.price)));
});

test('confluence zones need two different level types within half an ATR', () => {
  const zones = confluenceZones([
    { price: 10, type: 'poc', score: 2 }, { price: 10.2, type: 'swing-high', score: 1 },
    { price: 12, type: 'round', score: 1 }, { price: 12.1, type: 'round', score: 1 },
  ], 1);
  assert.deepEqual(zones, [{ bottom: 10, top: 10.2, strength: 3, types: ['poc', 'swing-high'] }]);
});

test('SMC targets for a long sit above entry, liquidity first, then gaps or blocks, then zones', () => {
  const ctx = {
    pools: [{ side: 'buy', price: 12, known: 3, swept: null, broken: null }, { side: 'buy', price: 11, known: 3, swept: null, broken: null },
      { side: 'buy', price: 10.5, known: 3, swept: 4, broken: null }, { side: 'sell', price: 9, known: 3, swept: null, broken: null }],
    fvgs: [{ side: 'bear', top: 11.2, bottom: 10.8, known: 2, filled: null }],
    blocks: [{ side: 'bear', top: 12.5, bottom: 12.2, known: 2, mitigated: null, invalidated: null }],
    zones: [{ bottom: 13, top: 13.5, strength: 3, types: ['poc', 'round'] }],
  };
  assert.deepEqual(smcTargets({ side: 'long', entry: 10, i: 5 }, ctx),
    [{ price: 11, kind: 'liquidity' }, { price: 10.8, kind: 'fvg' }, { price: 13, kind: 'zone' }]);
  assert.ok(smcTargets({ side: 'short', entry: 10, i: 5 }, ctx).every((t) => t.price < 10));
});

test('level reader keeps levels on both sides of price after a breakout', () => {
  const breakout = [...wave.slice(0, 200), ...Array.from({ length: 20 }, (_, k) => {
    const mid = 30 + k * .3;
    return { time: wave[199].time + (k + 1) * DAY, open: mid - .2, high: mid + .6, low: mid - .6, close: mid + .2, volume: 1500 };
  })];
  const i = breakout.length - 1;
  const levels = levelsAt(breakout, i, chartContext(breakout));
  const close = breakout[i].close;
  assert.ok(levels.some((l) => l.price > close), 'at least one level above');
  assert.ok(levels.some((l) => l.price < close), 'at least one level below');
  assert.ok(levels.filter((l) => l.price > close).length <= 4 && levels.filter((l) => l.price <= close).length <= 4);
});
