import test from 'node:test';
import assert from 'node:assert/strict';
import {
  capturePortfolioCase, comparePortfolioCases, exampleInvestment, logicChecks, portfolioCaseSettings, portfolioSotp, readPortfolioCase,
} from '../src/engine/index.js';
import { caseCommitteeReport, caseComparisonJson, caseComparisonRows } from '../src/ui/caseReport.js';

const at = '2026-12-01T01:00:00.000Z';
const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-7, `${actual} vs ${expected}`);
const draft = (id, overrides = {}) => ({
  id, name: id, savedAt: at, modelVersion: '1.13.0', bySector: {}, plays: {}, investment: exampleInvestment(), ...overrides,
});

test('freezes operating value, play cash and the full investment model from the working case', () => {
  const working = draft('reit', { bySector: { hospitality: { occupancy: 78 } }, plays: { reit: { on: true } } });
  const item = capturePortfolioCase(working);
  const totals = portfolioSotp(working.bySector, working.plays);
  close(item.portfolio.total, totals.total);
  close(item.portfolio.cash, 1012.5);
  assert.equal(item.stress.recommendation, 'pilot');
  close(item.stress.options[1].tailLoss, 17.1222);
  working.bySector.hospitality.occupancy = 90;
  working.investment.scenarios[4].funding = 500;
  assert.equal(item.assumptions.bySector.hospitality.occupancy, 78);
  assert.equal(item.assumptions.investment.scenarios[4].funding, 350);
  assert.deepEqual(readPortfolioCase(JSON.parse(JSON.stringify(item))), item);
  assert.deepEqual(portfolioCaseSettings(item), item.assumptions);
  assert.equal(logicChecks(working).find(({ title }) => title.startsWith('Case value and cash')).status, 'pass');
});

test('rebases value and cash deltas and applies the same allocation across cases', () => {
  const baseline = capturePortfolioCase(draft('base'));
  const reit = capturePortfolioCase(draft('reit', { plays: { reit: { on: true } } }));
  const input = exampleInvestment();
  input.limits.maxCountry = 28;
  const strict = capturePortfolioCase(draft('strict', { investment: input }));
  const cases = [baseline, reit, strict];
  const first = comparePortfolioCases(cases, reit.id);
  const gross = 450 / 0.065;
  const fees = gross * 0.15 * 0.025;
  const rerating = gross - 450 / 0.075;
  const redeployment = 1012.5 * (0.09 / 0.065 - 1);
  close(first.columns[0].evDelta, -(rerating + redeployment - fees));
  close(first.columns[0].cashDelta, -1012.5);
  assert.deepEqual(first.columns.map(({ option }) => option.id), ['pilot', 'pilot', 'hold']);
  assert.equal(first.sharedScenarios.length, 5);
  const fixed = comparePortfolioCases(cases, baseline.id, 'full');
  assert.deepEqual(fixed.columns.map(({ option }) => option.id), ['full', 'full', 'full']);
  assert.deepEqual(fixed.columns[2].option.breaches, ['Country concentration']);
  assert.equal(caseComparisonRows(fixed).find(({ label }) => label === 'Value vs baseline (AED)').values[1], '+AED 1.29bn');
  assert.deepEqual(comparePortfolioCases([], null).columns, []);
});

test('aligns reordered scenarios and separates cases with different shocks', () => {
  const input = exampleInvestment();
  const base = capturePortfolioCase(draft('base'));
  input.scenarios.reverse();
  const reverse = capturePortfolioCase(draft('reverse', { investment: input }));
  const aligned = comparePortfolioCases([base, reverse], base.id);
  assert.equal(aligned.sharedScenarios[0].label, 'Trade normalization');
  assert.deepEqual(aligned.sharedScenarios[0].returns, [16.218400000000003, 16.218400000000003]);
  input.scenarios[0].fx += 1;
  const changed = capturePortfolioCase(draft('changed', { investment: input }));
  assert.equal(comparePortfolioCases([base, changed], base.id).sharedScenarios, null);
});

test('validates identity, corrupted snapshots and invalid live investment assumptions', () => {
  assert.throws(() => capturePortfolioCase(draft('base', { name: '   ' })), /case name/);
  const input = exampleInvestment();
  input.scenarios[0].weight = 29;
  assert.throws(() => capturePortfolioCase(draft('invalid', { investment: input })), /100%/);
  const saved = capturePortfolioCase(draft('base'));
  assert.throws(() => readPortfolioCase({ ...saved, portfolio: { ...saved.portfolio, cash: null } }), /incomplete/);
  assert.throws(() => readPortfolioCase({ ...saved, stress: { ...saved.stress, options: [] } }), /incomplete/);
});

test('exports selected cases with reproducible inputs and renders report text safely', () => {
  const input = exampleInvestment();
  input.basis = '<img src=x onerror=alert(1)>';
  const item = capturePortfolioCase(draft('case', { investment: input, name: '<script>alert(1)</script>' }));
  const comparison = comparePortfolioCases([item], item.id, 'pilot');
  const json = caseComparisonJson(comparison, at);
  assert.equal(json.cases[0].displayedAllocation, 'pilot');
  assert.deepEqual(json.cases[0].assumptions, item.assumptions);
  assert.deepEqual(json.cases[0].stress, item.stress);
  assert.equal(Object.hasOwn(json.cases[0], 'ballots'), false);
  const html = caseCommitteeReport(comparison, at);
  assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.ok(html.includes('&lt;img src=x onerror=alert(1)&gt;'));
  assert.ok(html.includes('Returns by shared scenario'));
  assert.doesNotMatch(html, /<(script|img)\b/i);
});

test('committee exports carry recorded decisions and escape decision text', () => {
  const item = capturePortfolioCase(draft('decision-case'));
  const comparison = comparePortfolioCases([item], item.id);
  const decision = { position: 'conditional', chairName: 'Committee chair', rationale: 'Check <script>funding</script>',
    conditions: 'Confirm pricing', followUpDate: '2026-12-15', recordedAt: at };
  const decisions = { [item.id]: decision };
  assert.equal(caseComparisonRows(comparison, decisions).at(-1).values[0], 'Approve with conditions');
  assert.deepEqual(caseComparisonJson(comparison, at, decisions).cases[0].committeeDecision, decision);
  assert.equal(Object.hasOwn(caseComparisonJson(comparison, at).cases[0], 'committeeDecision'), false);
  const html = caseCommitteeReport(comparison, at, decisions);
  assert.ok(html.includes('Confirm pricing'));
  assert.ok(html.includes('&lt;script&gt;funding&lt;/script&gt;'));
  assert.doesNotMatch(html, /<script>/i);
});
