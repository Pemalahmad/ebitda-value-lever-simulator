import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compareDecisionBriefVersions } from '../src/engine/decisionBriefComparison.js';
import { evaluateInvestment, exampleInvestment } from '../src/engine/investment.js';

const model = evaluateInvestment(exampleInvestment());
const entry = {
  id: 'cash', issue: 'treasury', label: 'Cash available', value: '100000', unit: 'AED', period: 'Q4 2026',
  type: 'source', reference: 'Treasury report', locator: 'Table E5',
};
const before = {
  question: 'Approve the pilot?', answer: 'Pilot subject to funding', sponsor: 'Chair', deadline: '2026-12-30',
  hypotheses: [{ id: 'treasury', claim: 'Cash covers the pilot', test: 'Review liquidity', owner: 'Treasury',
    due: '2026-12-20', impact: 3, influence: 2, status: 'open' }],
  evidence: [entry],
};

test('comparison separates a revised answer and evidence from the frozen model', () => {
  const after = { ...before, answer: 'Hold pending funding', evidence: [
    { ...entry, value: '120000', reference: 'Revised report', locator: 'Table G6' },
  ] };
  const result = compareDecisionBriefVersions(before, after, model, 'Case');
  assert.deepEqual(result.recommendation.map((row) => row.status), ['Changed', 'Unchanged']);
  assert.equal(result.model.length, 10);
  assert.ok(result.model.every((row) => row.status === 'Unchanged'));
  assert.deepEqual(result.evidence[0].changed, ['value', 'source', 'location']);
  assert.equal(result.evidence[0].delta, 20_000);
  assert.equal(compareDecisionBriefVersions(after, before, model, 'Case').evidence[0].delta, -20_000);
});

test('comparison uses evidence identity and withholds unsourced values', () => {
  const after = { ...before, evidence: [
    { ...entry, id: 'missing', value: '999999', reference: '', type: 'missing' },
    { ...entry, id: 'added', label: 'New measure', unit: 'USD' },
  ] };
  const result = compareDecisionBriefVersions(before, after, model, 'Case');
  assert.deepEqual(result.evidence.map((row) => row.status), ['Removed', 'Added', 'Added']);
  assert.equal(result.evidence.find((row) => row.id === 'missing').after.value, null);
  const changedPeriod = { ...before, evidence: [{ ...entry, period: 'Q3 2026', value: '500000' }] };
  assert.equal(compareDecisionBriefVersions(before, changedPeriod, model, 'Case').evidence[0].delta, null);
});
