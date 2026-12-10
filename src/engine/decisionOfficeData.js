import { ALLOCATION_LABELS, GCC_MARKETS } from './investment.js';
import { briefGaps, briefMetrics, EVIDENCE_TYPES, WORK_STATUS } from './decisionBrief.js';

const comparative = [
  { key: 'robustDelta', label: 'Robust return uplift vs hold', unit: 'pp',
    method: 'Portfolio return uplift over hold under adverse scenario weights.' },
  { key: 'worstLoss', label: 'Worst-case loss', unit: '%',
    method: 'Maximum loss across the configured stress scenarios.' },
];

function modelInputs(value, source, period, path = []) {
  if (value !== null && typeof value === 'object') {
    return Object.entries(value).flatMap(([key, child]) => modelInputs(child, source, period, [...path, key]));
  }
  return [[path.join('.'), value, source, period]];
}

export function officeEvidenceRecord(entry, hypothesis) {
  if (entry.type === 'missing' || !entry.label.trim() || !entry.value.trim() || !entry.period.trim()
    || !entry.reference.trim() || !entry.locator.trim()) return null;
  const raw = entry.value.trim();
  const asNumber = /^-?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(raw) ? Number(raw) : NaN;
  const value = /^[\d.-]{1,15}$/.test(raw) && Number.isFinite(asNumber) ? asNumber : entry.value;
  return { label: entry.label, value, unit: entry.unit, period: entry.period, source: entry.reference,
    locator: entry.locator, type: EVIDENCE_TYPES[entry.type], usedOn: 'Evidence register', hypothesis };
}

export function decisionOfficeData(brief, result, proposalName) {
  const figures = [];
  const addFigure = (row) => {
    const figure = { id: `F${String(figures.length + 1).padStart(3, '0')}`, ...row };
    figures.push(figure);
    return figure;
  };
  const summary = briefMetrics(result).map(({ label, value, unit, method, basis, date, type }) => addFigure({
    label, value, unit, period: date, source: basis, locator: method, type, usedOn: 'Decision summary',
  }));
  const charts = result ? comparative.map(({ key, label, unit, method }) => ({
    label, unit, points: result.options.map((option) => {
      const name = ALLOCATION_LABELS[option.id];
      return { name, figure: addFigure({
        label: `${label} · ${name}`, value: option[key], unit, period: result.inputs.asOf,
        source: result.inputs.basis, locator: method, type: 'Model calculation', usedOn: 'Allocation comparison',
      }) };
    }),
  })) : [];

  const evidenceGaps = [];
  for (const entry of brief.evidence) {
    const hypothesis = brief.hypotheses.find(({ id }) => id === entry.issue)?.claim ?? '';
    const sourceRecord = officeEvidenceRecord(entry, hypothesis);
    if (sourceRecord) addFigure(sourceRecord);
    else evidenceGaps.push([entry.label || 'Unnamed evidence', hypothesis, 'Supply the value, period, source and source location.']);
  }

  return {
    proposalName: proposalName || 'Investment proposal',
    question: brief.question,
    answer: brief.answer,
    sponsor: brief.sponsor,
    deadline: brief.deadline,
    recommendation: result ? ALLOCATION_LABELS[result.recommendation] : '',
    market: result ? GCC_MARKETS[result.inputs.country] : '',
    modelBasis: result?.inputs.basis,
    modelDate: result?.inputs.asOf,
    summary,
    charts,
    figures,
    evidenceGaps,
    gaps: briefGaps(brief, result),
    actions: [...brief.hypotheses].sort((a, b) => b.impact * b.influence - a.impact * a.influence).map((issue) => ({
      hypothesis: issue.claim, test: issue.test, owner: issue.owner, due: issue.due, status: WORK_STATUS[issue.status],
    })),
    inputs: result ? modelInputs(result.inputs, result.inputs.basis, result.inputs.asOf) : [],
  };
}
