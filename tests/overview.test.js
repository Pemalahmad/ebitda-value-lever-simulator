import assert from 'node:assert/strict';
import test from 'node:test';
import { STRATEGY_STAGES, baseLevers, examplePlan, getSector, strategyOverview } from '../src/engine/index.js';

const NOW = Date.UTC(2026, 11, 4, 12);
const day = (back) => new Date(NOW - back * 864e5).toISOString().slice(0, 10);
// 40 daily closes ending today: flat at `from`, then `to` on the last day.
const jump = (from, to) => Array.from({ length: 40 }, (_, i) => [day(39 - i), i === 39 ? to : from]);
const news = (days, title) => ({ title, link: `https://x/${encodeURIComponent(title)}`, source: 'Reuters', published: new Date(NOW - days * 864e5).toISOString() });
const PULSE = {
  generatedAt: new Date(NOW).toISOString(),
  markets: [
    { id: 'emaar-dev', label: 'Emaar Development', interval: '1d', series: jump(10, 12.5) },
    { id: 'emaar', label: 'Emaar Properties', interval: '1d', series: jump(10, 12.5) },
    { id: 'dewa', label: 'DEWA', interval: '1d', series: jump(2.5, 2.5) },
    { id: 'salik', label: 'Salik', interval: '1d', series: jump(5, 5) },
    { id: 'brent', label: 'Brent', interval: '1d', series: jump(80, 60) },
  ],
  news: [news(1, 'Aldar acquires Dubai property developer for AED 2bn')],
  sources: [],
};
const OFFICIAL = { asOf: '2026-11-23', annual: [
  { year: 2024, transactions: 226000, valueAedBn: 761 }, { year: 2025, transactions: 270328, valueAedBn: 917 },
] };
const base = { pulse: PULSE, official: OFFICIAL, bySector: {}, plays: {}, trackers: {}, sectorId: 'hospitality', checks: { fails: 0, warns: 1, total: 90 }, now: NOW };
const stage = (o, id) => o.stages.find((s) => s.id === id);

test('the overview walks the seven strategy stages in order, each with a status, a headline and where to go', () => {
  const o = strategyOverview(base);
  assert.deepEqual(o.stages.map((s) => s.id), STRATEGY_STAGES.map((s) => s.id));
  assert.deepEqual(o.stages.map((s) => s.id), ['market', 'evidence', 'entry', 'value', 'execution', 'portfolio', 'timing']);
  for (const s of o.stages) {
    assert.ok(['attention', 'watch', 'ok', 'todo', 'reference'].includes(s.status), `${s.id} status ${s.status}`);
    assert.ok(s.title && s.question && s.headline && s.target?.tab, s.id);
    assert.equal(s.step, o.stages.indexOf(s) + 1);
  }
});

test('each stage reads its own data: signals, official values, the selected business, plans and the marked portfolio', () => {
  const o = strategyOverview(base);
  assert.equal(stage(o, 'market').status, 'attention');
  assert.match(stage(o, 'market').headline, /1 alert/);
  assert.match(stage(o, 'evidence').headline, /AED 917bn in 2025, \+20\.5% on 2024/);
  assert.equal(stage(o, 'evidence').status, 'ok');
  assert.equal(stage(o, 'value').status, 'todo');
  assert.match(stage(o, 'value').headline, /Hospitality: no levers moved/);
  assert.equal(stage(o, 'execution').status, 'todo');
  assert.match(stage(o, 'portfolio').headline, /modelled/);
  assert.equal(stage(o, 'timing').status, 'todo');
  assert.equal(stage(o, 'entry').status, 'reference');
});

test('moving levers turns the value stage into a result, and an example plan with late milestones needs attention', () => {
  const sector = getSector('urbanServices');
  const plan = examplePlan();
  const o = strategyOverview({ ...base, sectorId: 'urbanServices', bySector: { urbanServices: { ...baseLevers(sector), ...plan.targets } }, trackers: { urbanServices: plan } });
  assert.equal(stage(o, 'value').status, 'ok');
  assert.match(stage(o, 'value').headline, /Integrated Urban Services: EBITDA \+AED 85\.0m/);
  assert.equal(stage(o, 'execution').status, 'attention');
  assert.match(stage(o, 'execution').headline, /94% of planned impact realised/);
  assert.deepEqual(stage(o, 'execution').target, { tab: 'value', sector: 'urbanServices', anchor: 'vp-tracker' });
});

test('the dots are connected from data: a signal reaches a business through its listed peer, deals through the sector they name', () => {
  const o = strategyOverview(base);
  const property = o.links.find((l) => l.id === 'signal:property');
  assert.ok(property, 'the Emaar signal is linked');
  assert.match(property.text, /Real Estate & Land/);
  assert.match(property.text, /Emaar Development/);
  assert.equal(property.tone, 'positive');
  const deal = o.links.find((l) => l.id === 'deals:realEstate');
  assert.match(deal.text, /1 sized deal worth AED 2\.00bn named Real Estate & Land/);
  assert.ok(!deal.text.includes('%'), 'GCC-wide deal totals are not compared with one illustrative business');
  // Many sectors with deals never crowd out the other links: at most two deal lines.
  const busy = strategyOverview({ ...base, pulse: { ...PULSE, news: [
    news(1, 'Aldar acquires Dubai property developer for AED 2bn'), news(1, 'Hilton signs AED 1bn Dubai hotel contract'),
    news(2, 'Majid Al Futtaim acquires Dubai mall for AED 3bn'), news(2, 'DEWA signs AED 4bn Dubai utilities contract'),
  ] } });
  assert.ok(busy.links.filter((l) => l.id.startsWith('deals:')).length <= 2);
  const marks = o.links.find((l) => l.id === 'marks');
  assert.match(marks.text, /\+25\.0%/);
  assert.ok(o.links.every((l) => l.text && l.from && l.target?.tab), 'every link says where it comes from and where to look');
  assert.ok(o.links.length <= 8);
});

test('next actions come from the stages that need work, attention first, at most five', () => {
  const o = strategyOverview(base);
  assert.ok(o.actions.length >= 2 && o.actions.length <= 5);
  assert.equal(o.actions[0].stage, 'market');
  assert.ok(o.actions.some((a) => a.stage === 'value'));
  assert.ok(o.actions.every((a) => a.text && a.target?.tab));
  const failing = strategyOverview({ ...base, checks: { fails: 2, warns: 0, total: 90 } });
  assert.ok(failing.links.some((l) => l.id === 'checks' && /2 logic checks fail/.test(l.text)));
});

test('chart reads for listed peers fill the timing stage, and missing or stale data never throws', () => {
  const o = strategyOverview({ ...base, peers: [{ symbol: 'EMAAR', label: 'Strong buy', score: 0.9 }, { symbol: 'DEWA', label: 'Neutral', score: 0 }] });
  assert.equal(stage(o, 'timing').status, 'reference');
  assert.match(stage(o, 'timing').headline, /EMAAR Strong buy · DEWA Neutral/);
  const empty = strategyOverview({ now: NOW });
  assert.equal(empty.stages.length, 7);
  assert.match(stage(empty, 'market').headline, /No market snapshot/);
  const stale = strategyOverview({ ...base, now: NOW + 5 * 864e5 });
  assert.match(stage(stale, 'market').detail, /5 days old/);
});

test('every tab knows the next step in the flow, and the last one returns to the overview', async () => {
  const { nextStep } = await import('../src/ui/routes.js');
  assert.deepEqual(nextStep('pulse'), { tab: 'market', label: 'Market Tracker', why: 'Check the move against official Dubai real-estate evidence.' });
  assert.equal(nextStep('market').tab, 'entry');
  assert.equal(nextStep('entry').tab, 'value');
  assert.equal(nextStep('value').tab, 'portfolio');
  assert.equal(nextStep('portfolio').tab, 'quant');
  assert.equal(nextStep('quant').tab, 'overview');
  assert.equal(nextStep('overview'), null);
});

test('every check area links to the place that fixes it', async () => {
  const { checkAreaTarget } = await import('../src/ui/routes.js');
  assert.deepEqual(checkAreaTarget('Hospitality'), { tab: 'value', sector: 'hospitality' });
  assert.deepEqual(checkAreaTarget('100-day tracker · Integrated Urban Services'), { tab: 'value', sector: 'urbanServices', anchor: 'vp-tracker' });
  assert.deepEqual(checkAreaTarget('Portfolio plays'), { tab: 'portfolio', anchor: 'pl-plays' });
  assert.deepEqual(checkAreaTarget('GCC investment review'), { tab: 'portfolio', anchor: 'pl-investment' });
  assert.deepEqual(checkAreaTarget('Quant lab'), { tab: 'quant' });
  assert.deepEqual(checkAreaTarget('Live market'), { tab: 'pulse' });
  assert.deepEqual(checkAreaTarget('Market tracker'), { tab: 'market' });
  assert.deepEqual(checkAreaTarget('Market entry'), { tab: 'entry' });
  assert.deepEqual(checkAreaTarget('Value plan'), { tab: 'value' });
  assert.equal(checkAreaTarget('Something new'), null);
});

// ---------- doctrine: one score per business from measured inputs ----------
test('the normal distribution function is accurate where the score uses it', async () => {
  const { normalCdf } = await import('../src/engine/overview.js');
  assert.ok(Math.abs(normalCdf(0) - 0.5) < 1e-7);
  assert.ok(Math.abs(normalCdf(1.96) - 0.975) < 1e-4);
  assert.ok(Math.abs(normalCdf(-1) - 0.158655) < 1e-4);
});

test('the doctrine scores each business from weighted, normalised components and skips what cannot be measured', async () => {
  const { DOCTRINE, strategyDoctrine } = await import('../src/engine/overview.js');
  assert.ok(Math.abs(Object.values(DOCTRINE.weights).reduce((a, b) => a + b, 0) - 1) < 1e-12, 'weights sum to 1');
  const rows = strategyDoctrine({ pulse: PULSE, bySector: {}, plays: {}, trackers: {}, now: NOW });
  assert.deepEqual(rows.map((r) => r.id), ['realEstate', 'hospitality', 'leisure', 'retail', 'community', 'urbanServices']);
  const re = rows.find((r) => r.id === 'realEstate');
  // Peer +25% after a flat history (no volatility to scale by): momentum at its cap. One sized deal: the largest.
  assert.equal(re.momentum.change, 0.25);
  assert.equal(re.momentum.s, 1);
  assert.equal(re.deals.s, 1);
  assert.equal(re.value.s, 0);
  assert.equal(re.trend, null, 'no chart read supplied');
  assert.equal(re.delivery, null, 'no 100-day plan');
  // Available weights: momentum .25, deals .15, value .20 → 100 × (.25 + .15 + 0) / .60.
  assert.ok(Math.abs(re.score - 100 * 0.4 / 0.6) < 1e-9);
  assert.equal(re.posture, 'Accelerate');
  assert.deepEqual(re.signals, { alerts: 0, tailwinds: 1 }, 'the Emaar tailwind rests on its peer');
  const us = rows.find((r) => r.id === 'urbanServices');
  assert.equal(us.momentum.s, 0.5, 'a flat peer is neutral');
  assert.ok(Math.abs(us.score - 100 * 0.125 / 0.6) < 1e-9);
  assert.equal(us.posture, 'Protect');
});

test('volatility scales momentum, chart reads and plans add components, and a plan behind threshold caps the posture', async () => {
  const { strategyDoctrine } = await import('../src/engine/overview.js');
  // 80 sessions alternating ±1% (σ ≈ 1% a day), then +4.58% over the last 21 sessions ≈ +1σ√21.
  const wobble = Array.from({ length: 80 }, (_, i) => [day(79 - i), 100 * (i % 2 ? 1.01 : 1)]);
  const lift = wobble.map(([d, v], i) => [d, i >= 59 ? v * (1 + 0.0458 * (i - 58) / 21) : v]);
  const pulse = { ...PULSE, markets: PULSE.markets.map((m) => (m.id === 'emaar-dev' ? { ...m, series: lift } : m)) };
  const sector = getSector('urbanServices');
  const plan = examplePlan();
  const rows = strategyDoctrine({ pulse, bySector: { urbanServices: { ...baseLevers(sector), ...plan.targets } }, plays: {},
    trackers: { urbanServices: { ...plan, threshold: 0.99 } }, peers: [{ id: 'ae-EMAARDEV', score: 0.5 }], now: NOW });
  const re = rows.find((r) => r.id === 'realEstate');
  assert.ok(re.momentum.z > 0.5 && re.momentum.z < 1.6, `z ${re.momentum.z}`);
  assert.ok(re.momentum.s > 0.69 && re.momentum.s < 0.95, 'Φ(z), not a raw percentage');
  assert.deepEqual(re.trend, { composite: 0.5, s: 0.75 });
  const us = rows.find((r) => r.id === 'urbanServices');
  assert.ok(us.value.s > 0.9, 'value created is 79% of baseline EV, above the 25% cap');
  assert.ok(Math.abs(us.delivery.ratio - 0.9434) < 1e-3 && us.delivery.s === us.delivery.ratio);
  assert.equal(us.capped, 'delivery', 'realised 94% is under this plan’s 99% threshold');
  assert.ok(['Hold', 'Protect'].includes(us.posture));
});

test('the overview carries the numbers behind each stage and a marked-value path for the chart', async () => {
  const { markedPath } = await import('../src/engine/overview.js');
  const o = strategyOverview(base);
  assert.equal(o.facts.alerts, 1);
  assert.equal(o.facts.tailwinds, 1);
  assert.ok(Math.abs(o.facts.evidenceGrowth - (917 / 761 - 1)) < 1e-12);
  assert.ok(o.facts.portfolio > 30_000 && o.facts.markedChange > 0);
  assert.equal(o.facts.valueCreated, 0);
  assert.equal(o.facts.delivery, null);
  for (const s of o.stages) assert.ok(s.metric && s.metric.length <= 24, `${s.id} metric "${s.metric}" is a short figure`);
  for (const a of o.actions) assert.ok(a.label.length <= 44, `"${a.label}" is short`);
  const path = markedPath(o.portfolioRows, PULSE.markets, 30);
  assert.equal(path.length, 30);
  assert.equal(path[0].value, 100);
  assert.ok(path.at(-1).value > 100, 'the peers rose on the last day');
  assert.deepEqual(markedPath(o.portfolioRows, [], 30), []);
});
