# Quant Lab

Open the **Quant Lab** tab. It opens on **Charts & signals**: the trading chart, ten indicators and the signal board that scores them. Market Replay and Strategy research backtest the same bundled GCC history; Explorers use reproducible seeds.

## GCC Market Replay

- **Private GCC feed.** Workspace editors can fetch licensed daily history from seven exchanges across the six GCC countries, including Abu Dhabi and Muscat. Open the workspace editor link under **Saved cases**, choose **Private GCC feed**, and select an exchange and listing. History starts no earlier than 1 January of the year four years before the current year. **Refresh prices** queries the provider again. The view shows the last available observation and the adjustment basis for that series. [Argaam exchange mappings](https://developer.argaam.com/knowledgebase/markets)
- **Bundled data.** 49 listings across all six GCC markets, with the UAE first: Dubai Financial Market (10), Saudi Exchange (10), Qatar Stock Exchange (8), Boursa Kuwait (7), Bahrain Bourse (5) and Muscat Stock Exchange (9). Daily history runs from January 2010, or the listing date, to the latest session. CI refreshes it every six hours with `npm run gcc-history` (`scripts/fetch-gcc-history.mjs`) and keeps the previous file for any listing that fails. The first five markets come from Yahoo Finance's daily chart history as OHLCV adjusted for dividends, splits and bonus shares (Boursa Kuwait converted from fils to dinars). Oman is not on Yahoo, so it comes from the Muscat Stock Exchange's own company chart data, which has daily closes and volume only: a close-to-close move beyond the exchange's 10% daily price limit is treated as a split, bonus or rights issue and the earlier history is rescaled by that ratio, while other cash dividends stay in the prices as traded. Each listing in `catalog.json` records its `source`, `adjustment` and whether it has `ohlc`; Charts lists only OHLC listings, while Market Replay and Strategy research use all 49. Abu Dhabi Securities Exchange listings still need a CSV.
- **Import daily history.** Select the exchange for Saudi Arabia, the UAE, Qatar, Kuwait, Bahrain or Oman. Convert your own historical export to CSV with `Date,Close`, or choose **Adjusted Close** for `Date,Adjusted Close`. Use ISO dates (`YYYY-MM-DD`), 60–5,000 rows and a file under 1 MB. `Volume` is optional. The import sorts observations by date and rejects duplicate dates. Files stay in browser memory for the session. [Dubai Financial Market historical data](https://www.dfm.ae/the-exchange/statistics-reports/historical-data) · [Muscat Stock Exchange historical data](https://www.msx.om/market-watch-history.aspx)
- **Compare strategies.** Buy-and-hold, long/flat momentum and long/flat mean reversion use the same window and modeled trading costs. Add a second ticker from the same exchange, currency and price adjustment basis for a dollar-neutral spread based on the rolling log price ratio. All strategies then use the dates where both quotes exist. Missing dates contribute no fabricated observations.
- **Read results.** Full-window returns start after signal warm-up. The holdout rebases each strategy to 100 at its boundary and carries positions forward from training. Rules are fixed by the displayed settings. Use the session scrubber to inspect closes, net equity or drawdown. Trading drag is the sum of modeled turnover charges during the displayed period. Borrowing costs and dividend cashflows are outside the model.

To refresh the bundled files locally, run `npm run gcc-history`. `catalog.json` records each listing's market, venue, first and last session and row count.

### Enable the private feed

Confirm an Argaam subscription covering the seven exchanges, company listing and historical price endpoints, and authorized private use in this dashboard. In the Portfolio Lab Committee Cases project, set `QUANT_WORKSPACE_ID` to the licensed workspace UUID and `QUANT_ARGAAM_API_KEY` to the provider key as [Supabase Edge Function secrets](https://supabase.com/docs/guides/functions/secrets). The workspace UUID is the `workspace` value in the editor link. Keep the editor link and provider key private.

Deploy the `quant-history` Edge Function with custom workspace-token verification (`supabase functions deploy quant-history --no-verify-jwt`). The function checks the workspace editor link on every request before calling the provider. Check a listing from each exchange, its quote currency, and the last available close against your provider before using the private feed. [Argaam plans](https://developer.argaam.com/plans)

## Charts & signals

The first Quant Lab workspace. It draws daily, weekly or monthly candles for any bundled GCC listing with open, high and low prices (40 listings in five markets; Oman publishes closes only) with volume under the candles. Click the chart, then scroll to zoom (pinch always zooms), drag to pan, use the arrow keys and + / − with the chart focused, resize the lower pane by dragging or with the arrow keys on its divider, and double-click to reset to the latest 120 bars. Every indicator and overlay uses only bars up to the one it is drawn on, so nothing on the chart looks ahead.

### Indicators

All ten are computed in `src/engine/charts/indicators.js` and `signals.js` and tested against hand-worked values.

| Indicator | Family | Definition | Call on each bar |
| --- | --- | --- | --- |
| Price vs EMA 200 | Trend | Exponential moving average, k = 2/(n+1), seeded with the SMA | Buy above, sell below |
| EMA 20 / 50 | Trend | The same EMAs over 20 and 50 bars | Buy while 20 > 50, sell while below |
| MACD 12/26/9 | Trend | EMA 12 − EMA 26, its 9-bar EMA signal line and histogram | Buy while MACD > signal, sell while below |
| Supertrend 10, 3 | Trend | A band 3 × ATR(10) around the bar midpoint that only trails price, flipping when the close crosses it | Buy in an uptrend, sell in a downtrend |
| ADX / DMI 14 | Trend | Wilder's +DI, −DI and ADX | Neutral below ADX 20; otherwise the leading DI |
| RSI 14 | Momentum | Wilder's relative strength index | Buy above 55, sell below 45 |
| Stochastic 14, 3 | Momentum | %K = close's place in the 14-bar range, %D its 3-bar mean | Buy when %K > %D below 80; sell when %K < %D above 20 |
| Bollinger %B 20, 2 | Volatility | SMA 20 ± 2 population standard deviations; %B is the close's place between the bands | Buy above 0.8, sell below 0.2 |
| On-balance volume | Volume | Running volume, added on up closes and subtracted on down closes | Buy while OBV is above its 20-bar EMA |
| SMC structure | Market structure | The latest break of structure or change of character (see SMC signals below) | Follow its direction |

EMA 20 / 50 / 200, Bollinger bands and Supertrend can be drawn on the price chart. The **lower indicator pane** shows one of RSI (30 / 50 / 70 guides), MACD with its histogram, Stochastic (20 / 50 / 80), ADX with +DI and −DI (20 / 40 guides) or OBV with its 20-bar EMA.

### Signal board

- **Composite.** Each indicator's call is +1, 0 or −1. Calls are averaged inside each family, then across families, so five trend indicators count as one trend reading and cannot outvote momentum, volatility, volume and structure. A score of +0.2 or more is a buy call, −0.2 or less a sell call; ±0.5 reads as strong. Untick an indicator to drop it from the composite. **Composite buy / sell flips** marks on the chart where the composite call changes.
- **Hit rate.** A buy (sell) call on a bar is right when the close a chosen 5, 10 or 20 bars later is higher (lower); neutral bars are not calls. Training is the first part of the history (65% by default, set by the training-share slider) and holdout the rest. Only the holdout says anything about future use. The **always-buy baseline** is the share of windows that rose: in a rising stock any bullish indicator looks right more than half the time, so an indicator is only useful if it beats that.
- **Long/flat test.** Long the next bar while the composite score is +0.2 or more, otherwise in cash, paying the fees and slippage on each switch, against buy and hold on the same holdout.
- **Does adding indicators help?** Starting from none, each step adds the indicator that most improves the composite's *training* hit rate and reports the *holdout* hit rate of that set. If accuracy came from using more indicators, the holdout column would keep rising. On the bundled listings it usually peaks at one to three indicators and falls as the rest are added: most indicators read the same price moves, so extra ones add noise and fit the past. **Use the best holdout set** loads that set into the composite; choosing a set this way uses the holdout, so test it again on other listings, horizons or later data before trusting it.

- **Across all listings.** The same scoring pooled over every bundled listing that has open, high and low prices and at least 260 bars (`src/engine/marketStudy.js`, `indicatorEvidence`; built by `npm run market-study` after each price refresh into `market-history/evidence.json`). Calls and hits are added up across listings, on the last 35% of each history. The table gives each indicator's pooled holdout hit rate and its difference from always buying; the summary gives the hit rate of the best single indicator, the best set and all ten. Indicators are added in the order that most improves the pooled *training* hit rate. Oman's close-only listings are left out, and the count is stated. A pooled result within a point or two of the baseline means the rules describe the chart but do not predict direction on their own.

| Overlay | Definition |
| --- | --- |
| Volume profile | Volume of the visible bars spread evenly across each bar's high–low range in 48 price bins. POC is the busiest bin's midpoint; the value area is the 70% of volume around it. |
| Liquidity hunter | Pools of two or more swing highs (buy-side) or lows (sell-side) within a quarter of ATR(14). A pool is swept when a bar trades through it and closes back inside, and broken when a bar closes beyond it. The three untouched pools nearest price on each side are drawn. |
| Level reader | Swing highs and lows, the volume-profile POC and value-area edges, the prior week and month high and low, and round numbers, scored by touches, recency and type. The four strongest above and at or below the last close are listed. |
| SMC signals | Swings use a strict two-bar fractal, confirmed two bars later. A close beyond the last swing in the trend's direction is a break of structure (BOS); against it, a change of character (CHoCH). The order block is the last opposite candle before the break; fair-value gaps are three-bar gaps. Boxes end where price returns to them. |
| Confluence target zones | Levels from the level reader within half an ATR of each other merge into one zone; zones with two or more level types are shaded. |
| SMC targets | For the latest setup, the next untouched liquidity pool, open fair-value gap, order block and confluence zone in the trade's direction, nearest first. |
| HTF sweep + CISD | A weekly bar trades beyond the last weekly swing and closes back inside. Within 10 daily sessions, a daily close beyond the open of the run into the sweep confirms the change in state of delivery. Daily charts only. |

### Setup backtests

Three fixed-rule setups run on daily bars after fees and slippage (8 and 5 bps per turnover by default), one position per setup, all equity per trade:

- **HTF sweep + CISD:** enter at the next open after confirmation; stop beyond the sweep extreme.
- **BOS + order-block retest:** after a BOS, enter when price first trades back into its order block; stop beyond the block.
- **Liquidity sweep reversal:** after a pool is swept and the bar closes back inside, enter at the next open; stop beyond the sweep wick.

The target is the first SMC target at least 1R away, otherwise 2R. A stop that gaps fills at the open; the stop wins when stop and target fall inside the same bar; trades still open after 30 sessions exit at the close; stops tighter than a quarter of ATR are skipped. The table shows trades, win rate, average R, average trade return, compounded net return, maximum drawdown and profit factor for the holdout (the last 35% of sessions by default) or all trades. Select a setup to draw its trades on the chart.

The history fetch drops bad source prints: a close more than 40% from the last good close that returns within 20% of it inside five sessions.

## Market breadth

How many listings take part in a move (`src/engine/marketStudy.js`, `marketBreadth`; built by `npm run market-study` into `market-history/breadth.json`). One reading per session over the last 260 sessions, for the region and each market.

| Figure | Definition |
| --- | --- |
| Above 50-day average | Share of listings whose close is above their own 50-session simple average. The change beside it is against 21 sessions earlier. |
| Above 200-day average | The same against the 200-session average, over listings with 200 bars. |
| Advancers · decliners | Listings that closed up or down on the latest session. The chart is the running total of advancers minus decliners. |
| 52-week highs · lows | Listings closing above or below every close of the previous 252 sessions. The chart is the running total of highs minus lows. |
| Regime | Tried in order: **Broad advance** (60% or more above both averages), **Pullback in an uptrend** (60% or more above the 200-day, 40% or fewer above the 50-day), **Rebound in a downtrend** (40% or fewer above the 200-day, 60% or more above the 50-day), **Broad decline** (40% or fewer above both), otherwise **Mixed**. |

A listing counts from its latest close when that close is under a week old, so markets with different weekends stay comparable; advancers, decliners, highs and lows count only listings that traded that day. Every value uses bars up to that day only. Breadth covers the 49 bundled listings (the largest in each market), not every stock, and it describes participation: it is not a forecast.

## Explorers

| Tool | What to vary | How to read it |
| --- | --- | --- |
| Monte Carlo | Annual drift, volatility, horizon and path count | Leads with the share of paths that finish below 100. The fan shows the 5th, 25th, median, 75th and 95th percentiles, labelled at the right edge; the side histogram shows where paths finish, in red below the start. Hover for any month. Independent monthly lognormal shocks from an index of 100. |
| Efficient Frontier | Three asset return assumptions, common correlation, maximum weight and risk-free rate | Every feasible long-only mix in 1% steps. The headline is the selected mix's return at its volatility; the least-risk and best-Sharpe mixes are labelled, the dashed capital market line runs from the risk-free rate through the best-Sharpe mix, and the bar below shows the allocation. Risk is the square root of (w^{T}\Sigma w), return (w^{T}\mu). |
| Central Limit Theorem | Source distribution and observations per mean | Leads with the skew left after averaging n draws, against the skew of single draws (about 2 for the exponential, falling roughly as 2 / √n). The main panel compares √n × sample mean with the normal curve; the inset shows the source draws themselves. |
| Overfitting Visualizer | Number of trials and the training and holdout lengths | A slope chart joins each trial's training Sharpe to its holdout Sharpe. The training winner (gold) and the top-10% average (dashed) fall back toward zero, because every trial has zero true edge: selection picked luck. |
| Distribution Explorer | Normal, exponential, Student t with three degrees of freedom, and bimodal draws | All four are scaled to mean 0 and deviation 1. The headline compares the share beyond ±3σ with the normal's 0.27%, alongside ±2σ (normal 4.55%); draws beyond ±2σ are red. The chart shows ±4; the figures use every draw. |
| Regression Playground | True slope, noise, training share and a training outlier | OLS on the first block. The headline is the fitted slope against the true one (dashed line); holdout points are gold and the outlier is circled. Switch to residuals to see the training/holdout split. |

The allocation grid gives an approximate mean–variance frontier for the three assumptions shown. The backtest selection experiment illustrates one failure mode and does not estimate a formal probability of backtest overfitting. [Stanford mean–variance research](https://web.stanford.edu/~boyd/papers/pdf/rob_ef_sep.pdf) · [Bailey and López de Prado on selection bias](https://papers.ssrn.com/sol3/papers.cfm?abstract_id=2460551)

The distributions use a unit-scale reference for comparison. Ordinary least squares minimizes squared training residuals. [NIST Normal Distribution](https://www.itl.nist.gov/div898/handbook/eda/section3/eda3661.htm) · [OpenStax Central Limit Theorem](https://openstax.org/books/introductory-statistics-2e/pages/7-1-the-central-limit-theorem-for-sample-means) · [NIST Linear Least Squares](https://www.itl.nist.gov/div898/handbook/pmd/section1/pmd141.htm)

## GCC fund moves

Open **Quant Lab → GCC fund moves** for what the region's sovereign and state funds are doing: PIF, ADIA, Mubadala, ADQ,
QIA, KIA, the Investment Corporation of Dubai and the Oman Investment Authority. `src/engine/funds.js` reads them from the
headlines with plain rules:

- **Fund:** named in the headline, including informal names ("Saudi wealth fund", "Kuwait wealth fund"). A development fund
  or a government bond is not a fund move; the car maker Kia is not the Kuwait fund.
- **Direction:** Sell (sells, exits, sale of, new investors for), Raise (bonds, sukuk, loans), Buy (acquires, stake in,
  invests, backs), Partner (joint venture, partnership), Launch (sets up, new platform). Checked in that order.
- **One story:** reports of the same fund within 7 days merge when most words match, the stated AED size matches within 3%,
  or (same direction) they share a distinctive name such as Newcastle or xScale. Each move shows how many reports it has.
- **Status:** "Reported, not confirmed" if any report says seeks, plans, in talks, looking to or "report".
- **Where:** abroad if a foreign country or city is named, GCC if a GCC place is named outside the fund's own name,
  otherwise "not stated".
- **Size:** only where a headline states one, in AED at pegged rates; "biggest first" ranks stated sizes, then the number
  of reports. Nothing is estimated.
- **History:** three Google News searches cover the funds; fund headlines are kept for 90 days from 1 December 2026, so the
  record grows with every refresh. Each move also shows the portfolio sectors and Dubai listings it touches.

## Research and backtesting

- **Signals and timing.** A modeled return from bar (t-1) to (t) uses a signal calculated through (t-2), with a fill assumed at (t-1). The intraday model flattens across UTC day boundaries and charges exit turnover. The pair model uses a rolling z-score of the log price ratio and splits gross exposure evenly across opposing legs.
- **Costs.** Fees and slippage reduce each modeled return by turnover multiplied by the combined cost in basis points. Turnover measures target changes and excludes continuous rebalancing drift. The execution comparison uses a separate synthetic buy order and a square-root impact assumption.
- **Holdout.** The split preserves time order. Strategy Validation reports three sequential holdout blocks for the same fixed rule. Choosing a strategy after inspecting those blocks would make them part of research and call for fresh validation. [scikit-learn time-series validation](https://scikit-learn.org/stable/modules/generated/sklearn.model_selection.TimeSeriesSplit.html)
- **Risk and ratios.** Drawdown is measured from the running equity peak. VaR and expected shortfall use the empirical 5% downside tail per bar. Sharpe annualizes the mean excess return divided by its sample deviation. Sortino uses downside deviation over all bars. Calmar divides compound annualized return by maximum drawdown.
- **Options.** The bull call spread displays per-unit expiry payoff given the strikes and a net premium. It covers the payoff at expiration. Intraday mark-to-market, early exercise and option pricing require additional inputs.

## CSV import

Open **Strategy research → Data Quality** and choose a CSV of 60 to 5,000 rows and at most 1 MB. Use headers `Date,Close` with optional `CloseB,Volume`. Dates can be ISO dates or timezone-qualified ISO timestamps. Prices must be positive and volume nonnegative.

The Lab checks invalid rows, duplicates and order before enabling the imported dataset. It reports the typical interval and unusually long gaps. Inspect corporate actions, data coverage and trading calendars before interpreting a backtest. Choose the number of annual bars that matches the file.
