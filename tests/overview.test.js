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
