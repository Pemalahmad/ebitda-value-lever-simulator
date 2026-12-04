// Alert rules: conditions the viewer sets ("flag any deal over 5% of a sector's value", "flag DEWA moving 2σ in a day"),
// checked against the same live data the page shows. Each rule always reports its current reading, so a quiet rule shows
// how far it is from firing. Rules are kept only in the viewer's browser. Not investment advice.
import { dealExposure, detectDeals } from './deals.js';
import { GCC_FUNDS, fundMoves } from './funds.js';
import { marketMarks } from './marks.js';

const DAY = 864e5;
export const ALERT_TYPES = [
  ['deal-size', 'Deal size'],
  ['market-move', 'Market move'],
  ['fund-move', 'GCC fund move'],
  ['portfolio-mark', 'Portfolio mark'],
  ['headline', 'Headline words'],
];
export const MOVE_PERIODS = [['d1', '1 day', 1], ['w1', '1 week', 5], ['m1', '1 month', 21]];
export const MARK_PERIOD_IDS = ['d1', 'w1', 'm1', 'm3'];
export const FUND_ACTIONS = ['Buy', 'Sell', 'Raise', 'Partner', 'Launch'];
const DIRECTIONS = ['either', 'up', 'down'];
const IN = { d1: 'in a day', w1: 'in a week', m1: 'in a month', m3: 'in three months' };
const SHORT = { d1: '1D', w1: '1W', m1: '1M', m3: '3M' };
const VERB = { Buy: 'buys', Sell: 'sells', Raise: 'raises money', Partner: 'partners', Launch: 'launches something new' };
export const WINDOW_DAYS = { deals: 14, funds: 14, headlines: 3 };

export const DEFAULT_RULES = [
  { id: 'r-deal', type: 'deal-size', minPct: 5, on: true },
  { id: 'r-dewa', type: 'market-move', market: 'dewa', period: 'd1', mode: 'sigma', threshold: 2, direction: 'either', on: true },
  { id: 'r-emaar', type: 'market-move', market: 'emaar', period: 'w1', mode: 'pct', threshold: 5, direction: 'either', on: true },
  { id: 'r-fund', type: 'fund-move', fund: 'any', action: 'Sell', on: true },
  { id: 'r-mark', type: 'portfolio-mark', period: 'm1', minPct: 5, on: true },
];

const num = (x) => typeof x === 'number' && Number.isFinite(x) && x >= 0;
const wordList = (s) => String(s ?? '').split(',').map((w) => w.trim()).filter(Boolean);

/** True when a stored rule has every field its type needs, so a damaged or old entry is dropped rather than misread. */
export function validRule(r) {
  if (!r || typeof r !== 'object' || typeof r.id !== 'string') return false;
  switch (r.type) {
    case 'deal-size': return num(r.minPct);
    case 'market-move': return typeof r.market === 'string' && MOVE_PERIODS.some(([p]) => p === r.period) && ['pct', 'sigma'].includes(r.mode)
      && num(r.threshold) && DIRECTIONS.includes(r.direction ?? 'either');
    case 'fund-move': return (r.fund === 'any' || GCC_FUNDS.some((f) => f.id === r.fund)) && (r.action === 'any' || FUND_ACTIONS.includes(r.action));
    case 'portfolio-mark': return MARK_PERIOD_IDS.includes(r.period) && num(r.minPct);
    case 'headline': return wordList(r.words).length > 0;
    default: return false;
  }
}

/** The rule as one plain sentence. labels: { marketId: label }. */
export function describeRule(r, labels = {}) {
  switch (r.type) {
    case 'deal-size': return `A deal of ${r.minPct}% or more of a portfolio sector’s value`;
    case 'market-move': {
      const size = r.mode === 'sigma' ? `${r.threshold}σ` : `${r.threshold}%`;
      const dir = { either: 'either way', up: 'up', down: 'down' }[r.direction ?? 'either'];
      return `${labels[r.market] ?? r.market} moves ${size} or more ${IN[r.period]}, ${dir}`;
    }
    case 'fund-move': {
      const fund = r.fund === 'any' ? null : GCC_FUNDS.find((f) => f.id === r.fund)?.name;
      if (r.action === 'any') return fund ? `Any ${fund} move` : 'Any GCC fund move';
      return `${fund ?? 'Any GCC fund'} ${VERB[r.action]}`;
    }
    case 'portfolio-mark': return `The marked portfolio moves ${r.minPct}% or more ${IN[r.period]}`;
    case 'headline': return `A headline names ${wordList(r.words).join(' or ')}`;
    default: return 'Unknown rule';
  }
}

/**
 * The move over the last n trading days and how unusual it is: daily volatility is the standard deviation of the 60
 * daily log returns before the move, scaled by √n; z = log move ÷ that. Null with under 20 returns of history.
 */
export function moveSigma(series, n) {
  const v = series.map(([, x]) => x);
  const end = v.length - 1;
  if (end - n < 1) return null;
  const before = v.slice(Math.max(0, end - n - 60), end - n + 1);
  const rets = before.slice(1).map((x, i) => Math.log(x / before[i])).filter(Number.isFinite);
  if (rets.length < 20) return null;
  const mean = rets.reduce((s, x) => s + x, 0) / rets.length;
  const daily = Math.sqrt(rets.reduce((s, x) => s + (x - mean) ** 2, 0) / (rets.length - 1));
  const move = v[end] / v[end - n] - 1;
  const sigma = daily * Math.sqrt(n);
  return { move, sigma, z: sigma > 0 ? Math.log(1 + move) / sigma : null };
}

const pct = (x, d = 1) => `${x >= 0 ? '+' : '−'}${Math.abs(x * 100).toFixed(d)}%`;
const aedBn = (v) => `AED ${v >= 10 ? Math.round(v) : v.toFixed(v >= 1 ? 1 : 2)}bn`;
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Checks every rule against the data. Returns one result per rule: { rule, text, reading, hits }, with hits
 * [{ key, kind: 'deal'|'fund'|'market'|'portfolio'|'headline', title, detail?, link?, id? }]. Rules that are off never fire.
 * Firing rules come first, then quiet ones, then those switched off. rows: portfolio sectors { id, name, baseEv } in AED m.
 */
export function evaluateAlerts(rules, { pulse, rows = [] }) {
  const now = Date.parse(pulse.generatedAt);
  const labels = Object.fromEntries(pulse.markets.map((m) => [m.id, m.label ?? m.id]));
  const byId = Object.fromEntries(pulse.markets.map((m) => [m.id, m]));
  const sectorsBn = rows.map((r) => ({ ...r, baseEv: r.baseEv / 1000 }));
  const lazy = (f) => { let v; return () => (v ??= f()); };
  const deals = lazy(() => detectDeals(pulse.news, { now, windowDays: WINDOW_DAYS.deals }));
  const funds = lazy(() => fundMoves(pulse.news, { now, windowDays: WINDOW_DAYS.funds }));
  const marks = {};
  const markOf = (period) => (marks[period] ??= marketMarks(rows, pulse.markets, { period }));

  const check = (r) => {
    switch (r.type) {
      case 'deal-size': {
        const hits = [];
        for (const d of deals()) {
          const top = dealExposure(d, sectorsBn).filter((e) => e.sizeVsSector != null).sort((a, b) => b.sizeVsSector - a.sizeVsSector)[0];
          if (top && top.sizeVsSector * 100 >= r.minPct) hits.push({ key: d.link, kind: 'deal', link: d.link, title: d.title,
            detail: `${aedBn(d.amountAedBn)} = ${Math.round(top.sizeVsSector * 100)}% of ${top.name} (${aedBn(top.ev)})` });
        }
        const sized = deals().filter((d) => d.amountAedBn != null && d.sectors.length).length;
        return { reading: `${sized} deal${sized === 1 ? '' : 's'} in ${WINDOW_DAYS.deals} days with a stated size and a portfolio sector`, hits };
      }
      case 'market-move': {
        const m = byId[r.market];
        const label = labels[r.market] ?? r.market;
        const n = MOVE_PERIODS.find(([p]) => p === r.period)[2];
        if (!m?.series?.length) return { reading: `${label}: no data in this snapshot`, hits: [] };
        if (m.interval === '1mo') return { reading: `${label}: the source publishes no daily history, so this rule cannot be checked`, hits: [] };
        const s = moveSigma(m.series, n);
        if (!s) return { reading: `${label}: not enough daily history yet`, hits: [] };
        const size = r.mode === 'sigma' ? (s.z == null ? null : Math.abs(s.z)) : Math.abs(s.move * 100);
        const dirOk = r.direction === 'up' ? s.move > 0 : r.direction === 'down' ? s.move < 0 : true;
        const reading = `${label} ${SHORT[r.period]} ${pct(s.move)}${s.z == null ? '' : `, ${Math.abs(s.z).toFixed(1)}σ`}`;
        return { reading, hits: size != null && dirOk && size >= r.threshold ? [{ key: `m-${r.market}`, kind: 'market', id: r.market, title: reading }] : [] };
      }
      case 'fund-move': {
        const list = funds().filter((f) => (r.fund === 'any' || f.fund.id === r.fund) && (r.action === 'any' || f.action === r.action));
        return { reading: `${funds().length} GCC fund move${funds().length === 1 ? '' : 's'} in ${WINDOW_DAYS.funds} days`,
          hits: list.map((f) => ({ key: f.link, kind: 'fund', link: f.link, title: f.title,
            detail: `${f.fund.name} · ${f.action}${f.status === 'Reported' ? ' · reported, not confirmed' : ''}${f.amountAedBn != null ? ` · ${aedBn(f.amountAedBn)}` : ''}` })) };
      }
      case 'portfolio-mark': {
        const mk = markOf(r.period);
        const reading = `Marked portfolio ${SHORT[r.period]} ${pct(mk.change)}`;
        return { reading, hits: Math.abs(mk.change * 100) >= r.minPct ? [{ key: `p-${r.period}`, kind: 'portfolio', title: reading }] : [] };
      }
      case 'headline': {
        // Lookarounds, not \\b: a word boundary never matches beside a symbol, so "e&" or "AI+" could not be found.
        const re = new RegExp(`(?<![a-z0-9])(${wordList(r.words).map(escape).join('|')})(?![a-z0-9])`, 'i');
        const recent = pulse.news.filter((x) => { const age = now - Date.parse(x.published); return age >= 0 && age <= WINDOW_DAYS.headlines * DAY; });
        const hits = recent.filter((x) => re.test(x.title)).map((x) => ({ key: x.link, kind: 'headline', link: x.link, title: x.title, detail: x.source }));
        return { reading: `${recent.length} headlines in the last ${WINDOW_DAYS.headlines} days checked`, hits };
      }
      default: return { reading: '', hits: [] };
    }
  };

  const out = rules.filter(validRule).map((rule) => {
    const res = check(rule);
    return { rule, text: describeRule(rule, labels), reading: res.reading, hits: rule.on === false ? [] : res.hits };
  });
  const rank = (x) => (x.rule.on === false ? 2 : x.hits.length ? 0 : 1);
  return out.map((x, i) => [x, i]).sort((a, b) => rank(a[0]) - rank(b[0]) || a[1] - b[1]).map(([x]) => x);
}

/** What the rest of the page marks: deal links, fund-move links, market ids, and whether a portfolio rule fired. */
export function alertTargets(results) {
  const t = { deals: new Set(), funds: new Set(), markets: new Set(), headlines: new Set(), portfolio: false };
  for (const r of results) for (const h of r.hits) {
    if (h.kind === 'deal') t.deals.add(h.key);
    else if (h.kind === 'fund') t.funds.add(h.key);
    else if (h.kind === 'market') t.markets.add(h.id);
    else if (h.kind === 'headline') t.headlines.add(h.key);
    else if (h.kind === 'portfolio') t.portfolio = true;
  }
  return t;
}
