// Market breadth and the all-listings evidence study (src/engine/marketStudy.js).
import assert from 'node:assert/strict';
import test from 'node:test';
import * as E from '../src/engine/index.js';
import { BREADTH_REGIMES, breadthRead, indicatorEvidence, marketBreadth, momentumVotes, scoreboardEvidence } from '../src/engine/marketStudy.js';

const DAY = 86_400_000;
const bar = (i, close) => ({ time: i * DAY, open: close, high: close * 1.01, low: close * 0.99, close, volume: 1000 + (i % 7) * 50 });
const series = (n, fn, from = 0) => Array.from({ length: n }, (_, i) => bar(from + i, fn(i)));
// A rise or fall with a small repeating wobble, so volatility is not zero.
const wobble = (i) => 1 + 0.004 * ((i * 7) % 5 - 2);
const rising = (n, from = 0) => series(n, (i) => (100 + i * 0.5) * wobble(i), from);
const falling = (n, from = 0) => series(n, (i) => (400 - i * 0.5) * wobble(i), from);
const listing = (id, country, bars) => ({ id, country, bars });

test('breadth counts the share of listings above their 50- and 200-day averages, per country and for the region', () => {
  const b = marketBreadth([listing('ae-A', 'AE', rising(300)), listing('ae-B', 'AE', rising(300)), listing('sa-C', 'SA', falling(300))]);
  assert.deepEqual(Object.keys(b).sort(), ['AE', 'GCC', 'SA']);
  const at = (g, key) => g[key].at(-1);
  assert.equal(at(b.AE, 'above50'), 1);
  assert.equal(at(b.SA, 'above200'), 0);
  assert.ok(Math.abs(at(b.GCC, 'above50') - 2 / 3) < 1e-9);
  assert.ok(Math.abs(at(b.GCC, 'above200') - 2 / 3) < 1e-9);
  assert.equal(at(b.GCC, 'n'), 3);
  assert.equal(b.GCC.dates.at(-1), '1970-10-27');
  assert.equal(b.GCC.dates.length, 260, 'the last 260 sessions by default');
});

test('breadth: a short history counts toward the 50-day share only, and a listing that stopped trading drops out', () => {
  const b = marketBreadth([listing('ae-A', 'AE', rising(300)), listing('ae-NEW', 'AE', falling(100, 200)), listing('ae-GONE', 'AE', rising(250))]);
  const g = b.AE;
  assert.equal(g.n.at(-1), 2, 'the listing whose last bar is 50 days old is not counted');
  assert.equal(g.above50.at(-1), 0.5);
  assert.equal(g.above200.at(-1), 1, 'only the listing with 200 bars has a 200-day reading');
  assert.equal(g.n[g.dates.indexOf('1970-09-07')], 3, 'it still counted while it traded');
});

test('breadth: advancers, decliners and 52-week highs and lows use only bars up to each day', () => {
  const flatThenJump = series(300, (i) => (i === 299 ? 130 : 100 + (i % 2)));
  const b = marketBreadth([listing('ae-A', 'AE', flatThenJump), listing('ae-B', 'AE', series(300, (i) => 400 - i))]);
  const g = b.AE;
  assert.equal(g.adv.at(-1), 1);
  assert.equal(g.dec.at(-1), 1);
  assert.equal(g.highs.at(-1), 1);
  assert.equal(g.lows.at(-1), 1);
  assert.equal(g.highs.at(-2), 0, 'the day before the jump is not a new high');
  const closedOnThatDay = marketBreadth([listing('ae-A', 'AE', rising(300)), listing('sa-B', 'SA', rising(299))]).GCC;
  assert.equal(closedOnThatDay.adv.at(-1) + closedOnThatDay.dec.at(-1), 1, 'a market that did not trade that day has no advance or decline');
  assert.equal(closedOnThatDay.n.at(-1), 2, 'but its trend state still counts');
});

test('breadth regimes follow the printed rules', () => {
  const read = (above50, above200) => breadthRead({ dates: ['2026-01-01'], n: [10], above50: [above50], above200: [above200], adv: [5], dec: [5], highs: [1], lows: [0] }).regime;
  assert.equal(read(0.7, 0.7), 'Broad advance');
  assert.equal(read(0.3, 0.65), 'Pullback in an uptrend');
  assert.equal(read(0.7, 0.3), 'Rebound in a downtrend');
  assert.equal(read(0.3, 0.3), 'Broad decline');
  assert.equal(read(0.5, 0.5), 'Mixed');
  assert.equal(read(null, null), null);
  assert.equal(BREADTH_REGIMES.length, 5);
  for (const r of BREADTH_REGIMES) assert.ok(r.name && r.rule);
  const r = breadthRead(marketBreadth([listing('ae-A', 'AE', rising(300)), listing('ae-B', 'AE', falling(300))]).AE);
  assert.equal(r.above50, 0.5);
  assert.equal(r.change50, 0, 'unchanged against 21 sessions earlier');
  assert.equal(r.netHighs, r.highs - r.lows);
});

test('evidence pools every listing: calls and hits add up, and the baseline is the share of windows that rose', () => {
  const lists = [listing('ae-A', 'AE', rising(400)), listing('ae-B', 'AE', rising(420)), listing('sa-C', 'SA', falling(400))];
  const ev = indicatorEvidence(lists, { horizon: 10, split: 0.65 });
  assert.equal(ev.listings, 3);
  assert.equal(ev.horizon, 10);
  assert.equal(ev.indicators.length, E.INDICATORS.length);
  const one = (bars) => E.hitRate(bars, E.indicatorSignals(bars).ema200.votes, { horizon: 10, split: 0.65 }).holdout;
  const ema = ev.indicators.find((x) => x.id === 'ema200');
  assert.equal(ema.holdout.calls, lists.reduce((a, l) => a + one(l.bars).calls, 0));
  assert.equal(ema.holdout.hits, lists.reduce((a, l) => a + one(l.bars).hits, 0));
  assert.ok(ema.holdout.rate > 0.9, 'a trend rule is right on steady trends');
  const up = lists.reduce((a, l) => a + E.hitRate(l.bars, l.bars.map(() => 1), { horizon: 10, split: 0.65 }).holdout.hits, 0);
  assert.equal(ev.baseline.hits, up);
  assert.ok(Math.abs(ema.edge - (ema.holdout.rate - ev.baseline.rate)) < 1e-12);
  assert.equal(ev.path.length, E.INDICATORS.length);
  assert.deepEqual(ev.path.map((s) => s.count), ev.path.map((_, k) => k + 1));
  assert.equal(new Set(ev.path.map((s) => s.added)).size, E.INDICATORS.length);
  assert.ok(ev.best >= 1 && ev.best <= E.INDICATORS.length);
});

test('evidence skips listings without open, high and low prices, and says how many it used', () => {
  const closesOnly = rising(400).map(({ time, close, volume }) => ({ time, close, volume }));
  const ev = indicatorEvidence([listing('ae-A', 'AE', rising(400)), listing('om-X', 'OM', closesOnly), listing('ae-S', 'AE', rising(100))]);
  assert.equal(ev.listings, 1);
  assert.equal(ev.skipped, 2);
});

test('momentum votes buy after a rise that is large for its volatility and never read ahead', () => {
  const bars = rising(200);
  const votes = momentumVotes(bars, 21);
  assert.equal(votes.length, bars.length);
  assert.equal(votes[30], 0, 'no call without 20 returns of volatility history before the move');
  assert.equal(votes.at(-1), 1);
  assert.equal(momentumVotes(falling(200), 21).at(-1), -1);
  const changed = bars.map((b, i) => (i > 150 ? { ...b, close: 1 } : b));
  assert.deepEqual(momentumVotes(changed, 21).slice(0, 151), votes.slice(0, 151));
});

test('scoreboard evidence scores the two price inputs 21 sessions ahead against always buying', () => {
  const ev = scoreboardEvidence([listing('ae-A', 'AE', rising(500)), listing('sa-B', 'SA', falling(500))]);
  assert.equal(ev.horizon, 21);
  assert.equal(ev.listings, 2);
  for (const key of ['momentum', 'trend']) {
    assert.ok(ev[key].holdout.calls > 0, key);
    assert.ok(ev[key].holdout.rate > 0.9, `${key} is right on steady trends`);
    assert.ok(Math.abs(ev[key].edge - (ev[key].holdout.rate - ev.baseline.rate)) < 1e-12);
  }
  assert.ok(Math.abs(ev.baseline.rate - 0.5) < 0.05, 'half the windows rose');
});

test('scoreboard weights can be changed: they are cleaned, rescaled to 100% and fall back to the defaults', () => {
  const sum = (w) => Object.values(w).reduce((a, b) => a + b, 0);
  assert.deepEqual(E.normaliseWeights(), E.DOCTRINE.weights);
  assert.deepEqual(E.normaliseWeights({ momentum: 0, trend: 0, deals: 0, value: 0, delivery: 0 }), E.DOCTRINE.weights);
  assert.deepEqual(E.normaliseWeights('x'), E.DOCTRINE.weights);
  const w = E.normaliseWeights({ momentum: 50, trend: 50, deals: -3, value: 'abc', delivery: 0, extra: 9 });
  assert.deepEqual(Object.keys(w), Object.keys(E.DOCTRINE.weights));
  assert.ok(Math.abs(sum(w) - 1) < 1e-12);
  assert.equal(w.momentum, 0.5);
  assert.equal(w.deals, 0);
  assert.equal(w.value, 0);
  const base = E.strategyDoctrine({});
  const valueOnly = E.strategyDoctrine({ weights: { value: 1 } });
  for (const [k, row] of valueOnly.entries()) {
    assert.ok(Math.abs(row.score - 100 * row.value.s) < 1e-9, row.id);
    assert.equal(row.posture, E.DOCTRINE.postures.find(([min]) => row.score >= min)[1]);
    assert.equal(base[k].id, row.id);
  }
});

test('the bundled breadth file covers the region and all six markets with aligned series', async () => {
  const { readFileSync } = await import('node:fs');
  const read = (name) => JSON.parse(readFileSync(new URL(`../public/market-history/${name}.json`, import.meta.url), 'utf8'));
  const breadth = read('breadth');
  const catalog = read('catalog');
  assert.equal(breadth.version, 1);
  assert.deepEqual(Object.keys(breadth.groups).sort(), ['AE', 'BH', 'GCC', 'KW', 'OM', 'QA', 'SA']);
  assert.equal(breadth.countries.GCC, catalog.instruments.length);
  for (const [name, g] of Object.entries(breadth.groups)) {
    for (const key of ['n', 'above50', 'above200', 'adv', 'dec', 'highs', 'lows']) assert.equal(g[key].length, g.dates.length, `${name}.${key}`);
    assert.deepEqual([...g.dates].sort(), g.dates, `${name} dates ascend`);
    for (const x of [...g.above50, ...g.above200]) assert.ok(x == null || (x >= 0 && x <= 1), `${name} share in range`);
    assert.ok(g.n.every((n) => n <= breadth.countries[name]), `${name} never counts more listings than it has`);
    assert.ok(breadthRead(g).regime, `${name} has a regime`);
  }
});

test('the bundled evidence file scores ten indicators at three horizons and both scoreboard inputs', async () => {
  const { readFileSync } = await import('node:fs');
  const ev = JSON.parse(readFileSync(new URL('../public/market-history/evidence.json', import.meta.url), 'utf8'));
  assert.equal(ev.version, 1);
  assert.deepEqual(Object.keys(ev.horizons), ['5', '10', '20']);
  assert.ok(ev.listings >= 30 && ev.bars > 100_000);
  for (const h of Object.values(ev.horizons)) {
    assert.deepEqual(h.indicators.map((x) => x.id), E.INDICATORS.map((x) => x.id));
    assert.equal(h.path.length, E.INDICATORS.length);
    assert.ok(h.best >= 1 && h.best <= E.INDICATORS.length);
    for (const x of h.indicators) assert.ok(Math.abs(x.edge - (x.holdout.rate - h.baseline.rate)) < 2e-4, x.id);
  }
  assert.equal(ev.scoreboard.horizon, 21);
  for (const key of ['momentum', 'trend']) assert.ok(ev.scoreboard[key].holdout.calls > 10_000, key);
});
