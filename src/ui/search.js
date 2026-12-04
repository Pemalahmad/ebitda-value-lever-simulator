// Type-to-find matching for the command palette and the listing picker.
import { TABS, LAB_VIEWS, QUANT_WORKSPACES, EXPLORERS, RESEARCH_TOPICS } from './routes.js';
import { GCC_EQUITY_VENUES, countrySearchText } from '../engine/gccMarket.js';

const fold = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

// Every query word must start a word in `text` (2 points) or appear inside one (1 point).
// Returns null when a word is missing, 0 for an empty query.
export function matchScore(text, query) {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (!words.length) return 0;
  const haystack = fold(text);
  const starts = haystack.split(/[^a-z0-9؀-ۿ]+/).filter(Boolean);
  let score = 0;
  for (const w of words) {
    if (starts.some((s) => s === w)) score += 3;
    else if (starts.some((s) => s.startsWith(w))) score += 2;
    else if (haystack.includes(w)) score += 1;
    else return null;
  }
  return score;
}

export function rankItems(items, query, { text, limit = Infinity }) {
  return items
    .map((item, order) => ({ item, order, score: matchScore(text(item), query) }))
    .filter((x) => x.score != null)
    .sort((a, b) => b.score - a.score || a.order - b.order)
    .slice(0, limit)
    .map((x) => x.item);
}

const quant = { tab: 'portfolio', lab: 'quant' };

// Commands: { id, group, label, hint, text (searched), target (navigation request) }.
export function buildCommands({ catalog } = {}) {
  const out = [];
  for (const t of TABS) out.push({ id: `tab:${t.id}`, group: 'Go to', label: t.label, hint: 'Tab', target: { tab: t.id } });
  for (const [id, label] of LAB_VIEWS) out.push({ id: `lab:${id}`, group: 'Portfolio Lab', label, hint: 'Portfolio Lab', target: { tab: 'portfolio', lab: id } });
  for (const [id, label] of QUANT_WORKSPACES) out.push({ id: `quant:${id}`, group: 'Quant Lab', label, hint: 'Quant Lab', target: { ...quant, workspace: id } });
  for (const [id, label] of EXPLORERS) out.push({ id: `explorer:${id}`, group: 'Explorers', label, hint: 'Quant Lab explorer', target: { ...quant, workspace: 'explore', tool: id } });
  for (const [section, topics] of RESEARCH_TOPICS) {
    for (const [id, label] of topics) out.push({ id: `topic:${id}`, group: 'Strategy research', label, hint: section, target: { ...quant, workspace: 'research', topic: id } });
  }
  for (const x of catalog?.instruments ?? []) {
    const venue = GCC_EQUITY_VENUES[x.venue]?.name ?? x.venue;
    // Close-only listings (Oman) have no candles for Charts, so they open in Market Replay.
    const charts = x.ohlc !== false;
    out.push({ id: `listing:${x.id}`, group: 'GCC listings', label: `${x.symbol} · ${x.name}`, hint: `${venue} · ${charts ? 'chart' : 'backtest'}`,
      keywords: `${x.sector ?? ''} ${countrySearchText(x.country)}`,
      target: charts ? { ...quant, workspace: 'explore', tool: 'charts', listing: x.id } : { ...quant, workspace: 'replay', replayListing: x.id } });
  }
  return out.map((c) => ({ ...c, text: `${c.label} ${c.group} ${c.hint} ${c.keywords ?? ''}` }));
}
