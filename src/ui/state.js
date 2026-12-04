// URL (shareable scenarios) and local progress persistence.
import { normalisePlan, examplePlan } from '../engine/index.js';
import { buildHash, parseHash } from './urlState.js';
import { parseWorkspaceLink } from './sharedCaseClient.js';

export function readHash() {
  const params = new URLSearchParams(window.location.hash.replace(/^#/, ''));
  return { ...parseHash(window.location.hash), invitation: parseWorkspaceLink(params) };
}

export function writeHash(sectorId, levers, base, tab) {
  const next = buildHash(sectorId, levers, base, tab);
  if (next === window.location.hash) return;
  if (!next && !window.location.hash) return;
  window.history.replaceState(null, '', next || `${window.location.pathname}${window.location.search}`);
}

const KEY = 'evls.progress.v1';
export function loadProgress() {
  try {
    const p = JSON.parse(window.localStorage.getItem(KEY) || '{}');
    return { achievements: p.achievements || [], missions: p.missions || {} };
  } catch {
    return { achievements: [], missions: {} };
  }
}
export function saveProgress(p) {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    /* private mode: progress lives for this session only */
  }
}

// 100-day tracker plans, one per business. First visit seeds the labelled example plan.
const TRACKER_KEY = 'evls.tracker.v1';
export function loadTrackers() {
  try {
    const raw = JSON.parse(window.localStorage.getItem(TRACKER_KEY) || 'null');
    if (raw && typeof raw === 'object' && raw.plans && typeof raw.plans === 'object') {
      const out = {};
      for (const p of Object.values(raw.plans)) { const n = normalisePlan(p); if (n) out[n.sectorId] = n; }
      return out;
    }
  } catch {
    /* unreadable or blocked storage: fall back to the example */
  }
  return { urbanServices: examplePlan() };
}
export function saveTrackers(plans) {
  try {
    window.localStorage.setItem(TRACKER_KEY, JSON.stringify({ version: 1, plans }));
  } catch {
    /* private mode: the plan lives for this session only */
  }
}
