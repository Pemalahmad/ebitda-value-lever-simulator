import { EVIDENCE_TYPES, WORK_STATUS } from '../engine/decisionBrief.js';

export const emptyDecisionBrief = { question: '', answer: '', sponsor: '', deadline: '', hypotheses: [], evidence: [] };

const hasText = (entry, keys) => entry && keys.every((key) => typeof entry[key] === 'string');

export function readDecisionBrief(value) {
  if (!hasText(value, ['question', 'answer', 'sponsor', 'deadline'])
    || !Array.isArray(value.hypotheses) || !Array.isArray(value.evidence)
    || !value.hypotheses.every((row) => hasText(row, ['id', 'claim', 'test', 'owner', 'due'])
      && Object.hasOwn(WORK_STATUS, row.status) && [1, 2, 3].includes(row.impact) && [1, 2, 3].includes(row.influence))
    || !value.evidence.every((row) => hasText(row, ['id', 'issue', 'label', 'value', 'unit', 'period', 'reference', 'locator'])
      && Object.hasOwn(EVIDENCE_TYPES, row.type))) throw new Error('The saved Decision Brief could not be read.');
  return value;
}

export const briefStorageKey = (input) => `ebitda:decision-brief:v1:${JSON.stringify([input.country, input.name, input.asOf])}`;

export function restoreDecisionBrief(key) {
  try {
    const saved = JSON.parse(localStorage.getItem(key));
    return saved ? readDecisionBrief(saved) : emptyDecisionBrief;
  } catch { return emptyDecisionBrief; }
}

export const hasDecisionBrief = (brief) => [brief.answer, brief.question, brief.sponsor, brief.deadline].some((s) => s.trim())
  || brief.hypotheses.length > 0 || brief.evidence.length > 0;

export const BRIEF_DRAFT_EVENT = 'decision-brief-draft';

export function writeDecisionBriefDraft(key, brief) {
  localStorage.setItem(key, JSON.stringify(brief));
  window.dispatchEvent(new CustomEvent(BRIEF_DRAFT_EVENT, { detail: { key, brief } }));
}
