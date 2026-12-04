// The shareable part of the app state, as a URL hash: business, tab and the levers that differ from baseline.
// Pure functions (no window), so they can be tested; state.js applies them to the address bar.
import { SECTORS, getSector, sanitize } from '../engine/index.js';

const RESERVED = new Set(['s', 'tab', 'workspace', 'access']);

/** { sector, tab, levers } from a hash. Lever values are kept only for real levers and clamped to their range. */
export function parseHash(hash) {
  const params = new URLSearchParams(String(hash ?? '').replace(/^#/, ''));
  const s = params.get('s');
  const sector = SECTORS.some((x) => x.id === s) ? s : SECTORS[0].id;
  const model = getSector(sector);
  const raw = {};
  for (const [k, v] of params.entries()) {
    if (RESERVED.has(k) || v.trim() === '' || !Number.isFinite(Number(v)) || !model.levers.some((l) => l.id === k)) continue;
    raw[k] = Number(v);
  }
  const clean = sanitize(model, raw);
  const levers = Object.fromEntries(Object.keys(raw).map((k) => [k, clean[k]]));
  return { sector, tab: params.get('tab') || 'overview', levers };
}

/**
 * The hash for a state, or '' when there is nothing to remember. The overview is the landing page, so it adds no
 * `tab`; it still keeps the business and any moved levers, so a reload or a shared link never loses a scenario.
 */
export function buildHash(sectorId, levers, base, tab) {
  const params = new URLSearchParams();
  params.set('s', sectorId);
  if (tab && tab !== 'overview') params.set('tab', tab);
  let moved = 0;
  for (const [k, v] of Object.entries(levers)) if (k in base && base[k] !== v) { params.set(k, String(+v.toFixed(4))); moved += 1; }
  if (tab === 'overview' && !moved && sectorId === SECTORS[0].id) return '';
  return `#${params.toString()}`;
}
