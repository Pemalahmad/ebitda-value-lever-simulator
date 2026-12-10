import assert from 'node:assert/strict';
import { test } from 'node:test';
import { evaluateInvestment, exampleInvestment } from '../src/engine/investment.js';
import { briefGaps, briefMetrics, decisionBriefMarkdown, decisionEvidenceCsv } from '../src/engine/decisionBrief.js';

const result = evaluateInvestment(exampleInvestment());
const issue = { id: 'liq', claim: 'The pilot meets liquidity limits', test: 'Check treasury forecasts',
  owner: 'Treasury', due: '2026-12-20', impact: 3, influence: 2, status: 'open' };
const evidence = { issue: 'liq', label: 'Cash runway', value: '4.2', unit: 'months', period: 'Q4 2026',
  type: 'source', reference: 'Treasury forecast', locator: 'Liquidity tab, E5' };
const brief = { question: 'Should we pilot?', answer: 'Pilot subject to funding', sponsor: 'Committee chair',
  deadline: '2026-12-22', hypotheses: [issue], evidence: [evidence] };

test('brief figures retain the model option, assumption source and date', () => {
  const option = result.options.find((row) => row.id === result.recommendation);
  const rows = briefMetrics(result);
  assert.equal(rows.find((row) => row.id === 'robust-return').value, option.robustDelta);
  assert.ok(rows.every((row) => row.basis === result.inputs.basis && row.date === result.inputs.asOf));
  assert.deepEqual(briefMetrics(null), []);
});

test('evidence gaps require a traceable source linked to the hypothesis', () => {
  assert.deepEqual(briefGaps(brief, result), []);
  for (const changes of [{ type: 'assumption' }, { issue: 'different' }, { locator: '' }]) {
    assert.match(briefGaps({ ...brief, evidence: [{ ...evidence, ...changes }] }, result).join(' '), /traceable evidence/);
  }
});

test('exports carry the headline, open items and model calculations without executable CSV cells', () => {
  const csv = decisionEvidenceCsv({ ...brief, evidence: [{ ...evidence, value: '\t=1+1' }] }, result);
  assert.match(csv, /"'	=1\+1"/);
  assert.match(csv, /"Liquidity tab, E5"/);
  assert.match(csv, /Model calculation/);
  const markdown = decisionBriefMarkdown({ ...brief, evidence: [] }, result, 'Pilot proposal');
  assert.ok(markdown.indexOf('Pilot subject to funding') < markdown.indexOf('Supporting figures'));
  assert.match(markdown, /needs traceable evidence/);
});

test('Markdown escapes backslashes, table separators and active Markdown from sources', () => {
  const source = String.raw`annual\|report ![x](tracking) <table>`;
  const markdown = decisionBriefMarkdown({
    ...brief, evidence: [{ ...evidence, reference: source }],
  }, result, 'Pilot proposal');
  assert.ok(markdown.includes(String.raw`annual\\\|report \!\[x\](tracking) &lt;table&gt;`));
});
