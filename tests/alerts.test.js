import assert from 'node:assert/strict';
import test from 'node:test';
import { ALERT_TYPES, DEFAULT_RULES, alertTargets, describeRule, evaluateAlerts, moveSigma, validRule } from '../src/engine/alerts.js';

const NOW = Date.UTC(2026, 11, 1, 12);
const day = (i, n) => new Date(NOW - (n - 1 - i) * 864e5).toISOString().slice(0, 10);
// Daily series that alternates ±1% (daily σ ≈ 1%) and ends with a chosen last move.
const wobble = (n, lastMove) => {
  const out = [];
  let v = 100;
  for (let i = 0; i < n; i++) {
    if (i === n - 1) v *= 1 + lastMove;
    else if (i) v *= i % 2 ? 1.01 : 1 / 1.01;
    out.push([day(i, n), v]);
  }
  return out;
};
const flat = (n, start, last) => Array.from({ length: n }, (_, i) => [day(i, n), i === n - 1 ? last : start]);
const news = (days, title) => ({ title, link: `https://x/${encodeURIComponent(title)}`, source: 'Reuters', published: new Date(NOW - days * 864e5).toISOString() });
const ROWS = [
  { id: 'realEstate', name: 'Real Estate', baseEv: 20_000 },
  { id: 'urbanServices', name: 'Urban Services', baseEv: 4_000 },
];
const PULSE = {
  generatedAt: new Date(NOW).toISOString(),
  markets: [
    { id: 'dewa', label: 'DEWA', interval: '1d', series: wobble(80, 0.04) },
    { id: 'salik', label: 'Salik', interval: '1d', series: wobble(80, 0.001) },
    { id: 'emaar-dev', label: 'Emaar Development', interval: '1d', series: flat(80, 10, 10.8) },
    { id: 'dfm', label: 'DFM General', interval: '1mo', series: flat(20, 4000, 4100) },
  ],
  news: [
    news(1, 'Aldar acquires Dubai property developer for AED 2bn'),
    news(2, 'Emaar signs AED 300m contract for Dubai Hills villas'),
    news(1, 'Saudi PIF seeking to sell 25% stake in Newcastle United, FT reports'),
    news(3, 'ADQ to acquire remaining Abu Dhabi Ports shares and delist company'),
    news(1, 'Salik raises toll prices at two gates in Dubai'),
  ],
  sources: [],
};
const run = (rules) => evaluateAlerts(rules, { pulse: PULSE, rows: ROWS });

test('five rule types, and the example rules are all valid', () => {
  assert.deepEqual(ALERT_TYPES.map(([id]) => id), ['deal-size', 'market-move', 'fund-move', 'portfolio-mark', 'headline']);
  assert.ok(DEFAULT_RULES.length >= 4);
  for (const r of DEFAULT_RULES) assert.ok(validRule(r), r.id);
  assert.equal(validRule({ id: 'x', type: 'market-move', market: 'dewa', period: 'd9', mode: 'pct', threshold: 2 }), false, 'unknown period');
  assert.equal(validRule({ id: 'x', type: 'deal-size', minPct: -1 }), false, 'negative threshold');
  assert.equal(validRule({ id: 'x', type: 'headline', words: '  ' }), false, 'no words');
  assert.equal(validRule(null), false);
});

test('a move in standard deviations divides the move by daily volatility scaled to the period', () => {
  const s = moveSigma(PULSE.markets[0].series, 1);
  assert.ok(Math.abs(s.move - 0.04) < 1e-9);
  assert.ok(Math.abs(s.sigma - 0.01) < 0.0005, `daily σ ≈ 1%, got ${s.sigma}`);
  assert.ok(s.z > 3.8 && s.z < 4.1, `a 4% day on 1% volatility is about 4σ, got ${s.z}`);
  const w = moveSigma(PULSE.markets[0].series, 5);
  assert.ok(Math.abs(w.sigma - s.sigma * Math.sqrt(5)) < 0.002, 'a week scales by √5');
  assert.equal(moveSigma(flat(10, 1, 1), 1), null, 'too little history');
});

test('market rules fire on a % or a σ threshold, in the chosen direction, and always show the reading', () => {
  const [sig, pctRule, down, monthly] = run([
    { id: 'a', type: 'market-move', market: 'dewa', period: 'd1', mode: 'sigma', threshold: 2, direction: 'either', on: true },
    { id: 'b', type: 'market-move', market: 'emaar-dev', period: 'd1', mode: 'pct', threshold: 5, direction: 'either', on: true },
    { id: 'c', type: 'market-move', market: 'emaar-dev', period: 'd1', mode: 'pct', threshold: 5, direction: 'down', on: true },
    { id: 'd', type: 'market-move', market: 'dfm', period: 'd1', mode: 'sigma', threshold: 2, direction: 'either', on: true },
  ]);
  assert.equal(sig.hits.length, 1);
  assert.match(sig.reading, /DEWA 1D \+4\.0%, 3\.9σ/);
  assert.equal(pctRule.hits.length, 1, 'Emaar Development +8% passes 5%');
  assert.equal(down.hits.length, 0, 'a rise does not fire a "down" rule');
  assert.equal(monthly.hits.length, 0);
  assert.match(monthly.reading, /no daily history/);
});

test('deal rule: a stated deal size at or over the threshold share of a touched sector', () => {
  const [r] = run([{ id: 'a', type: 'deal-size', minPct: 5, on: true }]);
  assert.equal(r.hits.length, 1, 'AED 2bn is 10% of real estate (AED 20bn); AED 300m is 1.5%');
  assert.match(r.hits[0].title, /Aldar/);
  assert.match(r.hits[0].detail, /10% of Real Estate/);
  assert.equal(r.hits[0].kind, 'deal');
});

test('fund rule: any fund or one fund, any direction or one', () => {
  const [any, pifSell, adqSell] = run([
    { id: 'a', type: 'fund-move', fund: 'any', action: 'any', on: true },
    { id: 'b', type: 'fund-move', fund: 'pif', action: 'Sell', on: true },
    { id: 'c', type: 'fund-move', fund: 'adq', action: 'Sell', on: true },
  ]);
  assert.equal(any.hits.length, 2);
  assert.equal(pifSell.hits.length, 1);
  assert.equal(adqSell.hits.length, 0, 'ADQ is buying, not selling');
  assert.equal(pifSell.hits[0].kind, 'fund');
});

test('portfolio rule: the marked change over the period, against a ± threshold', () => {
  const [big, small] = run([
    { id: 'a', type: 'portfolio-mark', period: 'd1', minPct: 5, on: true },
    { id: 'b', type: 'portfolio-mark', period: 'd1', minPct: 9, on: true },
  ]);
  // Real estate +8% on AED 20bn; urban services (DEWA +4%, Salik +0.1%) ≈ +2.05% on AED 4bn → ≈ +7.0% of AED 24bn.
  assert.equal(big.hits.length, 1);
  assert.match(big.reading, /\+7\.0%/);
  assert.equal(small.hits.length, 0);
});

test('headline rule: whole words, any of a comma list, in the last 3 days', () => {
  const [r, none] = run([
    { id: 'a', type: 'headline', words: 'Salik, Newcastle', on: true },
    { id: 'b', type: 'headline', words: 'sal', on: true },
  ]);
  assert.equal(r.hits.length, 2);
  assert.equal(none.hits.length, 0, '"sal" is not a whole word in any headline');
});

test('rules that are off are listed but never fire; triggered rules come first', () => {
  const res = run([
    { id: 'off', type: 'headline', words: 'Salik', on: false },
    { id: 'quiet', type: 'headline', words: 'Bahrain', on: true },
    { id: 'hot', type: 'headline', words: 'Salik', on: true },
  ]);
  assert.deepEqual(res.map((r) => r.rule.id), ['hot', 'quiet', 'off']);
  assert.equal(res.find((r) => r.rule.id === 'off').hits.length, 0);
});

test('targets: which deals, fund moves, markets and the portfolio card carry a marker', () => {
  const res = run([
    { id: 'a', type: 'deal-size', minPct: 5, on: true },
    { id: 'b', type: 'fund-move', fund: 'pif', action: 'any', on: true },
    { id: 'c', type: 'market-move', market: 'dewa', period: 'd1', mode: 'sigma', threshold: 2, direction: 'either', on: true },
    { id: 'd', type: 'portfolio-mark', period: 'd1', minPct: 5, on: true },
  ]);
  const t = alertTargets(res);
  assert.equal(t.deals.size, 1);
  assert.equal(t.funds.size, 1);
  assert.deepEqual([...t.markets], ['dewa']);
  assert.equal(t.portfolio, true);
});

test('each rule reads as a plain sentence', () => {
  const labels = { dewa: 'DEWA' };
  assert.equal(describeRule({ type: 'market-move', market: 'dewa', period: 'd1', mode: 'sigma', threshold: 2, direction: 'either' }, labels), 'DEWA moves 2σ or more in a day, either way');
  assert.equal(describeRule({ type: 'deal-size', minPct: 5 }, labels), 'A deal of 5% or more of a portfolio sector’s value');
  assert.equal(describeRule({ type: 'fund-move', fund: 'pif', action: 'Sell' }, labels), 'PIF sells');
  assert.equal(describeRule({ type: 'fund-move', fund: 'any', action: 'any' }, labels), 'Any GCC fund move');
  assert.equal(describeRule({ type: 'portfolio-mark', period: 'w1', minPct: 3 }, labels), 'The marked portfolio moves 3% or more in a week');
  assert.equal(describeRule({ type: 'headline', words: 'Emaar, Salik' }, labels), 'A headline names Emaar or Salik');
});
