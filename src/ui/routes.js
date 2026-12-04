// Navigation lists shared by the app shell, Quant Lab and the command palette.
// Plain data so node tests can import it.

export const TABS = [
  { id: 'pulse', label: 'Live Market', compact: 'Markets' },
  { id: 'market', label: 'Market Tracker', compact: 'Tracker' },
  { id: 'entry', label: 'Market Entry', compact: 'Entry' },
  { id: 'value', label: 'Value Plan', compact: 'Value plan' },
  { id: 'portfolio', label: 'Portfolio Lab', compact: 'Portfolio' },
];
export const LAB_VIEWS = [['impact', 'Live impact'], ['risk', 'Allocation risk'], ['stress', 'Stress matrix'], ['cases', 'Saved cases'], ['quant', 'Quant Lab']];
export const QUANT_WORKSPACES = [['charts', 'Charts & signals'], ['replay', 'Market Replay'], ['explore', 'Explorers'], ['research', 'Strategy research'], ['funds', 'GCC fund moves']];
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
