# Changelog

## 1.36.0 (2026-12-06): Four first issues

- **Memo as data.** `value-memo --json` prints the memo's figures as JSON: baseline, scenario, EBITDA bridge, lever ranking, NPV, IRR and payback, in AED millions. (#17)
- **Number keys open tabs.** 1 to 7 follow the tab bar, and do nothing while you type in a field or a dialog is open. (#18)
- **A second case study.** [A Dubai master developer](docs/case-study-real-estate.md) choosing between growth and cost, on the real-estate model. (#19)
- **Waterfall charts read aloud.** Every waterfall now carries a table for screen readers with the start, each step's change and running total, and the end. (#20)

## 1.35.1 (2026-12-05): Fixes from the first code scan

- **Fix:** a headline that repeats a word after "wins" (for example a feed item with a stuck title) could make the deal filter take exponentially long and freeze Live Market. The prize pattern now allows a fixed number of words and runs in linear time.
- **Fix:** headline clean-up removes tags until none is left and drops a tag left open at the end of a title; a real less-than sign is kept.
- The release check escapes every special character in the version it looks for, and the feed pause for Google News compares the host name exactly.

## 1.35.0 (2026-12-05): Market breadth, tested inputs and a faster first load

**New**

- **Market breadth** in the Quant Lab: for the region and each of the six GCC markets, the share of listings above their 50- and 200-day averages, advancers against decliners, new 52-week highs against lows, and a regime (Broad advance, Pullback in an uptrend, Rebound in a downtrend, Broad decline, Mixed) set by rules printed under the chart. Select a figure to draw its 260-session history. The Overview shows the regional reading as a sixth figure.
- **Indicator evidence across all listings.** The signal board now pools its scoring over the 40 listings with full price bars (142,000 daily bars): each indicator's holdout hit rate against always buying, and the hit rate at every indicator count, at 5, 10 and 20 bars. On the current data no indicator or set is more than two points from the baseline at 5 or 10 bars, and the page says so.
- **Scoreboard weights you can change.** Set the points for momentum, chart, deals, value plan and delivery under the table; they are rescaled to 100%, the scores and postures update at once, and your weights are kept in the browser. Reset restores the defaults.
- **The scoreboard's price inputs are tested.** A table under the formula scores the momentum and chart inputs 21 sessions ahead on held-out bars of 40 listings. Neither beats always buying on the current data (48.0% and 48.4% against 51.5%), so the score is a ranking of where to look, not a forecast.

**Faster**

- The first screen loads about half the script: 589 KB instead of 1,117 KB before compression (202 KB instead of 390 KB compressed). Each tab's code loads when it is first opened and is fetched in the background once the page is idle; the market snapshot is read as a data file in parallel with the code.
- The workbook checks now read the live market snapshot, not the copy built into the release.

**Tooling**

- `npm run smoke` opens the built site in a browser and runs the smoke tests, including a new one that opens every tab by link and by click at two widths. CI runs it before every deploy.
- `npm run market-study` rebuilds breadth and evidence from the price history; CI runs it after every price refresh.
- CodeQL code scanning runs on every push and weekly.
- Updated Vite to 8.4.1, the React plugin to 6.3.1 and Motion to 15.0.1.

## 1.34.0 (2026-12-04): Private GCC market-data connection

- Add an Argaam connection to Market Replay for licensed workspace editors. Select an exchange across all six GCC countries, including Abu Dhabi and Muscat, and fetch daily history without importing a file once the provider is configured.
- Validate the workspace editor link on the server and keep provider keys and licensed responses out of the public site. Show the latest available observation and price adjustment basis for each series.

## 1.33.1 (2026-12-04): Quant Lab recovers after an update

- **Fix:** a tab left open while a new version was released could not open the Quant Lab, because it asked for a code file the release had replaced (a blank page on versions before 1.32.0, a "could not be loaded" message since). The app now reloads itself once to pick up the current version and returns to the Quant Lab; if the file is still unavailable it shows the message instead of reloading again.

## 1.33.0 (2026-12-04): Overview in numbers, with a scoreboard

- **The Overview is rebuilt around figures and charts** in the app's own design language: a KPI strip that redraws the chart below it (marked portfolio value, largest market moves, Dubai property by year, value by business, plan delivery), seven stages as one figure and a status dot each, and next actions as one line with one button. The paragraphs are gone; detail is on hover and in the tab each item opens.
- **Scoreboard:** one 0–100 score and a posture (Accelerate, Build, Hold, Protect) per business from five measured inputs with stated weights: peer momentum scaled by its own volatility (Φ(z)), the ten-indicator chart composite, sized deal flow, value created against baseline EV, and 100-day delivery. An input that cannot be measured is left out and the weights rescaled; a plan behind its threshold caps the posture at Hold. The formula is printed under the table.
- The next-step footer on every tab is two pill buttons instead of a card.

## 1.32.0 (2026-12-04): Strategy overview, simpler navigation and a whole-code review

**New**

- **Overview tab, and the app opens on it.** One page reads the whole plan: what to do next, where each of seven stages stands (market, evidence, entry, value plan, 100-day execution, portfolio, chart timing) with live figures, and how the stages connect. The connections come from the data: a market signal reaches a business through the listed peer used to mark it, a deal through the sector its headline names, a value plan through its share of portfolio value and the state of its 100-day plan.
- **Quant Lab is its own tab** instead of a view inside Portfolio Lab, and it keeps your listing, timeframe, indicators and imported files while you visit other tabs.
- **Next step on every tab:** a link to the following stage and back to the overview. The logo also returns to the overview.
- **Checks link to their fix:** each group of checks opens the tab (and section) it is about.

**Easier to use**

- One name per page ("Live market"), plain-language chart layers ("Liquidity pools", "Smart-money structure (SMC)", "Weekly sweep + change in state of delivery (CISD)") with a glossary beside the setup rules, and "+10%" instead of "Play" on next best moves.
- The top tabs and folder tabs work with the arrow keys; clickable table rows work from the keyboard.
- The review calendar is built from today's date instead of being fixed on November 2026; Live Market says when the feed is offline and when it last answered.
- Market Entry's readiness and timeline cards follow the Business and Zone you choose.

**Fixed (from a review of the engine, interface, server and data scripts)**

- **Backtests:** the order-block retest test no longer drops trades by looking at the fill bar's own close, which had removed only losing trades and flattered the result. Signal-board training scores no longer use prices from the holdout period.
- **Deal and fund sizes:** "1,200 million" is read as 1,200, not 1.2. A bond or sukuk sale is a raise, raising a stake is a buy, unrelated fund stories that share a weekday or a Title Case word are no longer merged, and the pronoun "us" is not the United States.
- **Models:** the lever bridge always reconciles exactly; a new company's assets stop depreciating at the end of their life; DLD files over 150,000 rows no longer overflow.
- **Links and state:** lever values in a link are clamped to their range and unknown parameters dropped; opening the landing page no longer discards a scenario; a link pasted into an open tab is followed; a failed view shows a message instead of a blank app; a committee invitation survives a failed first connection; alert rules can be changed when the browser blocks storage.
- **Data refresh:** an unconfirmed jump on the latest Muscat session is held back instead of rescaling a listing's whole history; malformed prices and dates are rejected; a refresh that comes back unadjusted, shorter or truncated keeps the previous file; fetches time out, and files and catalog are written together so a slow upstream cannot block deploys. A feed with an invalid character code no longer drops the whole feed.
- **Server:** static files are confined through symlinks, a JSON body that is not an object returns 400, the policy forbids frames, and `npm start` listens on this computer only unless `HOST` is set.
- Also: headline alert words such as "e&" match, an empty price series no longer throws, a plan with an unlinked initiative re-imports from its own CSV, leap-day windows keep 28 February, and an EMA re-seeds after a gap.

## 1.31.0 (2026-12-04): Quant Lab built around charts and indicators

- **Charts & signals is now the first Quant Lab workspace** (it was one of the Explorers), and ⌘K opens listings there.
- **Ten indicators in five families:** price vs EMA 200, EMA 20/50, MACD 12/26/9, Supertrend 10/3 and ADX/DMI 14 (trend); RSI 14 and Stochastic 14/3 (momentum); Bollinger %B 20/2 (volatility); on-balance volume (volume); and SMC structure. EMA 20/50/200, Bollinger bands and Supertrend draw on the price chart, and the lower pane switches between RSI, MACD, Stochastic, ADX and OBV.
- **Signal board:** each indicator's reading and call on the latest bar, a composite from Strong buy to Strong sell that averages inside each family first (so five trend indicators cannot outvote the rest), and each call's hit rate 5, 10 or 20 bars later on held-out bars, beside an always-buy baseline and a long/flat test against buy and hold after costs. Composite buy and sell flips can be marked on the chart.
- **Does adding indicators help?** A table adds indicators one at a time by training accuracy and shows the holdout accuracy at each step, with one click to load the best set. On the bundled listings the holdout accuracy usually peaks at one to three indicators and falls as more are added, so the board shows the evidence instead of assuming that more indicators mean better calls.
- **Fix:** in Strategy research, opening Statistical Arbitrage on GCC data left that topic and later ones empty. Equity topics now use real GCC prices, and intraday, crypto and pair topics use the synthetic series they describe.
- README and guides rewritten around the new Quant Lab; the README's project tree, commands and data sources now include the GCC price history.

## 1.30.0 (2026-12-04): All six GCC markets in Quant Lab, no CSV needed

- **Oman joins the bundled history:** nine Muscat Stock Exchange listings (Bank Muscat, Sohar International, National Bank of Oman, Bank Dhofar, Omantel, Ooredoo Oman, OQ Gas Networks, OQ Exploration and Production, Asyad Shipping), daily closes since 2010 from the exchange's own data, refreshed every six hours with the other 40 listings. Quant Lab now covers 49 listings across the UAE, Saudi Arabia, Qatar, Kuwait, Bahrain and Oman.
- **Strategy research runs on real prices:** the research dataset defaults to GCC market history. Pick any of the 49 listings, choose the last 3, 5 or 10 years or the full history, and every strategy topic (equity, families, validation, risk, ratios, data quality and more) backtests on those sessions. Synthetic data and CSV import are still there.
- **Oman's prices are close-only and partly adjusted:** the exchange publishes no open, high or low, so Oman is in Market Replay and Strategy research but not in Charts. A move beyond the 10% daily price limit is treated as a split, bonus or rights issue and the history before it is rescaled; other cash dividends are not added. Each listing states its source and adjustment.
- ⌘K finds Omani listings and opens them in Market Replay.

## 1.29.0 (2026-12-02): Alert rules

- **Alert rules** on Live Market (new section 2): set conditions and the page checks them on every data refresh. Five kinds: a deal's stated size as a share of a portfolio sector's value; a market move over 1 day, 1 week or 1 month, in percent or in standard deviations, up, down or either way; a GCC fund move by fund and direction; the marked portfolio's change over a period; and words in the last 3 days of headlines. Each rule reads as one sentence, shows its current reading (for example "DEWA 1D −0.7%, 0.6σ"), and can be switched off or deleted. Five example rules load until you change them; rules stay in this browser.
- **Markers:** a firing rule puts an ALERT marker on the deals, market rows, headlines and the portfolio-marks section it points at, and on fund moves in the Quant Lab.
- **Standard deviations:** the log move divided by the daily volatility of the 60 trading days before it, scaled by the square root of the days. Markets with only monthly history say so instead of guessing.
- New engine module `alerts.js` (`evaluateAlerts`, `moveSigma`, `describeRule`, `validRule`, `alertTargets`) with 10 tests; the Live Market smoke test adds, switches off and deletes a rule.

## 1.28.1 (2026-12-01): GCC fund moves redesigned

- **Layout:** the fund-moves view now follows the Quant Lab study layout: the answer first (number of moves, busiest fund, largest stated size), a row of figures (buys, sells, raises, reported-only, stated size), one control strip with the eight funds as compact tiles plus direction filters and sort, the list at full width, and the rules folded under "How moves are read". The tall side panel, its four-line wrapped names and the floating rules strip are gone.
- **Workspace switcher:** the Quant Lab switcher was a three-column grid, so the fourth option wrapped under the others and overlapped the heading. It is now four columns (two by two on phones).
- **One story:** fund headlines that start with their subject ("Newcastle owners PIF…") now merge with the other reports of the same story; the Kuwait fund's xScale and Equinix data-centre reports are one move.

## 1.28.0 (2026-12-01): GCC fund moves in the Quant Lab

- **GCC fund moves:** a new Quant Lab workspace for PIF, ADIA, Mubadala, ADQ, QIA, KIA, the Investment Corporation of Dubai and the Oman Investment Authority. Each move shows the fund, the direction (buy, sell, raise, partner, launch), whether it is announced or only reported, where the target is, the size in AED where the headline states one, the number of reports, and the portfolio sectors and Dubai listings it touches. Sort biggest or latest first; filter by direction or by fund. A side panel counts each fund's moves, buys, sells and stated sizes. The rules are written out under the list.
- **Sources:** three Google News searches for the funds (37 sources in all). Fund headlines are kept for 90 days, so the history grows with each refresh.
- **Deal flow:** the same story told in different words now merges when the headlines share a distinctive name (the Newcastle United stake sale was three entries, now one with its report count). Ports and airports now map to the urban-services sector.
- New engine module `funds.js` (`fundMoves`, `fundSummary`, `fundOf`, `fundAction`) with tests; the Quant Lab smoke test opens the new workspace and checks the fund filter.

## 1.27.1 (2026-12-01): Charts follow the light and dark theme

- Quant Lab Charts, the studies (Monte Carlo, CLT, overfitting, frontier, distribution, regression) and the explorer charts used a dark chart palette in both themes. They now have a light set (white panel, near-black text, green and red candles, amber signals) and keep the dark night-desk set in dark mode. Switching theme repaints the canvas chart at once, without a reload.
- The theme test now checks both sets: light background in light mode, dark in dark, text at WCAG AA (4.5:1) and candles and signals at 3:1 on their own background.

## 1.27.0 (2026-12-01): No empty space on Value Plan, Portfolio Lab and Market Entry

Cards that share a row with a taller neighbour no longer leave a blank block; the space now carries content or the chart.

- **Value Plan:** the five-year value path grows to the height of its row; the sensitivity rows spread down the card instead of stopping half way.
- **Portfolio Lab:** with no intercompany flows entered, the card previews the typical set: the four flows, the revenue bridge, and the sum (AED 10.35bn − AED 240m = AED 10.11bn). The new company Assumptions card ends with **What moves the IRR**: revenue, gross margin, cost per head, fit-out and exit multiple each moved −10% and +10%, widest swing first.
- **Market Entry:** each set-up step ends with where it sits (step, documents ticked, time back to back so far) and the next three steps, clickable; the step list is tighter. The corporate tax card has a calculator with the sum written out (9% × (profit − AED 375,000)). The regulator table lists what each regulator covers, with the selected zone highlighted.
- New engine functions `corporateTax` and `newcoIrrSensitivity`, with tests.

## 1.26.0 (2026-12-01): Portfolio marked to market, and what changed since your last visit

- **Portfolio, marked to market:** each of the six modelled businesses now moves with listed Dubai companies in the same line of business: real estate with Emaar Development; hospitality, leisure and retail with Emaar Properties (its hotels, Dubai Mall attractions and the former Emaar Malls); urban services with the average of DEWA and Salik; community management with the MSCI UAE fund, as there is no listed peer. Pick 1 day, 1 week, 1 month or 3 months. The rule, a worked example, a check that the sector changes add up, and the limits are shown under the table. It is a new Live Market section and a new **Marked to market** measure in Portfolio Lab; a click on a sector opens its value plan.
- **One live feed for the whole app:** the live price feed now sits at the top of the app, so the Live Market page and Portfolio Lab move together when a refresh lands, without a reload.
- **Since your last visit:** a strip at the top of Live Market lists the deals that are new since your last visit, the markets that moved most, and how much the portfolio's marked value changed (each sector's peer move between the two visits, applied to its modelled value). It is kept only in your browser; reloading keeps the same comparison point for the session, and **Mark as seen** resets it.
- New engine module `marks.js` (`marketMarks`, `visitSnapshot`, `sinceLastVisit`) with tests; the Live Market smoke test now checks that a new Emaar price moves the marked portfolio.

## 1.25.1 (2026-12-01): Chart switching fix

- Switching the Charts market or tool quickly could throw a page error: React detaches element refs on unmount before its effect cleanups cancel a pending animation frame, so a frame could run against a removed chart. Every canvas frame and the crosshair now stop if their elements are gone. The Quant Lab smoke test switches market 15 times in a row to catch it (it failed 2 of 3 runs before the fix and passes after).

## 1.25.0 (2026-12-01): Live data and deal flow

- **Near-live refresh:** prices and headlines now refresh every 15 minutes during GCC trading hours (05:00–12:59 UTC, Sunday to Friday) and every 6 hours otherwise. Each refresh publishes `live/pulse.json`; an open Live Market page re-reads it every minute and when the tab comes back into view, updates every figure, and flashes the prices that moved (green up, red down). Quotes stay delayed and every figure keeps its "as of" time; nothing is simulated.
- **Deal flow:** a new Live Market section reads GCC deals out of the headlines (M&A, IPOs and listings, bonds, sukuk and loans, awarded contracts, project launches, results), converts stated amounts to AED at pegged rates, merges rewordings and the same deal stated in two currencies, and ties each deal to the portfolio sectors and tracked listings it names: share of portfolio EV, deal size against the sector's value, and the listing's 1-day and 1-month move. A side panel shows where the deals land by sector and filters the list. Five Google News deal searches were added to the sources.
- New engine module `deals.js` and `changedMarkets` in the pulse engine; new `scripts/smoke-pulse.mjs` proves an open page picks up a newer snapshot without a reload.

## 1.24.0 (2026-12-01): Connected Market Tracker, no dead space

- **Market Tracker:** the four headline widgets are one **Market overview** card (recorded value, transactions, active investors, current period), each with its change against the year before and a small bar series.
- **One selected year moves the tab:** picking a pair in the **variance bridge**, or a year in the transaction chart, switches the overview, the chart and the scenario lens to that year. Picking a figure in the overview charts it below.
- **Transparent models:** the bridge shows its arithmetic (average ticket, volume effect, price and mix effect, and a check that they add up); the overview shows how the average ticket is computed; the scenario comparison shows how each working case is built from the published figures.
- **Space:** Quant Lab studies run full width with their controls in one strip above the chart, instead of a side column that left empty space below. The review calendar lists the month's agenda beside the grid. The scenario comparison is shown directly instead of behind a cover.

## 1.23.0 (2026-12-01): Every Quant Lab chart redrawn

- **Efficient Frontier**, **Distribution Explorer** and **Regression Playground** are now studies like Monte Carlo, CLT and Overfitting: the answer first, then one chart for it.
  - Frontier: your mix's return and volatility as the headline; least-risk and best-Sharpe mixes labelled on the curve; capital market line from the risk-free rate; the allocation as a split bar.
  - Distribution: headline share beyond ±3σ against the normal's 0.27%, with ±2σ alongside, and tail draws shaded red. Skew is only quoted for the skewed source (t with 3 df has none).
  - Regression: fitted slope against the true slope, the true line dashed, training and holdout points, the outlier circled; residual view keeps the training/holdout split.
- The shared chart behind **Market Replay** and all **17 research topics** now uses round axis steps, calendar ticks for dates (Jan 22, Jan 24…), the page typeface with tabular figures, and short line keys instead of dots. Quant Lab numbers no longer switch to a monospace face.

## 1.22.0 (2026-12-01): Explorer studies redesigned

- **Monte Carlo**, **Central Limit Theorem** and **Overfitting Visualizer** are rebuilt as studies: each opens with its answer as a large figure and one sentence, then a chart drawn for that question. Axes use round steps (50, 100, 150… instead of 54.55, 96.07…), labels sit on the data instead of in legends, and every number uses one typeface with tabular figures.
- Monte Carlo: percentile fan labelled at the right edge, a hover read-out for any month, and a side histogram of where paths finish, red below the start, so the loss share is visible as a shape.
- Central Limit Theorem: the averages sit beside the single draws they come from, and the headline reports how much skew is left after averaging (new `skewness` in the engine).
- Overfitting: a slope chart from training Sharpe to holdout Sharpe for every trial; the winner and the top-10% average fall back toward zero.

## 1.21.1 (2026-12-01): Chart polish

- Scrolling the page over a chart no longer zooms it: click the chart first, then scroll to zoom. Trackpad pinch always zooms, and on touch screens a vertical swipe scrolls the page.
- The RSI pane divider is keyboard-accessible: focus it and use the arrow keys, Page Up/Down, Home and End; screen readers announce its size.
- Charts redraw sharply when the window moves to a screen with a different pixel density; hovering no longer reallocates the canvas on every move; switching timeframe no longer flashes an empty frame.
- Backtests: when price gaps straight through a resting order-block entry, the trade is now counted as filled at the open and stopped at once (costs lost) instead of being skipped.
- Price history: a bad first print is dropped, and a high or low more than 40% outside the candle body is cut back to the body. Missing adjusted closes now use the neighbouring adjustment across the bundled files.
- Repository: `node_modules` is ignored even as a symlink (1.21.0 had committed one by mistake).

## 1.21.0 (2026-12-01): Search everywhere

- **⌘K / Ctrl+K** (or **/**) opens a command palette from any tab: type to jump to a tab, Portfolio Lab view, Quant Lab workspace, explorer, research topic, or any of the 40 GCC listings, which opens straight on its chart. A Search button in the header does the same.
- The **Listing** box in Charts and Market Replay is now searchable across every market: type a symbol, company, sector or country ("tel", "rajhi", "kuwait bank"); picking a listing elsewhere switches the market. Arrow keys, Enter and Escape work as in a native list, and screen readers follow the highlighted option.
- Both price-CSV imports (Market Replay and Data Quality) accept a dropped file. Anything that is not a .csv is refused before it is read.
- Patterns adapted, not installed: the combobox and listbox model from Adobe React Aria (Apache-2.0), the command-palette layout from BoardUI's free MIT components and the drop-zone behaviour from Uppy (MIT). No new dependencies.

## 1.20.0 (2026-12-01): Charts

- New **Charts** explorer, first in Quant Lab Explorers: canvas candles with volume on all 40 bundled GCC listings (UAE first), daily, weekly or monthly, with scroll/pinch zoom, drag pan, keyboard control and a crosshair readout, on the Night desk chart panel.
- Overlays: volume profile with POC and value area, liquidity hunter (buy- and sell-side pools, sweeps), level reader, RSI 14 in a resizable pane, SMC structure (BOS, CHoCH, order blocks, fair-value gaps), confluence target zones, SMC targets and HTF sweep + CISD. Every overlay uses only bars up to the one it marks.
- Setup backtests for HTF sweep + CISD, BOS + order-block retest and liquidity sweep reversal after fees and slippage, with holdout and all-trade statistics and trades drawn on the chart. Stops that gap fill at the open.
- The GCC history now carries adjusted open, high, low, close and volume (a day missing its adjusted close keeps the neighbouring adjustment), and drops bad source prints (for example one-day 10x Qatar bank prices in 2011 and Mabanee at 0.0005 KWD in 2017).
- The other Explorers charts adopt the Night desk chart panel.

## 1.19.0 (2026-12-01): Live GCC history in Quant Lab, UAE first

- Market Replay now backtests 40 listings across the UAE (Dubai Financial Market), Saudi Arabia, Qatar, Kuwait and Bahrain with daily closes from 2010 to the latest session, no CSV needed. A new Market picker opens on the UAE (Emaar).
- `npm run gcc-history` (scripts/fetch-gcc-history.mjs) refreshes the archive from Yahoo Finance's daily chart history in CI every six hours, converts Boursa Kuwait fils to dinars, and keeps the last good file for any listing that fails. It replaces the fixed 2020 Saudi snapshot and its Kaggle builder. Oman and Abu Dhabi listings still use CSV import.
- Quant Lab design brought back to the app's paper style: no gradient bands or tinted chart panels, no blue underlines or left accent bars, no diamond marker; plain black pills for every selected tab and open charts with hairline gridlines.

## 1.18.2 (2026-12-01): Native dialog drawer and announced slider values

- The workbook checks drawer is now a native modal `<dialog>`: focus stays inside while it is open, the page behind is inert, Escape and a backdrop click close it, and focus returns to the Checks button.
- Lever and new-company sliders expose `aria-valuetext`, so screen readers announce "1,800 units" or "AED 1,850" instead of a bare number (Chrome modern-web-guidance: html, slider).

## 1.18.1 (2026-12-01): Theme follows the system

- With no explicit choice the app now follows the operating-system light/dark setting, including when it changes while the app is open. Choosing the opposite theme stores an override; choosing the system's theme again clears it.
- Root color-scheme is now `light dark` with a `color-scheme` meta tag, so pages render in the right scheme before the app script runs (Chrome modern-web-guidance: dark-mode-toggle).
## 1.18.0 (2026-12-01): GCC equity Market Replay

- Backtest 18 archived Saudi Exchange stocks and compare buy-and-hold, momentum, mean reversion and an optional two-stock spread on common trading dates.
- Import newer daily closes or adjusted closes from any GCC market directly in your browser.
- Explore full-window and holdout equity, drawdown, fees and slippage, and inspect individual trading sessions from the redesigned Quant Lab.

## 1.17.0 (2026-12-01): Quant Lab and strategy research

- Add six interactive tools for Monte Carlo, the efficient frontier, the central limit theorem, overfitting, distributions, and regression.
- Add 17 research dashboards for strategy design, validation, data quality, execution, position management, and risk.
- Compare gross and net backtest results with explicit timing, costs, and a chronological holdout. Import a price CSV locally and inspect its data quality before using it.

## 1.16.2 (2026-12-01): Link previews

- Add Open Graph and Twitter card tags with a 1200x630 preview image, so links shared on LinkedIn, X and Slack show the app instead of a blank card.
## 1.16.1 (2026-12-01): Worked case study

- Add docs/case-study.md: the hospitality model end to end, comparing Peak season push, Margin discipline and Softer market on EBITDA, value created, NPV, IRR, payback and scorecard trade-offs, with a staged recommendation. Every figure is reproducible with bin/value-memo.js.

## 1.16.0 (2026-12-01): Committee voting deadlines and alerts

- Set or change a voting deadline in Dubai time and choose how early to remind members who still need to vote.
- Voting closes at the deadline while submissions stay sealed. The chair receives an inbox alert when all active members have voted or the deadline passes.
- Members receive an inbox alert when the chair records the final decision. Scheduled alerts are queued while the Lab is closed.

## 1.15.0 (2026-12-01): Private committee votes and shared case decisions

- Invite named members to vote and leave comments on shared cases. Each member can update their own sealed vote before discussion.
- Open discussion using the chair link to reveal the named submissions to committee members and close voting.
- Record the final outcome, rationale, conditions and follow-up date. Shared case report exports include the recorded decision.

## 1.14.1 (2026-12-01): Move to React 19 and Vite 8

- Upgrade react and react-dom to 19.3, vite to 8.4 and @vitejs/plugin-react to 6.3 together, replacing four separate Dependabot updates that could not build on their own.
- Tests, data pulse, skill lint, CLI memo and production build all pass; the app renders with no console errors.

## 1.14.0 (2026-12-01): Share saved portfolio cases across devices

- Publish existing browser-saved cases or save new cases directly to a private committee workspace.
- Give committee members a view-only link to the shared case comparisons and exports. Editors can publish and delete shared cases and revoke old viewer links.
- Browser-only cases stay available in their original library. Removing a shared case leaves its browser copy available.


## 1.13.0 (2026-12-01): Saved portfolio cases and committee comparison

- Save and reopen named cases with operating assumptions, portfolio plays and a GCC allocation proposal. The recorded results stay fixed while you work on another case.
- Compare portfolio value, play cash and stress side by side. Change the baseline or apply the same allocation choice to all selected cases.
- Export a printable committee report and a JSON record of the selected cases, full assumptions and model results.

## 1.12.0 (2026-12-01): Portfolio Lab risk and valuation workspace

- Compare enterprise value and cash by play, preview assumptions before including a play and pin a reference to measure changes.
- Trace changes from baseline to scenario enterprise value in the value bridge.
- Compare allocation risk and return, review limit headroom and drill down into factor contributions across up to 20 stress scenarios.
- Open the risk and stress views by link and reach all five main tabs at phone widths.

## 1.11.0 (2026-12-01): GCC investment review and a full-width Live Impact overview

- Live Impact leads Portfolio Lab with a full-width value and cash overview, quick play toggles and the waterfall.
- Portfolio Lab adds GCC investment stress tests for Hold, Pilot and Full. Compare expected return, probability stress, tail loss, liquidity, concentration, correlation and break-even.
- Collect independent committee assessments before opening discussion. Export the decision, conditions, revisions and dissent with the model results.

## 1.10.1 (2026-11-26): Agent guide, skills, ship-check and papercuts

- **AGENTS.md:** a short guide for any contributor or coding agent: stack, commands, the release rule, security constraints and the one-palette design rule, plus two always-on rules (run ship-check before pushing; log papercuts).
- **Skills** in `.agents/skills/`, each with a `spec.md` and a `SKILL.md`:
  - `release`: version bump, changelog, README counts, screenshots and GIF, ship-check, commit, push, CI and the live-site check;
  - `add-tab-feature`: engine module, golden tests, workbook checks, Dots view, share link, screenshot and docs.
- **`npm run ship-check`:** one pass/fail line each for tests, dependency audit, build with its CSP tag, package and lock versions, the changelog entry, the README test count against the runner, every README image, the skill lint and commit hygiene on unpushed commits. `--fast` skips the audit and the build.
- **`npm run lint:skills`:** ten pass/fail rules for skill folders, run in CI.
- **`npm run papercut`:** logs friction (tried, expected, happened, suggested fix) to a local, uncommitted file; `--summary` groups it by area.
- 111 tests (new: golden cases for the ship-check functions, a passing fixture and a failing fixture for every linter rule, the papercut log).

## 1.10.0 (2026-11-26): 100-day value-creation tracker

- **Value Plan, section 8:** a 100-day tracker turns the selected levers into an execution plan.
  - **Initiatives:** each one has a linked lever, an owner, start and due dates, Day 30/60/100 milestones and a status (Not started, On track, At risk, Late, Done).
  - **Planned EBITDA** comes from the lever's run rate in the business case at the plan's targets, ramped from each start date. It is never retyped.
  - **Realised EBITDA** is entered as actuals for each closed month.
- **Views:**
  - an initiative register;
  - a 100-day timeline with milestones and the report date;
  - a planned-vs-realised EBITDA bridge on the shared waterfall;
  - risks to the plan: late milestones, past-due work, and initiatives below a 70%, 80% or 90% threshold.
- **Storage:**
  - plans are saved in the browser, one per business;
  - CSV export and import, with formula-safe cells and full validation;
  - a clearly labelled example plan built on the illustrative integrated urban services model.
- **Workbook checks:** 10 new checks per plan, plus one that compares the plan's targets with the Value Plan levers when they are on screen.
  - Hard checks: every initiative is linked to a lever, dates and milestones are in order, planned impact equals the model, realised never exceeds plan without a recorded explanation, and the bridge reconciles.
  - Watch items: actuals only for closed months, an owner for every initiative, every planned lever covered, and a status that agrees with the dates.
- `#tab=tracker` opens the tracker section.
- 87 tests (new: planned-impact derivation, ramp phasing, risks, checks, CSV round trip and injection safety, stored-plan validation).

## 1.9.0 (2026-11-24): One palette, merged widgets, live plays

- **One palette** in light and dark mode:
  - Cloudy White `#F0F0F0` canvas, Galactic Violet `#105BFF` accent and Bubblegum `#FE8500` touches;
  - the old dark-mode rules that turned Market Tracker and Market Entry widgets navy are removed.
- **Merged widgets:**
  - Market Entry opens with one compact overview: profile, requirements, regulator, readiness, timeline and fees;
  - Market Tracker's four headline widgets share one row.
- **Portfolio plays:** a live-impact panel sits beside the cards. Its waterfall and figures redraw as plays are switched on or their sliders move.
- React Bits effects (dot grid headers, rolling KPI figures, spotlight cards, click sparks), vendored with their licence.
- **Market Entry set-up guide:**
  - where to set up, by business type;
  - every step per route, with platform, documents, cost, time and bottleneck;
  - a timeline, the memorandum of association, and VAT and corporate tax.

## 1.8.0 (2026-11-24): Variance, controls and new-company cases

- **Variance bridges on every tab**, drawn as waterfall charts:
  - **Market Tracker:** volume vs price, year on year.
  - **Market Entry:** cash before the first client.
  - **Value Plan:** EBITDA by lever or by P&L line.
  - **Portfolio Lab:** portfolio value and consolidated revenue.
  - **New company case:** EBITDA to free cash flow.
- **KPIs to watch** with thresholds and status (Value Plan and Live Market).
- **Rolling 12 months** of EBITDA as initiatives ramp.
- **Assumption sensitivity summary** for the selected business, at ±5%, ±10% or ±20%.
- **Intercompany elimination helper** with balance checks.
- **Logic checker and missing-data finder:** about 75 checks across every tab behind a Checks button.
- **New company case:** a capex and opex calculator with five editable templates.
- **Live Market:** the duplicated signal cards are replaced by one expandable signal register, and the side list became the KPI watchlist.
- 61 tests (new: bridge reconciliation, rolling 12 months, eliminations, sensitivity, new-company plan, workbook checks).

## 1.7.0 (2026-11-24): One design, five tabs

- **New visual system ("Dots"):**
  - a soft grey canvas with white rounded cards;
  - dot-matrix charts;
  - black-pill navigation and folder tabs;
  - one warm accent, in light and dark themes.

  Every tab uses the same shell, page header and numbered sections, so the design holds as you move between them.
- **Value Plan replaces four tabs:** Simulator, Balanced Scorecard, Business Case and Board Memo are now one document in five sections.
  - **Scorecard:** dot rings per perspective and KPI bars against target.
  - **Business case:** dotted yearly columns and a cumulative cash curve.
  - **Board memo:** a one-page decision showing the verdict, value by initiative, risks and decisions requested. The text memo is still one click away and downloadable.
  - **Old links:** `#tab=simulator`, `scorecard`, `case` and `memo` open the matching section.
- **Live Market:**
  - a headline chart you can switch between Brent, MSCI UAE, S&P 500, US 10-year yield, gold and VIX, with hover read-outs;
  - market groups under folder tabs; click a row to chart it.
- **Portfolio Lab:**
  - a dot composition of portfolio value; hover a business to isolate it, click to open its plan;
  - switchable views: composition, bridge, operating value and plays;
  - live play cards;
  - a swarm cursor, off for reduced motion and touch screens.
- Market Tracker and Market Entry widgets were moved onto the same surface, and their bars redrawn as dots.
- 54 tests (new: shared board-verdict logic).

## 1.6.0 (2026-11-24): UAE Market Entry

- **New tab, Market Entry:** a step-by-step UAE entry roadmap for any business, with a full virtual-asset track benchmarked on VARA.
  - **Entry profile:** business model and zone route to the right regulator (VARA, DFSA, FSRA, SCA) and flag traps such as custody needing its own entity.
  - **Company setup, product import and a self-custody licence map,** each step with a checklist saved in the browser.
  - **VARA licensing:** the two stages, what to file, what is allowed before the licence, and when fees fall due.
  - **Capital and fee calculator** across the eight VARA activities, with the licensed-custodian discount.
  - **Compliance, pitfalls and cited sources,** including the 2024 marketing rules and the Central Bank law of 2025.
- 53 tests (new: capital and fee maths, regulator routing, source integrity).

## 1.5.0 (2026-11-24): Integrated market decision workspace

- Integrated the live Market Pulse, source-health monitoring and browser-local decision journal into the market-first dashboard.
- Removed company-specific branding, benchmark datasets, organisation profiles and the company-specific opportunity screen.
- Removed XP, levels and mission counters from the visible product shell.
- Preserved the dark theme, responsive market tracker, scenario deck, SOP, local DLD import lab and neutral Portfolio Lab.
- Unified source-recency warnings, documentation and deployment assets around independent market analysis.

## 1.2.0 (2026-11-23): Market Tracker edition

- Repositioned the product as the **Dubai Real Estate Market Tracker** and made the market view the default landing experience.
- Removed organization-specific branding, company profiles, benchmark datasets and operating labels.
- Added a neutral **Portfolio Lab** that preserves the sum-of-the-parts and value-play tools without representing a named company.
- Clarified official-data snapshot dates, source links, local DLD CSV ingestion and illustrative-model limitations across the UI and documentation.

## 1.1.0 (2026-11-23): Portfolio and market expansion

- Added an official-data Dubai real-estate market tracker with annual flows, current periods, top communities and sourced market signals.
- Added DLD Transactions CSV ingestion for monthly deal flow, price momentum, off-plan share and top projects.
- Added portfolio sum-of-the-parts analysis and seven transparent value-creation play models.

## 1.0.0

- Initial six-sector EBITDA value-lever simulator, sensitivity analysis, Balanced Scorecard, business case, board memo, CLI and local API.
