import assert from 'node:assert/strict';
import test from 'node:test';
import { MARK_PROXIES, marketMarks, visitSnapshot, sinceLastVisit } from '../src/engine/marks.js';

// Daily series ending at `last`, with `days` flat points of `start` before the final step.
const daily = (start, last, n = 70) => Array.from({ length: n }, (_, i) => [new Date(Date.UTC(2026, 8, 1) + i * 864e5).toISOString().slice(0, 10), i === n - 1 ? last : start]);
const market = (id, start, last) => ({ id, label: id.toUpperCase(), interval: '1d', series: daily(start, last) });
const ROWS = [
  { id: 'realEstate', name: 'Real Estate', baseEv: 10_000 },
  { id: 'urbanServices', name: 'Urban Services', baseEv: 1_000 },
  { id: 'community', name: 'Community', baseEv: 500 },
];

test('every portfolio sector has a named listed proxy and a stated reason', () => {
  for (const id of ['realEstate', 'hospitality', 'leisure', 'retail', 'community', 'urbanServices']) {
    assert.ok(MARK_PROXIES[id]?.ids.length > 0, id);
    assert.ok(MARK_PROXIES[id].why.length > 10, id);
  }
});

test('a sector moves by the average move of its listed proxies over the chosen period', () => {
  const markets = [market('emaar-dev', 10, 11), market('dewa', 2, 2.2), market('salik', 5, 4.5), market('msci-uae', 20, 20)];
  const marks = marketMarks(ROWS, markets, { period: 'd1' });
  const re = marks.rows.find((r) => r.id === 'realEstate');
  assert.ok(Math.abs(re.change - 0.1) < 1e-9);
  assert.ok(Math.abs(re.markedEv - 11_000) < 1e-6);
  assert.ok(Math.abs(re.delta - 1_000) < 1e-6);
  const us = marks.rows.find((r) => r.id === 'urbanServices');
  assert.ok(Math.abs(us.change - 0) < 1e-9, 'DEWA +10% and Salik −10% average to zero');
  assert.deepEqual(us.proxies.map((p) => p.id), ['dewa', 'salik']);
  assert.ok(Math.abs(marks.delta - 1_000) < 1e-6);
  assert.ok(Math.abs(marks.change - 1_000 / 11_500) < 1e-9);
  assert.equal(marks.markedEv, marks.baseEv + marks.delta);
});

test('a sector whose proxies have no data for the period is held at its modelled value and flagged', () => {
  const marks = marketMarks(ROWS, [market('emaar-dev', 10, 11)], { period: 'd1' });
  const us = marks.rows.find((r) => r.id === 'urbanServices');
  assert.equal(us.change, null);
  assert.equal(us.markedEv, 1_000);
  assert.equal(us.delta, 0);
  assert.equal(marks.unpriced, 2);
});

test('longer periods compare with the price that many trading days back', () => {
  const series = daily(10, 10).map(([d], i) => [d, 10 + i * 0.1]);   // steady climb
  const marks = marketMarks([ROWS[0]], [{ id: 'emaar-dev', interval: '1d', series }], { period: 'm1' });
  const last = series.at(-1)[1], back = series.at(-22)[1];
  assert.ok(Math.abs(marks.rows[0].change - (last / back - 1)) < 1e-9);
});

test('a visit snapshot keeps last prices, deal links and the marked total', () => {
  const pulse = { generatedAt: '2026-12-01T10:00:00Z', markets: [market('emaar', 10, 11)] };
  const snap = visitSnapshot({ pulse, deals: [{ link: 'https://a' }, { link: 'https://b' }], at: 1000 });
  assert.deepEqual(snap, { at: 1000, generatedAt: '2026-12-01T10:00:00Z', prices: { emaar: 11 }, deals: ['https://a', 'https://b'] });
});

test('since the last visit: new deals, the biggest price moves and the portfolio change', () => {
  const prev = { at: 1, generatedAt: '2026-11-30T10:00:00Z', prices: { 'emaar-dev': 10, dewa: 2, salik: 5, brent: 90 }, deals: ['https://a'] };
  const pulse = { generatedAt: '2026-12-01T10:00:00Z', markets: [market('emaar-dev', 10, 10.5), market('dewa', 2, 2), market('salik', 5, 5.4), market('brent', 90, 81), market('gold', 1, 2)] };
  const deals = [{ link: 'https://a', title: 'old' }, { link: 'https://b', title: 'new one' }];
  const s = sinceLastVisit(prev, { pulse, deals, rows: ROWS });
  assert.equal(s.first, false);
  assert.deepEqual(s.newDeals.map((d) => d.title), ['new one']);
  assert.deepEqual(s.moves.map((m) => m.id), ['brent', 'salik', 'emaar-dev'], 'largest absolute move first; unchanged and unseen markets left out');
  assert.ok(Math.abs(s.moves[0].change + 0.1) < 1e-9);
  // Real estate +5% of 10,000 = 500; urban services avg(DEWA 0%, Salik +8%) = +4% of 1,000 = 40; community has no stored price.
  assert.ok(Math.abs(s.portfolio.delta - 540) < 1e-9);
  assert.ok(Math.abs(s.portfolio.change - 540 / 11_500) < 1e-9);
  assert.equal(s.portfolio.sectors.find((r) => r.id === 'community').change, null);
  assert.equal(s.fresh, true);
});

test('a first visit has nothing to compare with', () => {
  const s = sinceLastVisit(null, { pulse: { generatedAt: 'x', markets: [] }, deals: [], rows: ROWS });
  assert.equal(s.first, true);
  assert.deepEqual(s.newDeals, []);
  assert.deepEqual(s.moves, []);
  assert.equal(s.portfolio, null);
});

test('a broken stored snapshot is treated as a first visit', () => {
  for (const bad of [{}, { prices: 'x' }, { prices: {}, deals: null }, 'junk']) {
    assert.equal(sinceLastVisit(bad, { pulse: { generatedAt: 'x', markets: [] }, deals: [], rows: ROWS }).first, true);
  }
});

test('the same data as last time is reported as not fresh', () => {
  const prev = { at: 1, generatedAt: 'g', prices: {}, deals: [] };
  const s = sinceLastVisit(prev, { pulse: { generatedAt: 'g', markets: [] }, deals: [], rows: ROWS });
  assert.equal(s.fresh, false);
  assert.equal(s.portfolio, null);
});
