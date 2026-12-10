import { ALLOCATION_LABELS, GCC_MARKETS } from './investment.js';

export const EVIDENCE_TYPES = {
  source: 'Source document', assumption: 'Model assumption', missing: 'Evidence needed',
};

export const WORK_STATUS = {
  open: 'To investigate', supported: 'Supported', challenged: 'Challenged',
};

export function briefMetrics(result) {
  if (!result) return [];
  const option = result.options.find(({ id }) => id === result.recommendation);
  if (!option) return [];
  const record = (id, label, value, unit, method) => ({
    id, label, value, unit, method, basis: result.inputs.basis, date: result.inputs.asOf, type: 'Model calculation',
  });
  return [
    record('allocation', 'Modeled allocation', option.allocation, '%', 'Allocation of the option selected by the investment model.'),
    record('robust-return', 'Robust return uplift vs hold', option.robustDelta, 'pp', 'Portfolio return uplift over hold under adverse scenario weights.'),
    record('stress-loss', 'Worst-case loss', option.worstLoss, '%', 'Maximum loss across the configured stress scenarios.'),
    record('liquidity', 'Post-allocation liquidity', option.liquidity, '%', 'Blend of portfolio and proposed investment liquidity, weighted by allocation.'),
  ];
}

export function briefGaps(brief, result) {
  const gaps = [];
  if (!result) gaps.push('The investment model needs valid inputs.');
  if (!brief.question.trim()) gaps.push('Define the decision question.');
  if (!brief.answer.trim()) gaps.push('Record the proposed answer.');
  if (!brief.sponsor.trim() || !brief.deadline) gaps.push('Name the decision owner and due date.');
  if (!brief.hypotheses.length) gaps.push('Add a hypothesis to test.');
  for (const [index, issue] of brief.hypotheses.entries()) {
    const name = issue.claim.trim() || `Hypothesis ${index + 1}`;
    if (!issue.claim.trim() || !issue.test.trim() || !issue.owner.trim() || !issue.due) gaps.push(`${name} needs a hypothesis, test, owner and due date.`);
    const evidence = brief.evidence.filter((entry) => entry.issue === issue.id);
    if (!evidence.some(isSourced)) gaps.push(`${name} needs traceable evidence.`);
  }
  return gaps;
}

function isSourced(entry) {
  return entry.type === 'source' && Boolean(entry.label.trim() && entry.value.trim() && entry.period.trim()
    && entry.reference.trim() && entry.locator.trim());
}

const inline = (value) => String(value ?? '').replace(/[\r\n]+/g, ' ')
  .replace(/[\\|<>&\[\]*_!~`]/g, (character) => {
    const html = { '<': '&lt;', '>': '&gt;', '&': '&amp;' };
    return html[character] ?? '\\' + character;
  }).trim() || 'Open';

export function decisionBriefMarkdown(brief, result, proposalName) {
  const metrics = briefMetrics(result);
  const gaps = briefGaps(brief, result);
  return [
    `# ${inline(proposalName)} · Decision brief`,
    '',
    `**Proposed answer**  ${inline(brief.answer)}`,
    `**Decision question**  ${inline(brief.question)}`,
    `**Decision owner and due date**  ${inline(brief.sponsor)} · ${inline(brief.deadline)}`,
    `**Model output**  ${result ? `${ALLOCATION_LABELS[result.recommendation]} · ${GCC_MARKETS[result.inputs.country]} · ${result.inputs.asOf}` : 'Unavailable'}`,
    '',
    '## Supporting figures',
    '',
    '| Figure | Value | Basis | Method |',
    '| --- | --- | --- | --- |',
    ...metrics.map((metric) => `| ${metric.label} | ${metric.value.toFixed(2)} ${metric.unit} | ${inline(metric.basis)} · ${metric.date} | ${metric.method} |`),
    '',
    '## Tests and owners',
    '',
    ...brief.hypotheses.map((issue) => `- **${inline(issue.claim)}** · ${WORK_STATUS[issue.status]} · priority ${issue.impact * issue.influence}/9. ${inline(issue.test)}. Owner ${inline(issue.owner)} · due ${inline(issue.due)}.`),
    '',
    '## Evidence register',
    '',
    '| Hypothesis | Figure or fact | Value | Unit | Period | Type | Reference | Location |',
    '| --- | --- | --- | --- | --- | --- | --- | --- |',
    ...brief.evidence.map((entry) => `| ${inline(brief.hypotheses.find((issue) => issue.id === entry.issue)?.claim)} | ${inline(entry.label)} | ${inline(entry.value)} | ${inline(entry.unit)} | ${inline(entry.period)} | ${EVIDENCE_TYPES[entry.type]} | ${inline(entry.reference)} | ${inline(entry.locator)} |`),
    '',
    '## Open items',
    '',
    ...(gaps.length ? gaps.map((gap) => `- ${inline(gap)}`) : ['- All brief fields and minimum evidence checks are complete.']),
    '',
  ].join('\n');
}

const csvCell = (value) => {
  const content = String(value ?? '');
  const safe = typeof value !== 'number' && /^[\s\uFEFF]*[=+\-@\t\r\n]/.test(content) ? "'" + content : content;
  return '"' + safe.replaceAll('"', '""') + '"';
};

export function decisionEvidenceCsv(brief, result) {
  const headers = ['Figure or fact', 'Value', 'Unit', 'Period', 'Type', 'Reference', 'Location or calculation', 'Hypothesis'];
  const metrics = briefMetrics(result).map((metric) =>
    [metric.label, metric.value, metric.unit, metric.date, metric.type, metric.basis, metric.method, 'Model output']);
  const evidence = brief.evidence.map((entry) =>
    [entry.label, entry.value, entry.unit, entry.period, EVIDENCE_TYPES[entry.type], entry.reference, entry.locator,
      brief.hypotheses.find((issue) => issue.id === entry.issue)?.claim]);
  return [headers, ...metrics, ...evidence].map((row) => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
}
