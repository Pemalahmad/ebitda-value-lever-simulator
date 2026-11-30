import test from 'node:test';
import assert from 'node:assert/strict';
import { exampleInvestment, evaluateInvestment, weightedTailLoss, adverseWeights, investmentStressDrivers,
  investmentBallot, addInvestmentBallot, orderedAssessments, investmentMinutes, INVESTMENT_SCHEMA } from '../src/engine/index.js';
import { logicChecks } from '../src/engine/checks.js';

const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, `Expected ${expected}, received ${actual}`);

test('the synthetic proposal qualifies at pilot size and fails the country cap at full size', () => {
  const result = evaluateInvestment(exampleInvestment());
  assert.equal(result.recommendation, 'pilot');
  const [hold, pilot, full] = result.options;
  close(hold.worstLoss, 21.45);
  close(pilot.robustDelta, 0.23852);
  close(pilot.tailLoss, 17.1222);
  close(pilot.worstLoss, 20.5924);
  close(pilot.concentration, 31);
  close(pilot.liquidity, 60.08);
  close(result.breakEvenReturnPct, 10.0185);
  assert.ok(result.scenarioCorrelation > 0.9 && result.scenarioCorrelation <= 1);
  assert.deepEqual(full.breaches, ['Country concentration']);
});

test('scenario attribution reconciles to the modeled return and scales funding shocks in basis points', () => {
  const { inputs, options } = evaluateInvestment(exampleInvestment());
  const drivers = investmentStressDrivers(inputs, options[1].allocation, 4);
  assert.deepEqual(drivers.map(({ label }) => label), ['Base return', 'Oil', 'Local demand', 'Freight cost', 'Funding spread', 'FX translation', 'Entry cost']);
  drivers.forEach(({ value }, index) => close(value, [7.48, -5.91, -11.732, -2.772, -6.356, -1.1424, -0.16][index]));
  for (const option of options) {
    option.returns.forEach((outcome, index) =>
      close(investmentStressDrivers(inputs, option.allocation, index).reduce((sum, { value }) => sum + value, 0), outcome));
  }
});

test('probability stress transfers partial mass without violating probability bounds', () => {
  const result = adverseWeights([-8, 0, 6], [0.1, 0.7, 0.2], 0.25);
  result.forEach((weight, index) => close(weight, [0.35, 0.65, 0][index]));
  close(weightedTailLoss([-8, -2, 6], [0.1, 0.7, 0.2], 0.25), 4.4);
  assert.deepEqual(adverseWeights([4, 4], [0.3, 0.7], 0.6), [0.3, 0.7]);
});

test('an extreme case with zero initial weight is still in scope for stress gating', () => {
  const data = exampleInvestment();
  data.scenarios[1].weight += data.scenarios[4].weight;
  data.scenarios[4].weight = 0;
  data.limits.maxStressLoss = 18;
  const result = evaluateInvestment(data);
  assert.equal(result.recommendation, 'hold');
  assert.ok(result.options[1].breaches.includes('Worst-case loss'));
});

test('strict validation rejects incomplete imports and invalid calendar or probability inputs', () => {
  assert.throws(() => evaluateInvestment({}), /GCC market/);
  assert.throws(() => evaluateInvestment({ ...exampleInvestment(), asOf: '2026-02-30' }), /date/);
  assert.throws(() => evaluateInvestment({ ...exampleInvestment(), portfolioValue: NaN }), /Portfolio value/);
  assert.throws(() => evaluateInvestment({ ...exampleInvestment(), pilotPct: 21 }), /Pilot allocation/);
  const data = exampleInvestment();
  data.scenarios[0].weight = 0;
  assert.throws(() => evaluateInvestment(data), /100%/);
});

test('stressed negative incremental return prevents a new allocation despite relaxed caps', () => {
  const data = exampleInvestment();
  data.candidate.returnPct = 0;
  data.limits.maxCountry = 100;
  data.limits.maxTailLoss = 100;
  data.limits.maxStressLoss = 100;
  const result = evaluateInvestment(data);
  assert.equal(result.recommendation, 'hold');
  assert.ok(result.options[1].eligible);
  assert.ok(result.options[1].robustDelta < 0);
});

const ballot = (member, order, role, position) => ({
  member, order, role, position, rationale: 'Test the risk controls', challenge: 'Would closure of a route change cash collections?',
});
const proposal = exampleInvestment();
const assessment = (inputs, value) => ({ schema: INVESTMENT_SCHEMA, kind: 'assessment', inputs, ballot: value });
const chair = ballot('Chair', 1, 'chair', 'pilot');
const newer = ballot('New member', 1, 'member', 'hold');
const older = ballot('Senior member', 2, 'member', 'pilot');
const decision = {
  decision: 'pilot', rationale: 'Within the limits and positive under stress.',
  conditions: 'Reassess freight costs before sizing up.', followUp: '2026-12-15', challenger: 'New member',
};

test('assessments bind to the assumptions and guard against duplicate members or chairs', () => {
  const collected = addInvestmentBallot(proposal, [], assessment(proposal, chair));
  assert.throws(() => addInvestmentBallot(proposal, collected, assessment(proposal, { ...chair, member: 'CHAIR' })), /already exists/);
  assert.throws(() => addInvestmentBallot(proposal, collected, assessment(proposal, { ...chair, member: 'Second' })), /already has a chair/);
  assert.throws(() => addInvestmentBallot(proposal, [], assessment({ ...proposal, pilotPct: 6 }, newer)), /different proposal/);
  assert.equal(investmentBallot({ ...older, rationale: '<img src=x onerror=alert(1)>' }).rationale, '<img src=x onerror=alert(1)>');
});

test('minutes preserve first assessments, chair-last order, revisions and dissent', () => {
  const initial = [chair, older, newer];
  assert.deepEqual(orderedAssessments(initial).map(({ member }) => member), ['New member', 'Senior member', 'Chair']);
  const minutes = investmentMinutes(evaluateInvestment(proposal), initial, {
    ...decision, revisions: { 'Senior member': { position: 'hold', rationale: 'Liquidity assumption needs a basis.' } },
  });
  assert.equal(minutes.participants[1].position, 'pilot');
  assert.equal(minutes.participants[1].finalPosition, 'hold');
  assert.deepEqual(minutes.dissent.map(({ member }) => member), ['New member', 'Senior member']);
  assert.throws(() => investmentMinutes(evaluateInvestment(proposal), [chair, newer], decision), /two independent/);
  assert.throws(() => investmentMinutes(evaluateInvestment(proposal), initial, { ...decision, decision: 'full' }), /risk limits/);
  assert.throws(() => investmentMinutes(evaluateInvestment(proposal), initial, {
    ...decision, revisions: { 'Senior member': { position: 'hold' } },
  }), /Explain each change/);
});

test('the workbook checks expose both an invalid proposal and the calculation checks', () => {
  const checks = (investment) => logicChecks({ investment }).filter((check) => check.area === 'GCC investment review');
  assert.deepEqual(checks(proposal).map(({ status }) => status), ['pass', 'pass', 'pass']);
  assert.deepEqual(checks({ ...proposal, targetPct: NaN }).map(({ status }) => status), ['fail']);
});
