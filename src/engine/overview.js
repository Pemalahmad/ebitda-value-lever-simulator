// Strategy overview: one read across every tab. It walks the planning flow in order, states where each
// stage stands from that stage's own engine, and connects the stages using data the engine already has
// (a market signal reaches a business through its listed peer; a deal through the sector it names).
// Nothing here is typed in by hand or forecast. Not investment advice.
import { SECTORS, getSector } from './sectors/index.js';
import { baseLevers, compare, movedLevers } from './model.js';
import { signals as pulseSignals, stats } from './pulse.js';
import { moveSigma } from './alerts.js';
import { MARK_PROXIES, marketMarks } from './marks.js';
import { detectDeals } from './deals.js';
import { portfolioSotp } from './portfolioCases.js';
import { trackPlan } from './tracker.js';
import { AS_OF as ENTRY_AS_OF } from './entry.js';
import { money, pct } from './format.js';

const DAY = 864e5;
const plural = (n, word, many = `${word}s`) => `${n} ${n === 1 ? word : many}`;

/** The planning flow, in order: [id, title, the question the stage answers, where it lives]. */
export const STRATEGY_STAGES = [
  { id: 'market', title: 'Read the market', question: 'What moved, and does it matter for a Dubai portfolio?', target: { tab: 'pulse' } },
  { id: 'evidence', title: 'Check the evidence', question: 'How is Dubai real estate actually performing?', target: { tab: 'market' } },
  { id: 'entry', title: 'Plan the entry', question: 'What does it take to operate in the UAE?', target: { tab: 'entry' } },
  { id: 'value', title: 'Build the value plan', question: 'What is a business worth if we pull these levers?', target: { tab: 'value' } },
  { id: 'execution', title: 'Run the first 100 days', question: 'Is the plan being delivered?', target: { tab: 'value', anchor: 'vp-tracker' } },
  { id: 'portfolio', title: 'Test it in the portfolio', question: 'What does it do to group value, and does it survive stress?', target: { tab: 'portfolio' } },
  { id: 'timing', title: 'Time it with charts', question: 'What are the listed peers and their indicators saying?', target: { tab: 'quant' } },
];

const NEEDS_WORK = { attention: 0, watch: 1, todo: 2 };
const TONE_ORDER = { alert: 0, watch: 1, positive: 2, info: 3 };

/**
 * { stages, links, actions } for the current state of the workspace.
 * peers: optional chart reads for listed peers, [{ symbol, label, score }], from the Quant Lab signal engine.
 * checks: { fails, warns, total } from the workbook checker. All money is AED m.
 */
export function strategyOverview({ pulse, official, bySector = {}, plays = {}, trackers = {}, sectorId, checks, peers = [], now = Date.now() } = {}) {
  const sector = getSector(SECTORS.some((s) => s.id === sectorId) ? sectorId : SECTORS[0].id);
  const hasPulse = Boolean(pulse?.markets?.length);
  const sig = hasPulse ? pulseSignals(pulse, now) : [];
  const portfolio = portfolioSotp(bySector, plays);
  const marks = hasPulse ? marketMarks(portfolio.rows, pulse.markets, { period: 'm1' }) : null;
  const deals = hasPulse ? detectDeals(pulse.news ?? [], { now }) : [];
  const stage = Object.fromEntries(STRATEGY_STAGES.map((s, i) => [s.id, { ...s, step: i + 1 }]));
  const set = (id, patch) => Object.assign(stage[id], patch);

  // 1. Market.
  if (!hasPulse) set('market', { status: 'todo', metric: 'No snapshot', label: 'Load the market snapshot', headline: 'No market snapshot loaded', detail: 'Prices and headlines refresh every six hours.', action: 'Open Live Market once the snapshot loads.' });
  else {
    const count = (level) => sig.filter((s) => s.level === level).length;
    const [alerts, watch, tail] = [count('alert'), count('watch'), count('positive')];
    const ageDays = Math.floor((now - Date.parse(pulse.generatedAt)) / DAY);
    const lead = sig[0];
    set('market', {
      status: alerts ? 'attention' : watch ? 'watch' : 'ok',
      metric: `${plural(alerts, 'alert')} · ${plural(tail, 'tailwind')}`, label: lead ? lead.title.slice(0, 44) : 'No signal past its threshold',
      headline: `${plural(alerts, 'alert')}, ${watch} to watch, ${plural(tail, 'tailwind')}`,
      detail: ageDays >= 2 ? `The snapshot is ${ageDays} days old; read the signals as of then.` : lead ? `${lead.title}. ${lead.why}` : 'No signal is past its threshold.',
      action: lead ? `Read "${lead.title}" in the signal register and decide whether it changes a plan.` : 'Nothing to act on; set an alert rule for what would.',
    });
  }

  // 2. Official evidence.
  const annual = official?.annual ?? [];
  const [prev, last] = annual.slice(-2);
  if (!last || !prev) set('evidence', { status: 'todo', metric: 'No figures', label: 'Open Market Tracker', headline: 'No official annual figures loaded', detail: '', action: 'Open Market Tracker.' });
  else {
    const growth = last.valueAedBn / prev.valueAedBn - 1;
    const deals2 = last.transactions / prev.transactions - 1;
    set('evidence', {
      status: growth < 0 ? 'attention' : 'ok',
      metric: `AED ${last.valueAedBn}bn`, delta: growth, label: growth < 0 ? 'Recorded value fell' : 'Split growth into volume and price',
      headline: `AED ${last.valueAedBn}bn in ${last.year}, ${pct(growth, { sign: true })} on ${prev.year}`,
      detail: `${last.transactions.toLocaleString('en-US')} transactions (${pct(deals2, { sign: true })}); ${Math.abs(deals2) >= Math.abs(growth) ? 'growth came from activity more than price' : 'value grew faster than activity'}. Official figures as at ${official.asOf}.`,
      action: growth < 0 ? 'Recorded value fell: check the variance bridge before committing capital.' : 'Open the variance bridge to see how much of the growth is volume and how much is price.',
    });
  }

  // 3. Entry is a reference stage: its choices live in the Market Entry tab.
  set('entry', { status: 'reference', metric: `As at ${ENTRY_AS_OF}`, label: 'Size fees and capital', headline: 'Regulator, licence route, fees and capital before launch', detail: `Rules as at ${ENTRY_AS_OF}. A planning aid, not legal advice.`, action: 'Set your business model in Market Entry to size the cash needed before the first client.' });

  // 4. Value plan for the selected business.
  const levers = bySector[sector.id] ?? baseLevers(sector);
  const cmp = compare(sector, levers);
  const moved = movedLevers(sector, levers).length;
  const share = portfolio.total ? cmp.valueCreated / portfolio.total : 0;
  if (!moved) set('value', { status: 'todo', metric: 'No levers moved', label: `Apply a scenario: ${sector.name}`, headline: `${sector.name}: no levers moved yet`, detail: `Baseline EBITDA ${money(cmp.base.ebitda)}. Pick a scenario or move a lever to see the uplift and what it is worth.`, action: `Open the Value Plan for ${sector.name} and apply a scenario.`, target: { tab: 'value', sector: sector.id } });
  else set('value', {
    status: cmp.overBudget ? 'attention' : 'ok',
    metric: money(cmp.valueCreated, { sign: true }), label: cmp.overBudget ? 'Plan is over its budget' : 'Turn the levers into a 100-day plan',
    headline: `${sector.name}: EBITDA ${money(cmp.dEbitda, { sign: true })} (${pct(cmp.dEbitdaPct, { sign: true })}), value created ${money(cmp.valueCreated, { sign: true })}`,
    detail: `${plural(moved, 'lever')} moved; investment ${money(cmp.invest)}${cmp.overBudget ? ', over the budget' : ''}.`,
    action: cmp.overBudget ? 'The plan is over its investment budget: trim a lever or raise the budget.' : 'Read the business case and board memo, then turn the levers into a 100-day plan.',
    target: { tab: 'value', sector: sector.id },
  });

  // 5. Execution: the 100-day plans.
  const plans = Object.values(trackers).filter((p) => p && SECTORS.some((s) => s.id === p.sectorId)).map((plan) => ({ plan, t: trackPlan(getSector(plan.sectorId), plan) }));
  const focus = plans.find(({ plan }) => plan.sectorId === sector.id) ?? plans[0];
  if (!focus) set('execution', { status: 'todo', metric: 'No plan', label: 'Create a 100-day plan', headline: 'No 100-day plan yet', detail: 'A plan turns the selected levers into initiatives with owners, dates and milestones.', action: 'Create a 100-day plan from the Value Plan levers.', target: { tab: 'value', sector: sector.id, anchor: 'vp-tracker' } });
  else {
    const { plan, t } = focus;
    const high = t.risks.filter((r) => r.severity === 'high').length;
    const behind = t.ratio != null && Number.isFinite(t.ratio) && t.ratio < t.threshold;
    const name = getSector(plan.sectorId).name;
    set('execution', {
      status: high || behind ? 'attention' : 'ok',
      metric: `${Number.isFinite(t.ratio) ? `${Math.round(t.ratio * 100)}%` : '—'} · day ${Math.min(Math.max(t.asOfDay, 0), 100)}`,
      label: high ? `${plural(high, 'high risk')} in the 100-day plan` : behind ? 'Realised impact is behind plan' : 'Enter this month’s actuals',
      headline: `${name}: ${Number.isFinite(t.ratio) ? `${Math.round(t.ratio * 100)}% of planned impact realised` : 'no closed month yet'}, day ${Math.min(Math.max(t.asOfDay, 0), 100)} of 100`,
      detail: `${plural(high, 'high risk')}${t.risks[0] ? `: ${t.risks[0].title}` : ''}.${plan.example ? ' This is the labelled example plan.' : ''}${plans.length > 1 ? ` ${plans.length} plans in this browser.` : ''}`,
      action: high ? `Clear the late milestones in the ${name} plan (${plural(high, 'high risk')}).` : 'Enter this month’s actuals to keep planned and realised comparable.',
      target: { tab: 'value', sector: plan.sectorId, anchor: 'vp-tracker' },
    });
  }

  // 6. Portfolio.
  const marked = marks && marks.unpriced < marks.rows.length ? marks : null;
  set('portfolio', {
    status: marked && marked.change <= -0.05 ? 'attention' : 'ok',
    metric: money(portfolio.total), delta: marked ? marked.change : null,
    label: marked && marked.change <= -0.05 ? 'Marked value down over 5%' : portfolio.activePlays.length ? 'Stress the case' : 'Switch on a portfolio play',
    headline: `${money(portfolio.total)} modelled${marked ? `; listed peers mark it ${pct(marked.change, { sign: true })} over a month` : ''}`,
    detail: `${portfolio.activePlays.length} of ${portfolio.playRows.length} portfolio plays included${portfolio.playValue ? ` (${money(portfolio.playValue, { sign: true })})` : ''}; operating plans add ${money(portfolio.operating, { sign: true })}.`,
    action: portfolio.activePlays.length ? 'Run the stress matrix on the case and save it for committee review.' : 'Switch on a portfolio play to see its value and cash effect, then stress the allocation.',
  });

  // 7. Timing: chart reads of the listed peers, when the caller has loaded them.
  const read = peers.filter((p) => p?.symbol && p.label);
  if (!read.length) set('timing', { status: 'todo', metric: 'No chart read', label: 'Read the peer charts', headline: 'Open a listed peer’s chart for its indicator read', detail: 'Ten indicators vote into one composite call, each scored on held-out bars.', action: 'Open Charts & signals in the Quant Lab.' });
  else set('timing', {
    status: 'reference',
    metric: `${read.filter((p) => p.score >= 0.2).length} buy · ${read.filter((p) => p.score <= -0.2).length} sell`, label: 'Compare with the market signals',
    headline: read.map((p) => `${p.symbol} ${p.label}`).join(' · '),
    detail: 'Composite of ten indicators on daily bars. A timing aid only: check each call’s holdout hit rate against the always-buy baseline before relying on it.',
    action: 'Compare the chart read with the market signals before changing timing.',
  });

  // ---------- connect the dots ----------
  const links = [];
  const names = (ids) => ids.map((id) => getSector(id).name);
  const proxyLabel = Object.fromEntries((marks?.rows ?? []).flatMap((r) => r.proxies.map((p) => [p.id, p.label])));
  for (const s of sig) {
    if (s.level === 'watch') continue;
    const touched = SECTORS.filter((x) => (MARK_PROXIES[x.id]?.ids ?? []).some((id) => s.evidence?.includes(id)));
    if (touched.length) {
      const via = [...new Set(touched.flatMap((x) => MARK_PROXIES[x.id].ids.filter((id) => s.evidence.includes(id))))].map((id) => proxyLabel[id] ?? id);
      links.push({ id: `signal:${s.id}`, tone: s.level, from: 'Live Market', target: { tab: 'value', sector: touched[0].id },
        text: `${s.title}: this reaches ${names(touched.map((x) => x.id)).join(', ')} through ${via.join(' and ')}, the listed peer${via.length > 1 ? 's' : ''} used to mark ${touched.length > 1 ? 'them' : 'it'}.` });
    } else if (s.level === 'alert') {
      links.push({ id: `signal:${s.id}`, tone: 'alert', from: 'Live Market', target: { tab: 'portfolio', lab: 'stress' }, text: `${s.title}. ${s.why} Test it in the stress matrix.` });
    }
  }
  // Deals are GCC-wide and the operating models are illustrative, so a deal total is stated, not compared with a model value.
  const sized = deals.filter((d) => d.amountAedBn != null && d.sectors.length);
  const dealLinks = [];
  for (const x of SECTORS) {
    const hits = sized.filter((d) => d.sectors.includes(x.id));
    if (!hits.length) continue;
    const total = hits.reduce((sum, d) => sum + d.amountAedBn, 0) * 1000;
    dealLinks.push({ id: `deals:${x.id}`, tone: 'info', from: 'Deal flow', target: { tab: 'pulse' }, size: total, own: x.id === sector.id,
      text: `${plural(hits.length, 'sized deal')} worth ${money(total)} named ${x.name} in 14 days${x.id === sector.id ? '. This is the business in your value plan' : ''}.` });
  }
  // The selected business first, then the largest; two lines at most.
  links.push(...dealLinks.sort((a, b) => b.own - a.own || b.size - a.size).slice(0, 2).map(({ own, ...l }) => l));
  if (marked) {
    const top = [...marked.rows].filter((r) => r.change != null).sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta))[0];
    if (top && Math.abs(top.change) >= 0.02) links.push({ id: 'marks', tone: top.change < 0 ? 'alert' : 'positive', from: 'Portfolio', target: { tab: 'pulse' },
      text: `Listed peers mark ${top.name} ${pct(top.change, { sign: true })} over a month (${top.proxies.map((p) => p.label).join(', ')}), ${money(top.delta, { sign: true })} on its modelled value. The model itself has not changed.` });
  }
  if (moved && Math.abs(share) >= 0.001) links.push({ id: 'value-share', tone: 'info', from: 'Value Plan', target: { tab: 'portfolio' },
    text: `The ${sector.name} value plan adds ${money(cmp.valueCreated, { sign: true })}, ${pct(share)} of portfolio value. ${stage.execution.status === 'attention' ? 'Its 100-day plan needs attention, so treat the uplift as not yet secured.' : 'It counts in the portfolio total.'}` });
  if (focus && stage.execution.status === 'attention') links.push({ id: 'execution', tone: 'alert', from: '100-day plan', target: stage.execution.target,
    text: `${stage.execution.headline}. ${stage.execution.detail}` });
  if (checks?.fails) links.push({ id: 'checks', tone: 'alert', from: 'Checks', target: { tab: 'checks' }, text: `${plural(checks.fails, 'logic check fails', 'logic checks fail')}: fix them before trusting the totals above.` });
  // Alerts, then tailwinds, then context; within context the value plan comes before deal flow.
  const rank = (l) => (l.id === 'value-share' ? 0 : 1);
  links.sort((a, b) => TONE_ORDER[a.tone] - TONE_ORDER[b.tone] || rank(a) - rank(b) || (b.size ?? 0) - (a.size ?? 0));

  const stages = STRATEGY_STAGES.map((s) => stage[s.id]);
  const actions = stages.filter((s) => s.status in NEEDS_WORK).sort((a, b) => NEEDS_WORK[a.status] - NEEDS_WORK[b.status] || a.step - b.step)
    .slice(0, 5).map((s) => ({ stage: s.id, step: s.step, status: s.status, label: s.label, text: s.action, target: s.target }));
  const count = (level) => sig.filter((x) => x.level === level).length;
  const facts = {
    alerts: count('alert'), watch: count('watch'), tailwinds: count('positive'),
    evidenceValue: last?.valueAedBn ?? null, evidenceYear: last?.year ?? null, evidenceGrowth: last && prev ? last.valueAedBn / prev.valueAedBn - 1 : null,
    portfolio: portfolio.total, markedChange: marked ? marked.change : null, plays: portfolio.activePlays.length,
    valueCreated: moved ? cmp.valueCreated : 0, ebitdaUplift: moved ? cmp.dEbitda : 0,
    delivery: focus && Number.isFinite(focus.t.ratio) ? focus.t.ratio : null, deliveryDay: focus ? Math.min(Math.max(focus.t.asOfDay, 0), 100) : null,
    planned: focus ? focus.t.plannedToDate : null, realised: focus ? focus.t.realisedToDate : null, highRisks: focus ? focus.t.risks.filter((r) => r.severity === 'high').length : 0,
    signals: sig.map((x) => ({ id: x.id, level: x.level, title: x.title })),
  };
  return { stages, links: links.slice(0, 8), actions, facts, portfolioRows: portfolio.rows, asOf: pulse?.generatedAt ?? null, sector: sector.id };
}

// ---------- doctrine: one score per business ----------
const clamp01 = (x) => Math.min(1, Math.max(0, x));

/** Standard normal distribution function Φ(z) (Abramowitz and Stegun 7.1.26; error under 1.5e-7). */
export function normalCdf(z) {
  const x = Math.abs(z) / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * x);
  const erf = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
  return z >= 0 ? 0.5 * (1 + erf) : 0.5 * (1 - erf);
}

/**
 * The doctrine: how five measured inputs become one 0–100 score and a posture. Weights and thresholds are
 * stated assumptions, shown beside the table, and a component that cannot be measured is left out and the
 * remaining weights rescaled. A decision aid, not a forecast.
 */
export const DOCTRINE = {
  weights: { momentum: 0.25, trend: 0.2, deals: 0.15, value: 0.2, delivery: 0.2 },
  postures: [[65, 'Accelerate'], [50, 'Build'], [35, 'Hold'], [0, 'Protect']],
  valueCap: 0.25,   // value created worth 25% of baseline EV scores the full component
  momentumSpan: 0.4,   // without volatility history, ±20% over a month spans the component
};
/** Scoreboard weights from a reader's input: unknown keys dropped, bad or negative values read as 0, the rest rescaled to sum to 1. All zero (or no input) gives the defaults. */
export function normaliseWeights(input) {
  const keys = Object.keys(DOCTRINE.weights);
  const raw = keys.map((k) => { const v = Number(input?.[k]); return Number.isFinite(v) && v > 0 ? v : 0; });
  const total = raw.reduce((a, b) => a + b, 0);
  if (!(total > 0)) return { ...DOCTRINE.weights };
  return Object.fromEntries(keys.map((k, i) => [k, raw[i] / total]));
}
// The listed peer behind each market-pulse id, where the Quant Lab has its chart.
export const PEER_LISTINGS = { emaar: 'ae-EMAAR', 'emaar-dev': 'ae-EMAARDEV', dewa: 'ae-DEWA', salik: 'ae-SALIK' };

/**
 * One row per business: { id, name, baseEv, momentum, trend, deals, value, delivery, score, posture, capped }.
 *  momentum  peer change over 21 sessions; z = log move ÷ (daily volatility × √21); s = Φ(z)
 *  trend     composite of ten chart indicators c ∈ [−1, 1] on the peer; s = (c + 1) / 2
 *  deals     sized GCC deals naming the sector in 14 days; s = its AED total ÷ the largest sector total
 *  value     value created by the lever plan ÷ baseline EV; s = that share ÷ 25%, capped at 1
 *  delivery  realised ÷ planned impact of the 100-day plan; s = the ratio, capped at 1
 * score = 100 × Σ wᵢsᵢ ÷ Σ wᵢ over the measurable components. A plan behind its threshold caps the posture at Hold.
 * `weights` replaces the default weights (see normaliseWeights).
 */
export function strategyDoctrine({ pulse, bySector = {}, plays = {}, trackers = {}, peers = [], weights, now = Date.now() } = {}) {
  const markets = Object.fromEntries((pulse?.markets ?? []).map((m) => [m.id, m]));
  const deals = pulse?.markets?.length ? detectDeals(pulse.news ?? [], { now }).filter((d) => d.amountAedBn != null && d.sectors.length) : [];
  const dealBn = Object.fromEntries(SECTORS.map((x) => [x.id, deals.filter((d) => d.sectors.includes(x.id))]));
  const maxDeal = Math.max(0, ...Object.values(dealBn).map((list) => list.reduce((a, d) => a + d.amountAedBn, 0)));
  const peerScore = Object.fromEntries(peers.filter((p) => p?.id && Number.isFinite(p.score)).map((p) => [p.id, p.score]));
  const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
  const W = normaliseWeights(weights);
  void plays;
  const sig = pulse?.markets?.length ? pulseSignals(pulse, now) : [];

  return SECTORS.map((sector) => {
    const ids = (MARK_PROXIES[sector.id]?.ids ?? []).filter((id) => markets[id]?.series?.length);
    const changes = ids.map((id) => stats(markets[id].series, markets[id]).m1).filter((x) => x != null && Number.isFinite(x));
    const zs = ids.filter((id) => markets[id].interval !== '1mo').map((id) => moveSigma(markets[id].series, 21)?.z).filter((x) => x != null && Number.isFinite(x));
    const change = mean(changes);
    const z = mean(zs);
    const momentum = change == null ? null : { change, z, s: z != null ? normalCdf(z) : clamp01(0.5 + change / DOCTRINE.momentumSpan) };

    const composites = (MARK_PROXIES[sector.id]?.ids ?? []).map((id) => peerScore[PEER_LISTINGS[id]]).filter((x) => x != null);
    const trend = composites.length ? { composite: mean(composites), s: (mean(composites) + 1) / 2 } : null;

    const aedBn = dealBn[sector.id].reduce((a, d) => a + d.amountAedBn, 0);
    const dealPart = { count: dealBn[sector.id].length, aedBn, s: maxDeal > 0 ? aedBn / maxDeal : 0 };

    const cmp = compare(sector, bySector[sector.id] ?? baseLevers(sector));
    const share = cmp.base.ev ? cmp.valueCreated / cmp.base.ev : 0;
    const value = { created: cmp.valueCreated, pct: share, s: clamp01(share / DOCTRINE.valueCap) };

    const plan = trackers[sector.id];
    const tracked = plan ? trackPlan(sector, plan) : null;
    const delivery = tracked && Number.isFinite(tracked.ratio) ? { ratio: tracked.ratio, threshold: tracked.threshold, s: clamp01(tracked.ratio) } : null;

    const parts = { momentum, trend, deals: dealPart, value, delivery };
    let num = 0;
    let den = 0;
    for (const [key, part] of Object.entries(parts)) if (part) { num += W[key] * part.s; den += W[key]; }
    const score = den ? 100 * num / den : 0;
    let posture = DOCTRINE.postures.find(([min]) => score >= min)[1];
    const behind = delivery && delivery.ratio < delivery.threshold;
    if (behind && ['Accelerate', 'Build'].includes(posture)) posture = 'Hold';
    // Market signals that rest on one of this business's listed peers.
    const touching = sig.filter((x) => (MARK_PROXIES[sector.id]?.ids ?? []).some((id) => x.evidence?.includes(id)));
    const signals = { alerts: touching.filter((x) => x.level === 'alert').length, tailwinds: touching.filter((x) => x.level === 'positive').length };
    return { id: sector.id, name: sector.name, baseEv: cmp.base.ev, ...parts, signals, score, posture, capped: behind ? 'delivery' : null };
  });
}

/**
 * The marked portfolio as an index (100 at the start) over the last `n` sessions the daily listed peers share:
 * each business moves with the mean of its peers, weighted by modelled value; a business without a daily peer stays flat.
 */
export function markedPath(rows, markets, n = 60) {
  const byId = Object.fromEntries(markets.filter((m) => m.interval !== '1mo' && m.series?.length > 1).map((m) => [m.id, m.series]));
  const used = [...new Set(rows.flatMap((r) => (MARK_PROXIES[r.id]?.ids ?? []).filter((id) => byId[id])))];
  if (!used.length) return [];
  const len = Math.min(n, ...used.map((id) => byId[id].length));
  const tail = Object.fromEntries(used.map((id) => [id, byId[id].slice(-len)]));
  const total = rows.reduce((a, r) => a + r.baseEv, 0) || 1;
  return Array.from({ length: len }, (_, k) => {
    const value = rows.reduce((a, r) => {
      const ids = (MARK_PROXIES[r.id]?.ids ?? []).filter((id) => tail[id]);
      const ratio = ids.length ? ids.reduce((sum, id) => sum + tail[id][k][1] / tail[id][0][1], 0) / ids.length : 1;
      return a + r.baseEv * ratio;
    }, 0);
    return { label: tail[used[0]][k][0], value: 100 * value / total };
  });
}
