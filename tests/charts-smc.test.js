import assert from 'node:assert/strict';
import test from 'node:test';
import { swings, structure, orderBlocks, fairValueGaps, liquidityPools } from '../src/engine/charts/index.js';

const DAY = 86_400_000;
// Bars from closes: open = previous close, high/low = close ± 0.5.
const fromCloses = (closes) => closes.map((close, i) => ({ time: i * DAY, open: i ? closes[i - 1] : close, high: close + .5, low: close - .5, close, volume: 100 }));

const trend = fromCloses([10, 11, 12, 11, 10.5, 11, 12, 13.2, 13.5, 12, 11, 9.6]);

test('first break is a BOS, a close through the last higher low is a CHoCH', () => {
  const events = structure(trend, swings(trend, 2));
  assert.deepEqual(events.map(({ kind, side, index, level, from }) => ({ kind, side, index, level, from })), [
    { kind: 'BOS', side: 'bull', index: 7, level: 12.5, from: 2 },
    { kind: 'CHoCH', side: 'bear', index: 11, level: 10, from: 4 },
  ]);
});

test('the CHoCH order block is the last bullish candle before the down leg', () => {
  const events = structure(trend, swings(trend, 2));
  const block = orderBlocks(trend, events).find((b) => b.side === 'bear');
  assert.deepEqual({ index: block.index, top: block.top, bottom: block.bottom, known: block.known }, { index: 8, top: 14, bottom: 13, known: 11 });
});

test('structure events never depend on future bars', () => {
  const closes = Array.from({ length: 160 }, (_, i) => 50 + 8 * Math.sin(i / 6) + 4 * Math.sin(i / 17) + (i % 5) * .3);
  const bars = fromCloses(closes);
  const all = structure(bars, swings(bars, 2));
  for (let k = 20; k <= bars.length; k += 13) {
    const slice = bars.slice(0, k);
    assert.deepEqual(structure(slice, swings(slice, 2)), all.filter((e) => e.known < k));
  }
});

test('a three-bar gap is a bullish FVG that fills when price trades back into it', () => {
  const bars = [
    { time: 0, open: 9.2, high: 10, low: 9, close: 9.8, volume: 1 },
    { time: DAY, open: 9.8, high: 12, low: 9.7, close: 11.8, volume: 1 },
    { time: 2 * DAY, open: 11.8, high: 11.5 + .5, low: 10.5, close: 11.9, volume: 1 },
    { time: 3 * DAY, open: 11.9, high: 12, low: 9.8, close: 10.2, volume: 1 },
  ];
  assert.deepEqual(fairValueGaps(bars), [{ side: 'bull', index: 1, known: 2, top: 10.5, bottom: 10, filled: 3 }]);
});

test('two equal highs form buy-side liquidity that is swept by a wick and close back below', () => {
  const bars = Array.from({ length: 16 }, (_, i) => ({ time: i * DAY, open: 18, high: 19, low: 17, close: 18, volume: 1 }));
  bars[14] = { time: 14 * DAY, open: 19, high: 20.4, low: 18.5, close: 19.9, volume: 1 };
  const pivots = [{ kind: 'high', index: 3, known: 5, price: 20 }, { kind: 'high', index: 9, known: 11, price: 20.1 }];
  const [pool] = liquidityPools(bars, pivots, Array(16).fill(1), .25);
  assert.deepEqual({ side: pool.side, price: pool.price, members: pool.members, known: pool.known, swept: pool.swept },
    { side: 'buy', price: 20.1, members: [3, 9], known: 11, swept: 14 });
});

test('highs further apart than the tolerance do not form a pool', () => {
  const bars = Array.from({ length: 16 }, (_, i) => ({ time: i * DAY, open: 18, high: 19, low: 17, close: 18, volume: 1 }));
  const pivots = [{ kind: 'high', index: 3, known: 5, price: 20 }, { kind: 'high', index: 9, known: 11, price: 20.5 }];
  assert.deepEqual(liquidityPools(bars, pivots, Array(16).fill(1), .25), []);
});

// The pools a reader sees at bar i, as plain data.
const poolsAt = (pools, i) => pools
  .filter((p) => p.known <= i && (p.superseded == null || p.superseded > i))
  .map((p) => ({ side: p.side, price: p.price, known: p.known, swept: p.swept != null && p.swept <= i ? p.swept : null, broken: p.broken != null && p.broken <= i ? p.broken : null }))
  .sort((a, b) => a.known - b.known || a.price - b.price);

test('liquidity pools never change in the past when later bars arrive', async () => {
  const { atr } = await import('../src/engine/charts/index.js');
  const { decodeGccBars } = await import('../src/engine/gccMarket.js');
  const { readFileSync } = await import('node:fs');
  for (const id of ['ae-EMAAR', 'ae-DU', 'ae-ARMX']) {
    const all = decodeGccBars(JSON.parse(readFileSync(`public/market-history/${id}.json`, 'utf8')),
      JSON.parse(readFileSync('public/market-history/catalog.json', 'utf8')).instruments.find((x) => x.id === id));
    const full = liquidityPools(all, swings(all), atr(all));
    for (const cut of [Math.floor(all.length / 2), Math.floor(all.length * .8)]) {
      const bars = all.slice(0, cut);
      const prefix = liquidityPools(bars, swings(bars), atr(bars));
      for (const i of [cut - 400, cut - 150, cut - 1]) assert.deepEqual(poolsAt(full, i), poolsAt(prefix, i), `${id} cut ${cut} bar ${i}`);
    }
  }
});
