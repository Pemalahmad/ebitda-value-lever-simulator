import { decisionOfficeData, officeEvidenceRecord } from './decisionOfficeData.js';
import { EVIDENCE_TYPES } from './decisionBrief.js';

const status = (before, after, fields) => !before ? 'Added' : !after ? 'Removed'
  : fields.length ? 'Changed' : 'Unchanged';
const text = (value) => String(value ?? '').trim();
const fields = (before, after, keys) => before && after
  ? keys.filter((key) => before[key] !== after[key]) : keys;

function compareText(label, before, after) {
  return { label, before: text(before), after: text(after), status: text(before) === text(after) ? 'Unchanged' : 'Changed' };
}

function evidenceRows(brief) {
  const hypotheses = new Map(brief.hypotheses.map((issue) => [issue.id, issue.claim]));
  return brief.evidence.map((entry) => {
    const record = officeEvidenceRecord(entry, hypotheses.get(entry.issue) ?? '');
    return {
      id: entry.id,
      label: text(entry.label),
      value: record?.value ?? null,
      unit: text(entry.unit),
      period: text(entry.period),
      source: text(entry.reference),
      location: text(entry.locator),
      type: EVIDENCE_TYPES[entry.type],
      hypothesis: text(hypotheses.get(entry.issue)),
      complete: Boolean(record),
    };
  });
}

export const EVIDENCE_FIELDS = {
  label: 'Figure name', value: 'Value', unit: 'Unit', period: 'Period', source: 'Source',
  location: 'Location', type: 'Evidence type', hypothesis: 'Hypothesis', complete: 'Source completeness',
};

export function compareDecisionBriefVersions(beforeBrief, afterBrief, result, name) {
  const beforeModel = decisionOfficeData(beforeBrief, result, name);
  const afterModel = decisionOfficeData(afterBrief, result, name);
  const recommendation = [
    compareText('Proposed answer', beforeBrief.answer, afterBrief.answer),
    compareText('Case model preference', beforeModel.recommendation, afterModel.recommendation),
  ];

  // Figure IDs in the Office files are sequential. Use each model metric's name and location here.
  const modelRows = (data) => data.figures.filter((figure) => figure.type === 'Model calculation');
  const byMetric = (data) => new Map(modelRows(data).map((row) => [`${row.usedOn} / ${row.label}`, row]));
  const a = byMetric(beforeModel);
  const b = byMetric(afterModel);
  const model = [...new Set([...a.keys(), ...b.keys()])].map((key) => {
    const before = a.get(key);
    const after = b.get(key);
    const changed = fields(before, after, ['value', 'unit', 'source', 'period', 'locator']);
    return { key, label: (after ?? before).label, before, after, status: status(before, after, changed) };
  });

  const beforeEvidence = new Map(evidenceRows(beforeBrief).map((row) => [row.id, row]));
  const afterEvidence = new Map(evidenceRows(afterBrief).map((row) => [row.id, row]));
  const evidence = [...new Set([...beforeEvidence.keys(), ...afterEvidence.keys()])].map((id) => {
    const before = beforeEvidence.get(id);
    const after = afterEvidence.get(id);
    const changed = fields(before, after, Object.keys(EVIDENCE_FIELDS));
    const delta = before && after && typeof before.value === 'number' && typeof after.value === 'number'
      && before.unit === after.unit && before.period === after.period && before.value !== after.value
      ? after.value - before.value : null;
    return { id, before, after, changed, delta, status: status(before, after, changed) };
  });
  return { recommendation, model, evidence };
}
