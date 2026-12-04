// Regression tests for defects found in the 2026-12-04 whole-code review.
import assert from 'node:assert/strict';
import test from 'node:test';
import * as E from '../src/engine/index.js';
import { fundAction, fundMoves } from '../src/engine/funds.js';
import { classify, signals, stats } from '../src/engine/pulse.js';
import { evaluateAlerts } from '../src/engine/alerts.js';
import { setupCandidates } from '../src/engine/charts/setups.js';
import { ema } from '../src/engine/charts/indicators.js';

const DAY = 864e5;

test('order-block retests are not filtered by the fill bar’s own close (no look-ahead)', () => {
  const bars = Array.from({ length: 12 }, (_, i) => ({ time: i * DAY, open: 10, high: 10.5, low: 9.5, close: 10, volume: 1 }));
  const block = { known: 5, side: 'bull', top: 10, bottom: 9, mitigated: 8, invalidated: 8 };
  const ctx = { events: [{ kind: 'BOS', side: 'bull', index: 5 }], blocks: [block], pools: [] };
  const { obRetest } = setupCandidates(bars, ctx, 'W');
  assert.equal(obRetest.length, 1, 'a retest whose bar later closes through the block is still a trade (and a loss)');
  assert.equal(obRetest[0].entryIndex, 8);
});

test('deal sizes read thousands separators as thousands', () => {
  const near = (title, expected) => assert.ok(Math.abs(E.parseAmountAedBn(title) - expected) < 0.005, `${title} → ${E.parseAmountAedBn(title)}, expected ${expected}`);
  near('PIF raises $1,200 million loan', 4.407);
  near('Aldar signs AED 1,500 million deal', 1.5);
  near('ADQ in SAR 2,500m deal', 2.448);
  near('Dh10,000 million', 10);
  near('Emaar buys $1.2bn stake', 4.407);
  near('deal worth $12,5bn', 45.906);   // a decimal comma stays a decimal
  near('AED 1,234,500 million', 1234.5);
});

test('fund moves: unrelated stories that share a weekday or a Title Case word stay separate', () => {
  const at = (d, title) => ({ title, link: `http://x/${encodeURIComponent(title)}`, published: new Date(Date.UTC(2026, 10, 20 + d)).toISOString(), source: 's' });
  const now = Date.UTC(2026, 10, 30);
  const count = (news) => fundMoves(news, { now, windowDays: 30 }).length;
  assert.equal(count([at(0, 'Mubadala buys stake in French insurer after Monday board vote'), at(3, 'Mubadala invests $500m in Brazilian biofuel plant, sources said Monday')]), 2);
  assert.equal(count([at(0, 'ADQ Acquires Majority Of Turkish Lender In Landmark Deal'), at(1, 'ADQ Backs Landmark Egyptian Port Expansion')]), 2);
  // A distinctive name in sentence case still joins two reports of one story.
  assert.equal(count([at(0, 'PIF seeking to sell 25% stake in Newcastle United, FT reports'), at(1, 'Saudi fund PIF weighs sale of part of Newcastle holding')]), 1);
});

test('fund actions: a bond or sukuk sale is a raise, and raising a stake is a buy', () => {
  assert.equal(fundAction('Saudi wealth fund PIF sells $2 billion in bonds'), 'Raise');
  assert.equal(fundAction('ADQ sells sukuk worth $1bn'), 'Raise');
  assert.equal(fundAction('PIF raises stake in Nintendo'), 'Buy');
  assert.equal(fundAction('Mubadala raises stake in Aldar to 30%'), 'Buy');
  assert.equal(fundAction('PIF sells stake in Newcastle'), 'Sell');
  assert.equal(fundAction('PIF raises $5bn loan'), 'Raise');
});

test('aggregating a large DLD file does not overflow the call stack', () => {
  const txns = Array.from({ length: 150_000 }, (_, i) => ({ date: new Date(Date.UTC(2025, 0, 1 + (i % 300))), type: 'Sales', registration: 'Ready', area: `A${i % 50}`,
    propertyType: 'Unit', rooms: '1 B/R', project: 'P', masterProject: '', amount: 1e6 + i, size: 80 }));
  assert.equal(E.aggregate(txns).totals.deals, 150_000);
});

test('the lever bridge always reconciles to scenario EBITDA, including small interactions', () => {
  const sector = E.getSector('hospitality');
  const b = E.bridge(sector, { ...E.baseLevers(sector), occupancy: 73.68, adr: 1121.8, fnbSpend: 389.5, energy: 53.6 });
  const sum = b.steps.reduce((a, s) => a + s.delta, 0);
  assert.ok(Math.abs(b.start + sum - b.end) < 1e-9, `gap ${b.start + sum - b.end}`);
});

test('a new company’s assets stop depreciating at the end of their life', () => {
  for (const params of [E.NEWCO_PRESETS.saas, { ...E.NEWCO_PRESETS.saas, life: 2 }]) {
    const plan = E.newcoPlan(params);
    const da = plan.rows.reduce((a, r) => a + r.da, 0);
    const capex = plan.rows.reduce((a, r) => a + r.capex, 0);
    assert.ok(da <= capex + 1e-9, `life ${params.life}: D&A ${da.toFixed(2)} exceeds capex ${capex.toFixed(2)}`);
  }
  const two = E.newcoPlan({ ...E.NEWCO_PRESETS.saas, life: 2, maintPct: 0 });
  assert.ok(Math.abs(two.rows[0].da - two.setup / 2) < 1e-9 && Math.abs(two.rows[1].da - two.setup / 2) < 1e-9);
  assert.equal(two.rows[2].da, 0, 'nothing left to depreciate in year 3');
});

test('training hit rates never use prices from the holdout period', () => {
  const bars = Array.from({ length: 100 }, (_, i) => ({ close: 100 + i }));
  const votes = bars.map(() => 1);
  const a = E.hitRate(bars, votes, { horizon: 10, split: 0.65 });
  const b = E.hitRate(bars.map((x, i) => (i >= 65 ? { close: 1 } : x)), votes, { horizon: 10, split: 0.65 });
  assert.equal(a.train.calls, 55, 'calls whose outcome falls in the holdout are not training calls');
  assert.equal(b.train.rate, a.train.rate);
  assert.equal(a.train.calls + a.holdout.calls <= a.all.calls, true);
});

test('headline alert words match names that start or end with a symbol', () => {
  const now = Date.UTC(2026, 11, 1, 12);
  const news = ['e& buys stake in telecom tower firm', 'Dubai AI+ summit opens', 'S&P upgrades Dubai', 'Salik raises tolls']
    .map((title, i) => ({ title, link: `https://x/${i}`, source: 'R', published: new Date(now - DAY).toISOString() }));
  const [r, plain] = evaluateAlerts([{ id: 'a', type: 'headline', words: 'e&, AI+, S&P', on: true }, { id: 'b', type: 'headline', words: 'sal', on: true }],
    { pulse: { generatedAt: new Date(now).toISOString(), markets: [], news, sources: [] }, rows: [] });
  assert.equal(r.hits.length, 3);
  assert.equal(plain.hits.length, 0, 'a fragment still does not match inside a word');
});

test('an empty monthly series yields empty statistics instead of throwing', () => {
  assert.equal(stats([], { interval: '1mo' }).last, undefined);
  assert.equal(stats([], { interval: '1mo' }).m1, null);
  assert.deepEqual(signals({ markets: [{ id: 'dfm', interval: '1mo', series: [] }], news: [] }), []);
  const checks = E.logicChecks({ pulse: { generatedAt: new Date().toISOString(), markets: [{ id: 'dfm', label: 'DFM', interval: '1mo', series: [] }], news: [], sources: [] } });
  assert.ok(Array.isArray(checks));
});

test('a plan with an unlinked initiative survives its own CSV export and import', async () => {
  const { planFromCsv, planToCsv, normalisePlan } = await import('../src/engine/tracker.js');
  const sector = E.getSector('urbanServices');
  const base = E.examplePlan();
  const plan = normalisePlan({ ...base, initiatives: [...base.initiatives, { id: 'X', leverId: 'nope', title: 'Free initiative', start: base.start, due: base.start, status: 'Not started' }] });
  const back = planFromCsv(planToCsv(sector, plan));
  assert.deepEqual(back.errors ?? [], []);
  assert.equal(back.plan.initiatives.length, plan.initiatives.length);
});

test('the pronoun "us" is not the United States', () => {
  assert.deepEqual(classify('Dubai brokers tell us demand for villas is holding').countries, ['AE']);
  assert.ok(classify('US yields jump as Fed holds').countries.includes('US'));
  assert.ok(classify('U.S. and UAE sign trade pact').countries.includes('US'));
  const now = Date.UTC(2026, 11, 1);
  const [move] = fundMoves([{ title: 'PIF chief tells us fund buys stake in Riyadh Air', link: 'http://a', published: new Date(now - DAY).toISOString() }], { now });
  assert.notEqual(move.region, 'Abroad');
});

test('smaller fixes: leap-day windows, EMA re-seeding after a gap, and 5-column history rows', () => {
  const bars = ['2023-02-28', '2023-03-01', '2024-02-29'].map((d) => ({ time: Date.parse(d), close: 1 }));
  assert.equal(E.lastYears(bars, 1).length, 3, 'a year back from 29 Feb includes 28 Feb');
  assert.deepEqual(ema([1, 2, 3, null, 10, 20, 30], 2), [null, 1.5, 2.5, null, null, 15, 25]);
  const instrument = { count: 60, first: '2026-01-01', last: '2026-03-01' };
  const rows = Array.from({ length: 60 }, (_, i) => [new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10), 1, 2, 3, 4]);
  assert.throws(() => E.decodeGccArchive(rows, instrument), /integrity|columns/);
});

test('code-scanning fixes: prize filter stays fast, tag stripping leaves no open tag, version text is escaped', async () => {
  const { dealKind } = await import('../src/engine/deals.js');
  const { decode } = await import('../src/engine/pulse.js');
  const { changelogHasEntry } = await import('../scripts/ship-check.mjs');
  const started = Date.now();
  assert.equal(dealKind(`Emaar wins ${'thea '.repeat(60)}contract to buy tower`) !== undefined, true);
  assert.ok(Date.now() - started < 200, `prize filter took ${Date.now() - started} ms on a repetitive headline`);
  assert.equal(dealKind('Emaar wins the best developer award'), null);
  assert.equal(dealKind('Dubai Municipality wins multiple global, regional awards in Q3 2026'), null);
  assert.equal(decode('Rates &lt;b&gt;rise&lt;/b&gt; <scr<script>ipt>again'), 'Rates rise ipt>again');
  assert.equal(decode('Headline <script src=x'), 'Headline');
  assert.equal(decode('Brent &lt; $60 a barrel'), 'Brent < $60 a barrel', 'a real less-than sign stays');
  assert.equal(changelogHasEntry('## 1x35x0 (2026-12-05): T', '1.35.0'), false);
  assert.equal(changelogHasEntry('## 1.35.0 (2026-12-05): T', '1.35.0'), true);
  assert.equal(changelogHasEntry('## 1.35.0 (2026-12-05): T', '1.35.0\\'), false, 'a stray backslash does not break the pattern');
});
