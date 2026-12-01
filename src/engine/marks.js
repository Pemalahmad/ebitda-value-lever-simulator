// Market marks: moves each modelled portfolio sector with listed companies in the same business, so the
// portfolio value follows the market between model updates. The rule is deliberately simple and shown in full:
// a sector moves one-for-one with the average move of its proxies over the chosen period. Delayed quotes;
// a proxy is not a valuation, and nothing here forecasts prices.
import { stats } from './pulse.js';

export const MARK_PROXIES = {
  realEstate: { ids: ['emaar-dev'], why: 'Emaar Development is the listed pure-play Dubai property developer.' },
  hospitality: { ids: ['emaar'], why: 'Emaar Properties owns and runs Address, Vida and other Dubai hotels.' },
  leisure: { ids: ['emaar'], why: 'Emaar Properties runs Dubai Mall attractions and entertainment venues.' },
  retail: { ids: ['emaar'], why: 'Emaar Properties absorbed Emaar Malls, the Dubai Mall owner.' },
  community: { ids: ['msci-uae'], why: 'No listed community manager in Dubai, so it follows the broad UAE market.' },
  urbanServices: { ids: ['dewa', 'salik'], why: 'DEWA (utilities, district cooling) and Salik (tolls) are the listed urban-service operators.' },
};

export const MARK_PERIODS = [['d1', '1 day'], ['w1', '1 week'], ['m1', '1 month'], ['m3', '3 months']];

/** rows: [{ id, name, baseEv }]; markets: pulse markets. Returns each sector marked to its proxies and the totals. */
export function marketMarks(rows, markets, { period = 'm1' } = {}) {
  const byId = Object.fromEntries(markets.map((m) => [m.id, m]));
  const out = rows.map((row) => {
    const spec = MARK_PROXIES[row.id] ?? { ids: [], why: '' };
    const proxies = spec.ids.filter((id) => byId[id]?.series?.length).map((id) => {
      const s = stats(byId[id].series, byId[id]);
      return { id, label: byId[id].label ?? id, last: s.last, asOf: s.asOf, change: s[period] ?? null };
    });
    const priced = proxies.filter((p) => p.change != null && Number.isFinite(p.change));
    const change = priced.length ? priced.reduce((sum, p) => sum + p.change, 0) / priced.length : null;
    const markedEv = change == null ? row.baseEv : row.baseEv * (1 + change);
    return { id: row.id, name: row.name, baseEv: row.baseEv, why: spec.why, proxies, change, markedEv, delta: markedEv - row.baseEv };
  });
  const baseEv = out.reduce((sum, r) => sum + r.baseEv, 0);
  const delta = out.reduce((sum, r) => sum + r.delta, 0);
  const asOf = out.flatMap((r) => r.proxies.map((p) => p.asOf)).filter(Boolean).sort().at(-1) ?? null;
  return { period, rows: out, baseEv, delta, markedEv: baseEv + delta, change: baseEv ? delta / baseEv : 0, unpriced: out.filter((r) => r.change == null).length, asOf };
}

// ---------- since the last visit ----------
/** What the page remembers between visits (kept only in the viewer's browser). */
export function visitSnapshot({ pulse, deals, at = Date.now() }) {
  return {
    at, generatedAt: pulse.generatedAt,
    prices: Object.fromEntries(pulse.markets.filter((m) => m.series?.length).map((m) => [m.id, m.series.at(-1)[1]])),
    deals: deals.map((d) => d.link),
  };
}

const validSnapshot = (s) => s && typeof s === 'object' && s.prices && typeof s.prices === 'object' && Array.isArray(s.deals);

/**
 * Compares the stored snapshot with the current data: new deals, price moves (largest first), and the portfolio
 * change, which applies each sector's average peer move between the two visits to its modelled value (rows).
 */
export function sinceLastVisit(prev, { pulse, deals, rows = [] }) {
  if (!validSnapshot(prev)) return { first: true, fresh: true, newDeals: [], moves: [], portfolio: null };
  const seen = new Set(prev.deals);
  const labels = Object.fromEntries(pulse.markets.map((m) => [m.id, m]));
  const moves = pulse.markets.map((m) => {
    const was = prev.prices[m.id], now = m.series?.at(-1)?.[1];
    if (!(was > 0) || now == null || now === was) return null;
    return { id: m.id, label: m.label, invert: !!m.invert, was, now, change: now / was - 1 };
  }).filter(Boolean).sort((a, b) => Math.abs(b.change) - Math.abs(a.change));
  const moveOf = Object.fromEntries(moves.map((m) => [m.id, m.change]));
  const priced = (id) => prev.prices[id] > 0 && pulse.markets.some((m) => m.id === id && m.series?.length);
  const sectors = rows.map((row) => {
    const ids = (MARK_PROXIES[row.id]?.ids ?? []).filter(priced);
    const change = ids.length ? ids.reduce((sum, id) => sum + (moveOf[id] ?? 0), 0) / ids.length : null;
    return { id: row.id, name: row.name, change, delta: change == null ? 0 : row.baseEv * change };
  });
  const base = rows.reduce((sum, r) => sum + r.baseEv, 0);
  const delta = sectors.reduce((sum, r) => sum + r.delta, 0);
  const portfolio = base && sectors.some((r) => r.change != null) ? { delta, change: delta / base, sectors } : null;
  return {
    first: false, at: prev.at, fresh: prev.generatedAt !== pulse.generatedAt,
    newDeals: deals.filter((d) => !seen.has(d.link)), moves: moves.filter((m) => labels[m.id]), portfolio,
  };
}
