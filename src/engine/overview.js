// Strategy overview: one read across every tab. It walks the planning flow in order, states where each
// stage stands from that stage's own engine, and connects the stages using data the engine already has
// (a market signal reaches a business through its listed peer; a deal through the sector it names).
// Nothing here is typed in by hand or forecast. Not investment advice.
import { SECTORS, getSector } from './sectors/index.js';
import { baseLevers, compare, movedLevers } from './model.js';
import { signals as pulseSignals } from './pulse.js';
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
  if (!hasPulse) set('market', { status: 'todo', headline: 'No market snapshot loaded', detail: 'Prices and headlines refresh every six hours.', action: 'Open Live Market once the snapshot loads.' });
  else {
    const count = (level) => sig.filter((s) => s.level === level).length;
    const [alerts, watch, tail] = [count('alert'), count('watch'), count('positive')];
    const ageDays = Math.floor((now - Date.parse(pulse.generatedAt)) / DAY);
    const lead = sig[0];
    set('market', {
      status: alerts ? 'attention' : watch ? 'watch' : 'ok',
      headline: `${plural(alerts, 'alert')}, ${watch} to watch, ${plural(tail, 'tailwind')}`,
      detail: ageDays >= 2 ? `The snapshot is ${ageDays} days old; read the signals as of then.` : lead ? `${lead.title}. ${lead.why}` : 'No signal is past its threshold.',
      action: lead ? `Read "${lead.title}" in the signal register and decide whether it changes a plan.` : 'Nothing to act on; set an alert rule for what would.',
    });
  }

  // 2. Official evidence.
  const annual = official?.annual ?? [];
  const [prev, last] = annual.slice(-2);
  if (!last || !prev) set('evidence', { status: 'todo', headline: 'No official annual figures loaded', detail: '', action: 'Open Market Tracker.' });
  else {
    const growth = last.valueAedBn / prev.valueAedBn - 1;
    const deals2 = last.transactions / prev.transactions - 1;
    set('evidence', {
      status: growth < 0 ? 'attention' : 'ok',
      headline: `AED ${last.valueAedBn}bn in ${last.year}, ${pct(growth, { sign: true })} on ${prev.year}`,
      detail: `${last.transactions.toLocaleString('en-US')} transactions (${pct(deals2, { sign: true })}); ${Math.abs(deals2) >= Math.abs(growth) ? 'growth came from activity more than price' : 'value grew faster than activity'}. Official figures as at ${official.asOf}.`,
      action: growth < 0 ? 'Recorded value fell: check the variance bridge before committing capital.' : 'Open the variance bridge to see how much of the growth is volume and how much is price.',
    });
  }

  // 3. Entry is a reference stage: its choices live in the Market Entry tab.
  set('entry', { status: 'reference', headline: 'Regulator, licence route, fees and capital before launch', detail: `Rules as at ${ENTRY_AS_OF}. A planning aid, not legal advice.`, action: 'Set your business model in Market Entry to size the cash needed before the first client.' });

  // 4. Value plan for the selected business.
  const levers = bySector[sector.id] ?? baseLevers(sector);
  const cmp = compare(sector, levers);
  const moved = movedLevers(sector, levers).length;
  const share = portfolio.total ? cmp.valueCreated / portfolio.total : 0;
  if (!moved) set('value', { status: 'todo', headline: `${sector.name}: no levers moved yet`, detail: `Baseline EBITDA ${money(cmp.base.ebitda)}. Pick a scenario or move a lever to see the uplift and what it is worth.`, action: `Open the Value Plan for ${sector.name} and apply a scenario.`, target: { tab: 'value', sector: sector.id } });
  else set('value', {
    status: cmp.overBudget ? 'attention' : 'ok',
    headline: `${sector.name}: EBITDA ${money(cmp.dEbitda, { sign: true })} (${pct(cmp.dEbitdaPct, { sign: true })}), value created ${money(cmp.valueCreated, { sign: true })}`,
    detail: `${plural(moved, 'lever')} moved; investment ${money(cmp.invest)}${cmp.overBudget ? ', over the budget' : ''}.`,
    action: cmp.overBudget ? 'The plan is over its investment budget: trim a lever or raise the budget.' : 'Read the business case and board memo, then turn the levers into a 100-day plan.',
    target: { tab: 'value', sector: sector.id },
  });

  // 5. Execution: the 100-day plans.
  const plans = Object.values(trackers).filter((p) => p && SECTORS.some((s) => s.id === p.sectorId)).map((plan) => ({ plan, t: trackPlan(getSector(plan.sectorId), plan) }));
  const focus = plans.find(({ plan }) => plan.sectorId === sector.id) ?? plans[0];
  if (!focus) set('execution', { status: 'todo', headline: 'No 100-day plan yet', detail: 'A plan turns the selected levers into initiatives with owners, dates and milestones.', action: 'Create a 100-day plan from the Value Plan levers.', target: { tab: 'value', sector: sector.id, anchor: 'vp-tracker' } });
  else {
    const { plan, t } = focus;
    const high = t.risks.filter((r) => r.severity === 'high').length;
    const behind = t.ratio != null && Number.isFinite(t.ratio) && t.ratio < t.threshold;
    const name = getSector(plan.sectorId).name;
    set('execution', {
      status: high || behind ? 'attention' : 'ok',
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
    headline: `${money(portfolio.total)} modelled${marked ? `; listed peers mark it ${pct(marked.change, { sign: true })} over a month` : ''}`,
    detail: `${portfolio.activePlays.length} of ${portfolio.playRows.length} portfolio plays included${portfolio.playValue ? ` (${money(portfolio.playValue, { sign: true })})` : ''}; operating plans add ${money(portfolio.operating, { sign: true })}.`,
    action: portfolio.activePlays.length ? 'Run the stress matrix on the case and save it for committee review.' : 'Switch on a portfolio play to see its value and cash effect, then stress the allocation.',
  });

  // 7. Timing: chart reads of the listed peers, when the caller has loaded them.
  const read = peers.filter((p) => p?.symbol && p.label);
  if (!read.length) set('timing', { status: 'todo', headline: 'Open a listed peer’s chart for its indicator read', detail: 'Ten indicators vote into one composite call, each scored on held-out bars.', action: 'Open Charts & signals in the Quant Lab.' });
  else set('timing', {
    status: 'reference',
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
    .slice(0, 5).map((s) => ({ stage: s.id, step: s.step, status: s.status, text: s.action, target: s.target }));
  return { stages, links: links.slice(0, 8), actions, asOf: pulse?.generatedAt ?? null, sector: sector.id };
}
