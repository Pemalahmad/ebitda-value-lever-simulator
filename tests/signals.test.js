import assert from 'node:assert/strict';
import test from 'node:test';
import { INDICATORS, combineVotes, compositeScores, hitRate, indicatorSignals, scoreLabel, signalBacktest } from '../src/engine/charts/index.js';

const DAY = 86_400_000;
const bar = (i, close, spread = 1) => ({ time: i * DAY, open: close, high: close + spread, low: close - spread, close, volume: 1000 + (i % 7) * 50 });
const rise = Array.from({ length: 260 }, (_, i) => bar(i, 100 + i * 0.5));
const fall = Array.from({ length: 260 }, (_, i) => bar(i, 300 - i * 0.5));

test('every indicator belongs to one family and states its rule', () => {
  const families = new Set(INDICATORS.map((x) => x.family));
  assert.deepEqual([...families].sort(), ['momentum', 'structure', 'trend', 'volatility', 'volume']);
  for (const x of INDICATORS) assert.ok(x.id && x.name && x.rule, x.id);
  assert.equal(new Set(INDICATORS.map((x) => x.id)).size, INDICATORS.length);
});

test('trend indicators vote buy at the end of a steady rise and sell at the end of a steady fall', () => {
  const up = indicatorSignals(rise);
  const down = indicatorSignals(fall);
  for (const id of ['ema200', 'emaCross', 'supertrend', 'adx']) {
    assert.equal(up[id].votes.at(-1), 1, `${id} up`);
    assert.equal(down[id].votes.at(-1), -1, `${id} down`);
  }
  assert.match(up.ema200.read(rise.length - 1), /above EMA 200/);
  assert.equal(up.ema200.votes[150], 0, 'no vote before EMA 200 exists');
});

test('the composite averages each family first, so stacking one family cannot outvote the rest', () => {
  const votes = [
    { family: 'trend', vote: 1 }, { family: 'trend', vote: 1 }, { family: 'trend', vote: 1 }, { family: 'trend', vote: 1 },
    { family: 'momentum', vote: -1 },
  ];
  assert.equal(combineVotes(votes), 0);
  assert.equal(combineVotes([{ family: 'trend', vote: 1 }, { family: 'momentum', vote: 0 }]), 0.5);
  assert.equal(combineVotes([]), 0);
  assert.equal(scoreLabel(0.6), 'Strong buy');
  assert.equal(scoreLabel(0.25), 'Buy');
  assert.equal(scoreLabel(0), 'Neutral');
  assert.equal(scoreLabel(-0.25), 'Sell');
  assert.equal(scoreLabel(-0.6), 'Strong sell');
});

test('composite scores use only the chosen indicators', () => {
  const sig = indicatorSignals(rise);
  const all = compositeScores(sig, INDICATORS.map((x) => x.id));
  const one = compositeScores(sig, ['ema200']);
  assert.equal(one.at(-1), 1);
  assert.ok(all.at(-1) > 0);
  assert.equal(compositeScores(sig, []).at(-1), 0);
});

test('hit rate counts a call as right when price moves its way over the horizon, holdout only after the split', () => {
  const bars = Array.from({ length: 100 }, (_, i) => bar(i, 100 + i));
  const votes = bars.map((_, i) => (i % 2 ? 1 : -1));
  const r = hitRate(bars, votes, { horizon: 5, split: 0.5 });
  assert.equal(r.all.calls, 95);
  assert.equal(r.all.hits, 47, 'only the buy calls are right on a rising series');
  assert.equal(r.holdout.calls, 45);
  assert.equal(r.holdout.hits, 22);
  assert.ok(Math.abs(r.holdout.rate - 22 / 45) < 1e-12);
  assert.equal(hitRate(bars, bars.map(() => 0)).holdout.rate, null, 'no calls, no rate');
});

test('composite backtest goes long at a score threshold the next session, pays costs on each switch, and compares to buy and hold', () => {
  const bars = Array.from({ length: 10 }, (_, i) => bar(i, 100 * 1.01 ** i));
  const always = signalBacktest(bars, bars.map(() => 1), { threshold: 0.2, costBps: 0, slippageBps: 0, split: 0 });
  assert.ok(Math.abs(always.all.netReturn - (1.01 ** 9 - 1)) < 1e-9);
  assert.ok(Math.abs(always.all.benchmark - (1.01 ** 9 - 1)) < 1e-9);
  assert.equal(always.all.switches, 1);
  const never = signalBacktest(bars, bars.map(() => 0), { threshold: 0.2, costBps: 0, slippageBps: 0, split: 0 });
  assert.equal(never.all.netReturn, 0);
  const costly = signalBacktest(bars, bars.map(() => 1), { threshold: 0.2, costBps: 50, slippageBps: 50, split: 0 });
  assert.ok(costly.all.netReturn < always.all.netReturn);
  assert.ok(costly.all.exposure > 0.85);
});

test('hit rate also reports the training calls before the split', () => {
  const bars = Array.from({ length: 100 }, (_, i) => bar(i, 100 + i));
  const r = hitRate(bars, bars.map(() => 1), { horizon: 5, split: 0.5 });
  // Calls on bars 45–49 are scored with holdout prices, so they are in neither group.
  assert.equal(r.train.calls, 45);
  assert.equal(r.holdout.calls, 45);
  assert.equal(r.all.calls, 95);
  assert.equal(r.train.rate, 1);
});

test('forward selection adds the indicator that most improves training accuracy and reports holdout at each step', async () => {
  const { forwardSelection } = await import('../src/engine/charts/index.js');
  const bars = Array.from({ length: 120 }, (_, i) => bar(i, 100 + i));
  const fixed = (v) => ({ votes: bars.map(() => v), read: () => '' });
  const signals = { ema200: fixed(1), rsi: fixed(-1), obv: fixed(0) };
  const path = forwardSelection(bars, signals, { horizon: 5, split: 0.5 });
  assert.equal(path.length, 3);
  assert.deepEqual(path[0].ids, ['ema200']);
  assert.equal(path[0].train.rate, 1);
  assert.equal(path[0].holdout.rate, 1);
  assert.equal(path.at(-1).ids.length, 3);
  for (const step of path) assert.ok('added' in step && 'train' in step && 'holdout' in step);
});
