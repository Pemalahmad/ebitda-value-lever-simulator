// Navigation lists shared by the app shell, Quant Lab and the command palette.
// Plain data so node tests can import it.
import { SECTORS } from '../engine/sectors/index.js';

export const TABS = [
  { id: 'overview', label: 'Overview', compact: 'Overview', keywords: 'strategy overview home start plan summary' },
  { id: 'pulse', label: 'Live Market', compact: 'Markets' },
  { id: 'market', label: 'Market Tracker', compact: 'Tracker' },
  { id: 'entry', label: 'Market Entry', compact: 'Entry' },
  { id: 'value', label: 'Value Plan', compact: 'Value plan' },
  { id: 'portfolio', label: 'Portfolio Lab', compact: 'Portfolio' },
  { id: 'quant', label: 'Quant Lab', compact: 'Quant', keywords: 'charts indicators signals backtest' },
];
/** The tab a number key opens: 1 is the first tab, in the order of the tab bar. Null for any other key. */
export function tabForKey(key) {
  return /^[1-9]$/.test(key) ? TABS[Number(key) - 1]?.id ?? null : null;
}
// The planning flow from tab to tab: what to open next, and why.
const FLOW = [
  ['pulse', 'market', 'Check the move against official Dubai real-estate evidence.'],
  ['market', 'entry', 'See what it takes to operate in the UAE before committing.'],
  ['entry', 'value', 'Size what a business is worth if you pull its levers.'],
  ['value', 'portfolio', 'See what the plan does to group value and whether it survives stress.'],
  ['portfolio', 'quant', 'Read the listed peers’ charts and indicators for timing.'],
  ['quant', 'overview', 'Return to the overview to see every stage together.'],
];
/** The next tab in the flow as { tab, label, why }, or null on the Overview. */
export function nextStep(tab) {
  const step = FLOW.find(([from]) => from === tab);
  return step ? { tab: step[1], label: TABS.find((t) => t.id === step[1]).label, why: step[2] } : null;
}
export const LAB_VIEWS = [['impact', 'Live impact'], ['risk', 'Allocation risk'], ['stress', 'Stress matrix'], ['cases', 'Saved cases']];
export const QUANT_WORKSPACES = [['charts', 'Charts & signals'], ['breadth', 'Market breadth'], ['replay', 'Market Replay'], ['explore', 'Explorers'], ['research', 'Strategy research'], ['funds', 'GCC fund moves']];
export const EXPLORERS = [
  ['monte', 'Monte Carlo'], ['frontier', 'Efficient Frontier'], ['clt', 'Central Limit Theorem'],
  ['overfit', 'Overfitting Visualizer'], ['distribution', 'Distribution Explorer'], ['regression', 'Regression Playground'],
];
export const RESEARCH_TOPICS = [
  ['Strategy design', [
    ['equity', 'Equity Strategies', 'Test a daily long/flat equity trend rule against buy and hold.'],
    ['intraday', 'Intraday Strategies', 'Test the same strategy at 30-minute frequency. Change costs to see the effect of higher turnover.'],
    ['options', 'Options Strategies', 'Explore a bull call spread at expiration. Compare payoff, breakeven, and maximum loss.'],
    ['families', 'Strategy Families', 'Compare trend, mean reversion, buy and hold, and a market-neutral spread on the same dataset.'],
    ['crypto', 'Crypto Strategies', 'Compare daily crypto momentum and mean reversion on a synthetic 365-day market calendar.'],
    ['signals', 'Signal Research', 'Change your signal window. See how position exposure moves before testing the resulting returns.'],
    ['arbitrage', 'Statistical Arbitrage', 'Test a dollar-balanced pair using a rolling log-price spread. A historical spread can fail to converge.'],
  ]],
  ['Evidence and validation', [
    ['methodology', 'Backtest Methodology', 'Inspect the signal, next-bar fill and chronological holdout. Measure performance from the following return.'],
    ['overfitting', 'Overfitting & Validation', 'Compare a fixed rule across training and holdout periods. The Overfitting Visualizer shows what happens when many trials compete.'],
    ['quality', 'Data Quality', 'Check chronology, duplicate times, price validity and unusually long gaps before running a backtest.'],
    ['evaluation', 'Performance Evaluation', 'Compare gross, net and benchmark paths over the same interval, with train and holdout results below.'],
    ['validation', 'Strategy Validation', 'Check whether a fixed rule holds up across three consecutive out-of-sample blocks.'],
  ]],
  ['Implementation and risk', [
    ['costs', 'Transaction Costs', 'Stress fee and slippage assumptions. Fees apply to changes in target exposure across both pair legs.'],
    ['execution', 'Execution Algorithms', 'Compare immediate execution, time-weighted execution and a volume-weighted schedule on a simulated buy order.'],
    ['position', 'Position Management', 'Change the gross exposure cap and inspect the resulting exposure and turnover.'],
    ['risk', 'Risk Measures', 'Inspect drawdowns and historical 95% VaR and expected shortfall per bar.'],
    ['ratios', 'Performance Ratios', 'Compare annualized Sharpe, Sortino and Calmar ratios against an explicit risk-free rate.'],
  ]],
];

const AREA_TARGETS = {
  'portfolio plays': { tab: 'portfolio', anchor: 'pl-plays' }, 'portfolio lab': { tab: 'portfolio' }, 'quant lab': { tab: 'quant' },
  'decision brief': { tab: 'portfolio', anchor: 'pl-decision-brief' },
  'gcc investment review': { tab: 'portfolio', anchor: 'pl-investment' }, 'market tracker': { tab: 'market' }, 'live market': { tab: 'pulse' },
  'value plan': { tab: 'value' }, 'market entry': { tab: 'entry' },
};
/** Where a workbook-check area lives, as a navigation target, or null for an area this list does not know. */
export function checkAreaTarget(area) {
  const name = String(area ?? '');
  const tracker = name.match(/^100-day tracker · (.+)$/);
  const sector = SECTORS.find((s) => s.name === (tracker ? tracker[1] : name));
  if (sector) return tracker ? { tab: 'value', sector: sector.id, anchor: 'vp-tracker' } : { tab: 'value', sector: sector.id };
  return AREA_TARGETS[name.toLowerCase()] ?? null;
}
