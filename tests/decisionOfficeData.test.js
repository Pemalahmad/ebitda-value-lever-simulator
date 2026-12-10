import assert from 'node:assert/strict';
import { test } from 'node:test';
import { decisionOfficeData } from '../src/engine/decisionOfficeData.js';
import { evaluateInvestment, exampleInvestment } from '../src/engine/investment.js';

const model = evaluateInvestment(exampleInvestment());
const row = { label: 'Cash available', value: '100000', unit: 'AED', period: 'Q4 2026',
  type: 'source', reference: 'Treasury forecast', locator: 'Liquidity E5', issue: 'treasury' };
const brief = { answer: 'Pilot subject to financing', question: 'May we proceed?', sponsor: 'Treasury',
  deadline: '2026-12-20', hypotheses: [{ id: 'treasury', claim: 'Liquidity covers the pilot',
    test: 'Check runway', owner: 'Treasury', due: '2026-12-19', impact: 3, influence: 2, status: 'open' }],
  evidence: [row, { ...row, label: 'Unverified balance', reference: '' }, { ...row, label: 'Raw identifier', value: '00023' },
    { ...row, label: 'Literal text', value: '=1+1' }],
};

test('each deck figure and editable chart value has a single matching source record', () => {
  const data = decisionOfficeData(brief, model, 'Pilot');
  assert.equal(new Set(data.figures.map((item) => item.id)).size, data.figures.length);
  assert.equal(data.summary.length, 4);
  assert.equal(data.charts.length, 2);
  for (const figure of [...data.summary, ...data.charts.flatMap((chart) => chart.points.map((point) => point.figure))]) {
    assert.ok(data.figures.includes(figure));
    assert.equal(figure.source, model.inputs.basis);
    assert.equal(figure.period, model.inputs.asOf);
    assert.ok(figure.locator);
  }
  assert.deepEqual(data.charts[0].points.map(({ figure }) => figure.value), model.options.map((option) => option.robustDelta));
  assert.ok(data.inputs.some(([field, value]) => field === 'portfolioValue' && value === model.inputs.portfolioValue));
});

test('unreferenced evidence remains a gap and sourced text keeps its original meaning', () => {
  const data = decisionOfficeData(brief, null, 'Pilot');
  assert.equal(data.charts.length, 0);
  assert.equal(data.figures.find(({ label }) => label === row.label).value, 100000);
  assert.equal(data.figures.find(({ label }) => label === 'Raw identifier').value, '00023');
  assert.equal(data.figures.find(({ label }) => label === 'Literal text').value, '=1+1');
  assert.ok(!data.figures.some(({ label }) => label === 'Unverified balance'));
  assert.match(data.evidenceGaps[0][0], /Unverified balance/);
});
