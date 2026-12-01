import assert from 'node:assert/strict';
import test from 'node:test';
import { SETUP_FAMILIES, runSetups, simulateTrade } from '../src/engine/charts/index.js';

const DAY = 86_400_000;
const bar = (i, open, high, low, close) => ({ time: Date.UTC(2025, 0, 1) + i * DAY, open, high, low, close, volume: 100 });
const costs = { costBps: 8, slippageBps: 5 };

test('a long that reaches its target exits there with R net of costs', () => {
  const bars = [bar(0, 10, 10.2, 9.8, 10), bar(1, 10, 11, 9.5, 10.8), bar(2, 10.8, 12.2, 10.5, 12)];
  const trade = simulateTrade(bars, { side: 'long', entryIndex: 1, stop: 9, target: 12 }, costs);
  assert.equal(trade.reason, 'target');
  assert.equal(trade.exitIndex, 2);
  assert.equal(trade.exit, 12);
  assert.ok(Math.abs(trade.r - (2 - .0013 * 22)) < 1e-9);
});

test('when stop and target are inside one bar the stop wins', () => {
  const bars = [bar(0, 10, 10.2, 9.8, 10), bar(1, 10, 12.5, 8.5, 11)];
  const trade = simulateTrade(bars, { side: 'long', entryIndex: 1, stop: 9, target: 12 }, costs);
  assert.deepEqual([trade.reason, trade.exit], ['stop', 9]);
});

test('a trade that goes nowhere for 30 bars exits on time at that close', () => {
  const bars = Array.from({ length: 40 }, (_, i) => bar(i, 10, 10.3, 9.7, 10.1));
  const trade = simulateTrade(bars, { side: 'short', entryIndex: 1, stop: 11, target: 8 }, costs);
  assert.deepEqual([trade.reason, trade.exitIndex, trade.exit], ['time', 31, 10.1]);
  assert.ok(trade.r < 0);
});

test('fewer than 60 bars returns every family with no trades', () => {
  const bars = Array.from({ length: 50 }, (_, i) => bar(i, 10, 11, 9, 10));
  const result = runSetups(bars);
  assert.deepEqual(result.map((f) => f.family), SETUP_FAMILIES.map(([id]) => id));
  assert.ok(result.every((f) => f.trades.length === 0 && f.stats.trades === 0));
});

test('setup backtests on a long series report consistent stats', () => {
  const bars = Array.from({ length: 1200 }, (_, i) => {
    const mid = 40 + 9 * Math.sin(i / 37) + 4 * Math.sin(i / 11) + 1.5 * Math.sin(i / 3);
    return { time: Date.UTC(2020, 0, 6) + Math.floor(i / 5) * 7 * DAY + (i % 5) * DAY, open: mid - .3 * Math.cos(i), high: mid + .9, low: mid - .9, close: mid + .3 * Math.cos(i), volume: 100 + (i % 9) * 10 };
  });
  const result = runSetups(bars, { split: .65 });
  assert.equal(result.length, 3);
  for (const family of result) {
    assert.equal(family.stats.trades, family.trades.length, family.family);
    assert.ok(family.trades.every((t) => Number.isFinite(t.r) && t.exitIndex >= t.entryIndex));
    assert.ok(family.trades.every((t, k) => k === 0 || t.entryIndex > family.trades[k - 1].exitIndex), 'one position at a time');
    assert.ok(family.holdout.trades <= family.stats.trades);
  }
  assert.ok(result.some((f) => f.trades.length > 0), 'fixture produces trades');
});

test('a gap through the stop exits at the open, not the stop price', () => {
  const bars = [bar(0, 10, 10.2, 9.8, 10), bar(1, 10, 10.4, 9.6, 10.1), bar(2, 8.5, 8.8, 8.2, 8.6)];
  const trade = simulateTrade(bars, { side: 'long', entryIndex: 1, stop: 9, target: 12 }, costs);
  assert.deepEqual([trade.reason, trade.exitIndex, trade.exit], ['stop', 2, 8.5]);
});

test('setups skip stops tighter than a quarter of ATR, so costs cannot dwarf the risk', async () => {
  const { atr } = await import('../src/engine/charts/index.js');
  const bars = Array.from({ length: 1200 }, (_, i) => {
    const mid = 40 + 9 * Math.sin(i / 37) + 4 * Math.sin(i / 11) + 1.5 * Math.sin(i / 3);
    return { time: Date.UTC(2020, 0, 6) + Math.floor(i / 5) * 7 * DAY + (i % 5) * DAY, open: mid - .3 * Math.cos(i), high: mid + .9, low: mid - .9, close: mid + .3 * Math.cos(i), volume: 100 };
  });
  const a = atr(bars);
  for (const family of runSetups(bars)) {
    for (const t of family.trades) assert.ok(Math.abs(t.entry - t.stop) >= .25 * a[t.entryIndex - 1] - 1e-9, `${family.family} at ${t.entryIndex}`);
  }
});

test('setup trades already closed never change when later bars arrive', async () => {
  const { decodeGccBars } = await import('../src/engine/gccMarket.js');
  const { readFileSync } = await import('node:fs');
  for (const id of ['ae-EMAAR', 'ae-DU', 'ae-ARMX']) {
    const all = decodeGccBars(JSON.parse(readFileSync(`public/market-history/${id}.json`, 'utf8')),
      JSON.parse(readFileSync('public/market-history/catalog.json', 'utf8')).instruments.find((x) => x.id === id));
    const full = runSetups(all);
    for (const cut of [Math.floor(all.length / 2), Math.floor(all.length * .8)]) {
      const prefix = runSetups(all.slice(0, cut));
      for (const fam of full) {
        const firstOpen = fam.trades.find((t) => t.exitIndex >= cut)?.entryIndex ?? Infinity;
        const settled = (list) => list.filter((t) => t.entryIndex < firstOpen && t.exitIndex < cut);
        assert.deepEqual(settled(prefix.find((f) => f.family === fam.family).trades), settled(fam.trades), `${id} ${fam.family} cut ${cut}`);
      }
    }
  }
});

test('an entry inside a bar can only be stopped on that bar, never reach target', () => {
  const bars = [bar(0, 10, 10.2, 9.8, 10), bar(1, 10, 11, 9.9, 10.1), bar(2, 10.1, 10.3, 9.95, 10.2), bar(3, 10.2, 10.9, 10.1, 10.8)];
  const trade = simulateTrade(bars, { side: 'long', entryIndex: 1, entry: 10, stop: 9.5, target: 10.8, entryBarTarget: false }, costs);
  assert.deepEqual([trade.reason, trade.exitIndex], ['target', 3]);
  assert.deepEqual([simulateTrade(bars, { side: 'long', entryIndex: 1, entry: 10, stop: 9.5, target: 10.8 }, costs).exitIndex], [1], 'open entries may reach target on the entry bar');
});

test('a resting entry the market gaps through fills at the open and is stopped at once', () => {
  // Long limit at 10 with stop 9.5; the bar opens at 9.2, beyond the stop.
  const bars = [bar(0, 10.4, 10.5, 10.1, 10.3), bar(1, 9.2, 9.4, 9.0, 9.3)];
  const trade = simulateTrade(bars, { side: 'long', entryIndex: 1, entry: 9.2, stop: 9.5, target: 11, riskBasis: .5, entryBarTarget: false }, costs);
  assert.deepEqual([trade.reason, trade.exitIndex, trade.entry, trade.exit], ['stop', 1, 9.2, 9.2]);
  assert.ok(trade.r < 0 && trade.r > -.1, 'only costs are lost, measured against the planned risk');
});
