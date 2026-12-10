# Value Lever — Dubai Market & Value Tracker

**A workspace for deciding where to invest or build a business in Dubai, and which operating levers are worth pulling once you do. Every figure links to its source or its formula.**

[![CI](https://github.com/Pemalahmad/ebitda-value-lever-simulator/actions/workflows/ci.yml/badge.svg)](https://github.com/Pemalahmad/ebitda-value-lever-simulator/actions/workflows/ci.yml)
![License](https://img.shields.io/badge/license-MIT-blue)

**[▶ Open the live app](https://pemalahmad.github.io/ebitda-value-lever-simulator/)** · **[Read a worked case study](docs/case-study.md)**: which value plan a Dubai hotel portfolio should back, and why. · **[Second case: a master developer](docs/case-study-real-estate.md)**

![Demo](docs/demo.gif)

## Why I built this

In my day job I review where a business should put its effort next, and the numbers usually arrive as a slide with no way to check them. I wanted the opposite: a model where you can move an assumption and watch it flow through the P&L to EBITDA, next to the official market data that should be shaping that assumption in the first place. Dubai is where I live and work, so it starts there.

It began as a small EBITDA lever simulator and grew into the market, entry and portfolio tabs because each plan kept raising the same question: compared with what is actually happening in the market?

---

## Contents

1. [What it does](#what-it-does)
2. [The seven tabs](#the-seven-tabs)
3. [Analysis toolkit](#analysis-toolkit)
4. [Data and sources](#data-and-sources)
5. [Quick start](#quick-start)
6. [Share links, CLI and API](#share-links-cli-and-api)
7. [How it is built](#how-it-is-built)
8. [Method and limitations](#method-and-limitations)

---

## What it does

An investment or strategy team in Dubai builds a decision in stages. The app opens on an **Overview** that shows every stage at once; each other tab does the work for one stage.

| Tab | The question it answers | Key tools |
|---|---|---|
| **Overview** | Where does the whole plan stand, and what should I do next? | KPI strip with a chart (including GCC market breadth), seven stages as one figure each, a scoreboard with one score and posture per business and weights you can change, next actions |
| **Live Market** | What moved, and does it matter for a Dubai portfolio? | Headline chart, KPIs to watch with triggers, signal register, markets, shipping chokepoints, local news by theme, decision journal |
| **Market Tracker** | How is Dubai real estate actually performing? | Official DLD value, volume and investors, volume-vs-price variance bridge, community ledger, scenario deck, DLD import lab |
| **Market Entry** | What does it take to enter the UAE? | Regulator routing, company set-up procedure, VARA licensing stages, capital and fee calculator, cash-before-launch waterfall |
| **Value Plan** | What is a business worth if we pull these levers? | EBITDA variance bridge, KPIs to watch, rolling 12 months, assumption sensitivity, balanced scorecard, business case, board memo, 100-day value-creation tracker |
| **Portfolio Lab** | What drives value, and how does a proposed allocation hold up under stress? | Value and cash comparison, risk and return plot, scenario matrix, decision brief and evidence register, committee workflow |
| **Quant Lab** | What are the listed peers' charts and indicators saying? | GCC charts with ten indicators, a signal board that tests them on one listing and across all of them, market breadth for six markets, strategy backtests, fund moves |

In **Portfolio Lab → Decision brief**, lead with the answer, record the question and decision owner, then rank hypotheses by impact and ability to influence. Link supporting figures to their source and location. The brief reads the GCC allocation model directly and flags missing evidence. Export a committee PowerPoint with editable charts and a companion Excel workbook. Figure IDs tie each model metric and chart point to its source and method. Markdown and CSV exports are also available. Working drafts are kept in the browser for the named proposal, market and assumptions date. Save a shared case with the brief enabled, or attach a brief to a published case after loading its assumptions. Committee members can open the saved snapshot and download the same stored PowerPoint and Excel files. The chair can use a saved version as a working draft, then publish a revision from the latest version. Previous briefs and their files remain in the version selector. Active committee members get an inbox notice that opens the published version. Select **Compare versions** to review the proposed answer, case model figures and evidence sources side by side. The workflow draws on [hire-your-mck](https://github.com/brianlee0113/hire-your-mck).

Every tab ends with a **Next step** link to the following stage and a way back to the Overview. Number keys **1** to **7** open the tabs in order, and **⌘K** or **/** searches everything. A **Checks** button in the top bar runs 90 consistency checks across the tabs and lists the data that is still missing; each group of checks links to the tab that fixes it. Press ⌘K (Ctrl+K) to jump anywhere.

## The seven tabs

### Overview

The landing page, read in numbers.

- **KPI strip with a chart:** portfolio value and its marked change, market signals, Dubai property value, the value plan and 100-day delivery. Pick a KPI to redraw the chart below it.
- **Seven stages:** one figure and a status dot each, in the order a decision is built. Select a stage to open it.
- **Scoreboard:** one 0–100 score and a posture (Accelerate, Build, Hold, Protect) per business, from five measured inputs:

  | Input | Measured as | Weight |
  |---|---|---|
  | Momentum | Listed peer's 21-session move, scaled by its own volatility: Φ(z) | 25 |
  | Chart | Composite of ten indicators on the peer, −1 to +1 | 20 |
  | Deals | Sized GCC deals naming the sector in 14 days | 15 |
  | Value plan | Value created ÷ baseline EV, full at 25% | 20 |
  | Delivery | Realised ÷ planned impact of the 100-day plan | 20 |

  Score = 100 × Σ wᵢsᵢ ÷ Σ wᵢ over the inputs that can be measured. A plan behind its threshold caps the posture at Hold. Weights are stated assumptions that you can change under the table (kept in your browser); [the method](docs/methodology.md#strategy-scoreboard) has every formula.
- **The price inputs are tested, and the result is shown.** Under the table, the momentum and chart inputs are scored 21 sessions ahead on held-out bars of 40 GCC listings, against always buying. On the current data neither beats that baseline (48.0% and 48.4% against 51.5% on 4 December 2026), so the score ranks where to look; it does not forecast direction.
- **Next:** the stages that need work, each with one button.

![Strategy overview: KPI strip and chart, seven stages and the scoreboard](docs/screenshot-overview.png)

### Live Market

Refreshed every 15 minutes during GCC trading hours (every six hours otherwise) from 37 sources: delayed prices, local and maritime news, and GCC deal searches. An open page picks up each refresh within a minute and flashes the prices that moved.

- **Since your last visit:** new deals, the biggest market moves and the change in the marked portfolio since you last opened the page (kept only in your browser).
- **Portfolio, marked to market:** the six modelled businesses moved with their listed Dubai peers (Emaar Development, Emaar Properties, DEWA, Salik, MSCI UAE) over 1 day to 3 months, with the rule and a worked example shown.
- **Alert rules:** conditions you set (a deal of 5% or more of a sector, DEWA moving 2σ in a day, any GCC fund selling, the marked portfolio moving 5% in a month, words in the headlines), each showing its current reading; firing rules mark the deals, fund moves, markets and headlines they point at. Kept in your browser.
- **Deal flow:** GCC deals read from the headlines (M&A, listings, financing, contracts, launches), sized in AED and tied to the portfolio sectors and listings they touch.

- **Headline chart:** switch between Brent, MSCI UAE, S&P 500, US 10-year yield, gold and VIX; hover for the exact value and date.
- **KPIs to watch:** every signal threshold, how close each market is to it, and its status. Upside moves in UAE equities show as a tailwind, not a breach.
- **Signal register:** each signal past its threshold, listed once. Open a row for the headlines behind it.
- **Markets** by group under folder tabs, **shipping chokepoints** (Hormuz, Red Sea, Suez), **country movement**, and **news by theme**: resilience, security, economy, resources, infrastructure and society.
- **Decision journal:** record the thesis, what would change your mind and a review date. Market levels are saved with each note.

![Live Market](docs/screenshot-pulse.png)

### Market Tracker

Official DLD and Dubai Media Office figures, each linked to its source.

- **Headline figures:** annual value, transactions and investors, and the current reporting period.
- **Variance bridge:** how much of each year's change came from more deals and how much from a higher average ticket. In 2025, 96% of the AED 156bn growth came from volume.
- **History chart, community ledger, release calendar, scenario deck and before/after comparison.**
- **DLD import lab:** validates and aggregates a Transactions CSV in the browser, without uploading it.

![Market Tracker](docs/screenshot-market.png)

### Market Entry

A step-by-step UAE entry roadmap for any business, with a full track for virtual-asset (crypto) firms benchmarked on Dubai's VARA and its ADGM and DIFC equivalents.

- **Where to set up:** pick what you are launching (crypto, small office, trading, tech, fintech, onshore retail, holding, industrial). The three best locations come ranked, with reasons, indicative cost and set-up time.
- **Step by step for your route:** Dubai mainland, a Dubai free zone, Abu Dhabi mainland, ADGM or DIFC. Fourteen steps, each with the platform to use (Invest in Dubai, TAMM, Ejari, Tawtheeq, EmaraTax, GDRFA, ICP, MoHRE and others), documents, indicative cost, time, bottleneck and tip.
- **Timeline** with the critical path; a **memorandum of association guide** (clauses, execution, templates); **VAT and corporate tax** rules and what the EmaraTax application asks for; **compliance bottlenecks** with fixes.
- **Entry profile:** the business model and zone pick the regulator (VARA, DFSA, FSRA or SCA) and flag traps, such as custody needing its own entity.
- **Procedure:**
  - company set-up, product import and a self-custody licence map;
  - VARA's two licensing stages, each with what to file and what is and is not allowed;
  - every step has a checklist.
- **Capital and fee calculator** across VARA's eight activities, with a **waterfall** of the cash needed before the first client.
- **Compliance, pitfalls and sources.**

Details: [docs/market-entry.md](docs/market-entry.md). A planning aid, not legal advice.

![Market Entry](docs/screenshot-entry.png)

### Value Plan

Six illustrative operating models: real estate, hospitality, leisure, retail and asset management, community management, and integrated urban services. Move the levers on the left and an eight-section document recalculates.

1. **Value at stake:** five-year path of EBITDA, EV, value created or cash, with board confidence and the next best moves.
2. **Variance bridge:** baseline-to-scenario EBITDA as a waterfall, by lever or by P&L line, beside the **KPIs to watch**.
3. **Rolling 12 months:** trailing-twelve-month EBITDA as initiatives ramp, and the month 90% of the uplift is banked.
4. **Assumption sensitivity summary:** downside and upside swing per assumption at ±5%, ±10% or ±20%, with share of total risk, elasticity and headroom.
5. **Balanced scorecard:** a ring per perspective and each KPI against its target.
6. **Business case:** NPV, IRR and payback after 9% UAE corporate tax, yearly benefits and cumulative cash.
7. **Board memo:** the decision on one page (verdict, value by initiative, risks, decisions requested). The full written memo is one click away.
8. **100-day value-creation tracker:** the selected levers become an execution plan. Each initiative has a linked lever, an owner, start and due dates, Day 30/60/100 milestones and a status (Not started, On track, At risk, Late, Done).
   - **Planned impact is never typed in.** It is the lever's run-rate EBITDA from the business case at the plan's lever targets, phased day by day along the lever's ramp from each initiative's start date.
   - **Realised impact** is entered as actuals for each closed month.
   - **Views:** an initiative register, a 100-day timeline, a planned-vs-realised EBITDA bridge (the same waterfall as the variance bridge) and a short list of risks to the plan: late milestones, past-due work and initiatives below 70%, 80% or 90% of plan.
   - **Storage:** plans stay in this browser (localStorage), one per business, with CSV export and import.
   - **Example plan:** a first visit opens a clearly labelled example built on the illustrative integrated urban services model. Its owners are model roles and its actuals are sample numbers.

![Value Plan](docs/screenshot-value.png)

![Variance bridge and KPIs to watch](docs/screenshot-variance.png)

![100-day value-creation tracker](docs/screenshot-tracker.png)

### Portfolio Lab

- **Live impact.** Compare enterprise value and cash impact across all seven plays. Pin a reference and see how the totals change as you revise the case. The value bridge shows operating and play contributions to portfolio EV.
- **Allocation risk.** Plot Hold, Pilot and Full by expected return and stressed expected shortfall. Select an allocation to inspect headroom against the four risk limits.
- **Stress matrix.** Compare up to 20 one-year scenarios in absolute return or against Hold. Select a cell to see the scenario P/L and the contribution of each factor.
- **Saved cases.** Compare named snapshots in this browser or publish selected cases to a committee workspace. View-only links open the same value, cash and stress comparison on another device. Export the committee report or the underlying assumptions and results as JSON.
- **Shared case reviews.** Set a voting deadline in Dubai time and send members a reminder through their workspace inbox. The chair opens sealed votes for discussion and records the final decision. Comparison exports include the final decisions for the selected cases.
- **Portfolio value:** each dot is 1% of portfolio EV. Hover a business to isolate it, click to open its value plan. Switch to the value bridge, the operating value or the plays.
- **Consolidation:** an intercompany elimination helper with balance checks.
- **Portfolio plays:** seven transparent corporate-finance plays (REIT carve-out, subsidiary IPO, land-bank JV, asset-light hospitality, platform consolidation, bolt-on M&A, master-planned launch).
- **New company case:** a capex and opex calculator for a company you might invest in.
- **GCC investment review:** compare Hold, Pilot and Full under editable scenarios. Test liquidity and concentration limits, stress losses and a portfolio return break-even. Capture independent assessments and export minutes with dissent. [Method and committee workflow](docs/gcc-investment-review.md)

![GCC investment allocation stress test](docs/screenshot-investment.png)

![Live Impact with a pinned case and selected play](docs/screenshot-portfolio.png)

![Allocation risk and limit headroom](docs/screenshot-allocation-risk.png)

![Stress matrix and selected scenario attribution](docs/screenshot-stress-matrix.png)

![Saved cases with operating value, cash and stress results side by side](docs/screenshot-saved-cases.png)

![Shared case committee review and final decision](docs/screenshot-case-review.png)

![Chair inbox showing completed voting and a passed deadline](docs/screenshot-review-notifications.png)


### Quant Lab

The **Quant Lab** tab works on 49 listings across all six GCC markets: the UAE (Dubai Financial Market, 10), Saudi Arabia (10), Qatar (8), Kuwait (7), Bahrain (5) and Oman (Muscat Stock Exchange, 9). Daily history runs from 2010 or the listing date, and CI refreshes it every six hours. Press ⌘K (Ctrl+K) anywhere to open a bundled listing. A licensed **Private GCC feed** in Market Replay supports Abu Dhabi as well. [Private feed setup](docs/quant-lab.md#enable-the-private-feed)

- **Charts & signals** (opens first). Daily, weekly or monthly candles with volume, zoom and pan.
  - **Ten indicators in five families:** trend (price vs EMA 200, EMA 20/50, MACD 12/26/9, Supertrend 10/3, ADX/DMI 14), momentum (RSI 14, Stochastic 14/3), volatility (Bollinger %B 20/2), volume (on-balance volume) and market structure (SMC break of structure / change of character).
  - **On the chart:** EMA 20/50/200, Bollinger bands, Supertrend, composite buy/sell flips, volume profile, liquidity pools, key levels, smart-money structure, confluence target zones, SMC targets and HTF sweep + CISD setups.
  - **Lower indicator pane:** RSI, MACD with histogram, Stochastic, ADX with ±DI, or OBV.
  - **Signal board:** every indicator's reading and call today, a family-balanced composite (Strong buy to Strong sell), and each call's **holdout hit rate** against an always-buy baseline, plus a long/flat test of the composite against buy and hold after costs.
  - **Does adding indicators help?** Adds indicators one at a time by training accuracy and shows the holdout accuracy at each step. On most listings it peaks at one to three indicators and falls as more are added, because most indicators read the same price moves. Load the best set or any set you choose.
  - **Across all listings:** the same scoring pooled over the 40 listings with full price bars (142,000 daily bars): each indicator's holdout hit rate against always buying, and the hit rate at every indicator count. On the current data no indicator or set is more than two points from the baseline at 5 or 10 bars.
  - **Setup backtests:** HTF sweep + CISD, BOS + order-block retest and liquidity sweep reversal, after fees and slippage.
- **Market breadth.** How many listings take part in a move, for the region and each of the six markets: the share above their 50- and 200-day averages, advancers against decliners, new 52-week highs against lows, and a regime (Broad advance, Pullback in an uptrend, Rebound in a downtrend, Broad decline, Mixed) set by printed rules. Rebuilt with every price refresh.
- **Market Replay.** Buy-and-hold, momentum, mean reversion and a two-stock spread on matching sessions, with a holdout.
- **Strategy research.** 17 topics (strategy families, validation, overfitting, costs, risk and ratios) run on any bundled listing over the last 3, 5 or 10 years or the full history, or on synthetic data or your own CSV.
- **Explorers.** Monte Carlo, efficient frontier, central limit theorem, overfitting, distributions and regression.
- **GCC fund moves.** What PIF, ADIA, Mubadala, ADQ, QIA, KIA, ICD and the Oman Investment Authority are buying, selling and raising, read from the headlines with the stated size in AED.

Indicator definitions, scoring rules and data sources: [Quant Lab methods](docs/quant-lab.md).

![Quant Lab Charts & signals on Emaar: EMAs, MACD pane, smart-money overlays and the signal board](docs/screenshot-quant-charts.png)

![Market breadth for the six GCC markets: share above the 50- and 200-day averages, with the regime rules](docs/screenshot-quant-breadth.png)

![GCC Market Replay with four strategies on aligned historical Saudi Exchange sessions](docs/screenshot-quant-market.png)

![Quant Lab strategy research on Emaar's bundled daily history with a time-ordered holdout](docs/screenshot-quant-research.png)

![Quant Lab Monte Carlo percentile fan](docs/screenshot-quant-lab.png)

## Analysis toolkit

### Variance bridges on every tab

Every bridge reconciles exactly (start + steps = end), and the checker tests it on every change.

| Where | Bridge |
|---|---|
| Market Tracker | Recorded value, year on year: volume effect vs price and mix effect |
| Market Entry | Cash before the first client: application fees, supervision, paid-up capital |
| Value Plan | EBITDA, baseline to scenario, by lever or by P&L line |
| Portfolio Lab | Portfolio value by business and play; consolidated revenue after eliminations |
| New company case | Year-1 EBITDA to free cash flow: tax, capex, working capital |

### Intercompany eliminations

Sales between the six businesses inflate group revenue. Enter each flow once (seller, buyer, amount, and whether the buyer expenses or capitalises it).

- **Operating flows:** revenue and cost both fall, so EBITDA is unchanged.
- **Capitalised flows:** the seller's margin is removed as unrealised profit.
- **Checks:** opex eliminations net to zero, and no flow exceeds the seller's revenue.

![Intercompany eliminations](docs/screenshot-consolidation.png)

### New company case: capex and opex

Five editable templates: logistics hub, specialist clinic, F&B group, B2B software and EV charging network.

- **Inputs:**
  - revenue and growth, gross margin;
  - overhead headcount and cost per head;
  - rent, marketing, G&A;
  - set-up capex by type, asset life and maintenance capex;
  - working-capital days, discount rate and exit multiple.
- **Outputs:**
  - peak funding need, EBITDA breakeven and payback;
  - NPV, IRR and MOIC with a year-5 exit;
  - a five-year P&L and cash flow, and the year-1 opex mix;
  - plausibility checks.

![New company case](docs/screenshot-newco.png)

### Assumption sensitivity summary

![Assumption sensitivity summary](docs/screenshot-sensitivity.png)

### Workbook checks and missing data

The **Checks** button runs 90 checks for the example workbook. Saved plans add their own checks.

- **Operating models:**
  - lever ranges and scenario presets;
  - P&L lines adding up to EBITDA, and valuation;
  - both bridges reconciling and NPV recomputing;
  - rolling 12 months converging, margins and budget.
- **100-day tracker (per saved plan):**
  - every initiative is linked to a lever, and every planned lever has an initiative;
  - start, due and milestone dates in order;
  - planned impact equals the modelled lever value, and the planned-vs-realised bridge reconciles;
  - realised never exceeds plan without a recorded explanation;
  - actuals only for closed months, an owner for every initiative, status consistent with dates, and plan targets matching the Value Plan levers.
- **Portfolio plays:** each play's value equals its lines.
- **Market data:** years in order, every figure sourced, plausible tickets, unofficial periods flagged.
- **Live snapshot:** series order, missing prices, freshness and source fallbacks.

The **missing data** list says what is absent, why it limits the model and how to fix it. Examples: monthly actuals, deal-level DLD transactions, capex and opex by business, quarterly releases, and daily DFM and Tadawul history.

![Workbook checks](docs/screenshot-checks.png)

Methods for every calculation: [docs/variance-and-controls.md](docs/variance-and-controls.md).

## Data and sources

| Data | Source | Refresh |
|---|---|---|
| Market prices (20 instruments) | Yahoo Finance delayed quotes | Every 6 hours by CI; last good value kept on failure |
| Local and maritime news | Gulf News, The National, Arabian Business, Khaleej Times, WAM, Zawya, gCaptain, Splash247, chokepoint search | Every 6 hours; headlines and links only |
| Dubai real-estate aggregates | Dubai Land Department and Dubai Media Office releases | Curated in `data/market/dld-official.json`, each with its source |
| Deal-level transactions (optional) | DLD Open Data Transactions CSV | Local: `scripts/ingest-dld.mjs` or the in-browser import lab |
| UAE entry rules, VARA fees and capital | VARA rulebooks and adviser summaries, CBUAE, SCA, ADGM, DFSA, FTA, TDRA | As at 24 Nov 2026, cited in `src/engine/entry.js` |
| GCC daily price history (49 listings, six markets) | Yahoo Finance daily chart history (UAE, Saudi Arabia, Qatar, Kuwait, Bahrain, adjusted for dividends and splits); Muscat Stock Exchange company chart data (Oman, closes only) | Every 6 hours by CI into `public/market-history/`; last good file kept per listing |
| Operating models and plays | Illustrative assumptions | Deterministic; documented in [docs/methodology.md](docs/methodology.md) |

## Quick start

```bash
git clone https://github.com/Pemalahmad/ebitda-value-lever-simulator.git
cd ebitda-value-lever-simulator
npm ci
npm run dev
```

| Command | What it does |
|---|---|
| `npm run dev` | Development server |
| `npm test` | 309 Node tests (engine, variance, checks, 100-day tracker, market, entry, pulse, API, security, tooling) |
| `npm run check` | Tests plus the production build in `dist/` |
| `npm start` | Serves the build and the JSON API on this computer (`HOST=0.0.0.0` to serve other machines) |
| `npm run pulse` | Refreshes the Live Market snapshot |
| `npm run gcc-history` | Refreshes the 49-listing GCC price history for the Quant Lab |
| `npm run market-study` | Rebuilds market breadth and the pooled indicator evidence from that history |
| `npm run smoke` | Opens the built site in a browser and runs the smoke tests (needs Playwright; CI runs it before every deploy) |
| `npm run memo` | Writes a board memo from the command line |
| `node scripts/ingest-dld.mjs <csv>` | Builds the deal-level market aggregate from a DLD CSV |
| `node scripts/capture.mjs --gif` | Regenerates the screenshots and demo GIF (needs Playwright) |
| `npm run ship-check` | Pass/fail list before a push: tests, audit, build, versions, changelog, README counts and images, commit hygiene (`-- --fast` skips audit and build) |
| `npm run papercut -- --summary` | Shows logged developer friction, grouped by area |

### Contributing

- **Ship check** (`scripts/ship-check.mjs`): the release checks as one command with a one-line result per check.
- **Papercuts** (`scripts/log-papercut.mjs`): one line records what was tried, expected, what happened and the suggested fix in `.papercuts/log.jsonl` (not committed).

## Share links, CLI and API

The URL hash holds the tab, the business and any changed levers, so a link reopens the exact scenario without a backend:

```text
#tab=pulse
#s=realEstate&tab=value&units=2200&price=1900&cycle=26
#s=hospitality&tab=value&occupancy=80&adr=1220
#s=urbanServices&tab=tracker
```

Older links to the former Simulator, Scorecard, Business Case and Memo tabs open the matching Value Plan section.

```bash
npm run memo -- --sector hospitality --scenario "Peak season push"
npm run memo -- --sector realEstate --set units=2200,price=1900,cycle=26 --summary
npm run memo -- --sector realEstate --scenario "Value engineering" --json
```

`--json` prints the same figures as data (baseline, scenario, bridge, lever ranking, NPV, IRR and payback, in AED millions) for other tools.

After `npm run build && npm start`: `GET /api/health`, `GET /api/sectors`, `POST /api/simulate`, `POST /api/sensitivity`, `POST /api/memo`.

## How it is built

- **Engine** (`src/engine`): pure, zero-dependency JavaScript shared by the app, the API and the CLI. Every number on screen comes from a tested function.
- **Interface** (`src/ui`): React and Vite, with one shared visual language in `components/Dots.jsx`. Each tab's code loads when it is first opened and the market snapshot is fetched as a data file, so the first screen loads about half the script it used to (589 KB instead of 1,117 KB before compression). The shareable state (business, tab, moved levers) lives in the URL (`urlState.js`), each view sits inside an error boundary so one failure cannot blank the app, and the Quant Lab keeps its settings while you visit other tabs:
  - page header, numbered document sections and contents bar;
  - KPI strips that switch the chart below them;
  - dot-matrix line charts with hover read-outs, and waterfalls;
  - dot rings, folder tabs and status chips.
- **Palette:** one set of tokens drives every widget in light and dark mode: **Cloudy White** `#F0F0F0` canvas, **Galactic Violet** `#105BFF` accent, **Bubblegum** `#FE8500` touches (status dots, section index, critical path, live highlights), with green and red kept for gains and losses.
- **CI** (`.github/workflows/ci.yml`): tests, refreshes market data on a 6-hour schedule, builds and deploys to GitHub Pages.

```text
src/engine/              calculation engine (no dependencies)
  sectors/               six illustrative operating models
  variance.js            bridges, rolling 12 months, eliminations, sensitivity
  checks.js              logic checker and missing-data finder
  tracker.js             100-day value-creation tracker, its checks and CSV
  newco.js               new-company capex and opex case
  entry.js               UAE market-entry rules, VARA fees and capital
  pulse.js               market signals, news themes, decision journal rules
  plays.js               portfolio plays
  overview.js            strategy overview: stage figures, scoreboard (score and posture per business), next actions
  charts/                Quant Lab charts: indicators, signal board and scoring, SMC structure, levels, setups
  gccMarket.js           GCC price history decoding and strategy comparison
  quantResearch.js       strategy research backtests and metrics
src/ui/components/       tabs and the shared design components
data/market/             cited DLD aggregates (+ optional deal-level aggregate)
data/pulse/              live market snapshot written by CI
public/market-history/   GCC daily price history (49 listings) and its catalog, written by CI
scripts/                 market and GCC price refresh, DLD ingest, screenshot capture, ship-check, papercuts
server/  bin/            static server and API; board-memo CLI
tests/                   309 tests, including security and tooling
docs/                    methods, user guide, screenshots
```

## Method and limitations

- **Market headlines:** hand-curated from linked official sources. Unofficial or partial periods are labelled.
- **Prices:** delayed quotes. Indices with only monthly history on the source show level and daily move only.
- **Operating models, plays and templates:** illustrative and deterministic. They are not forecasts, valuations or a profile of any named organisation.
- **Variance:** measured against the model baseline until monthly actuals are loaded.
- **Market Entry:** a planning aid, not legal advice. Confirm every requirement with the regulator and UAE counsel.
- **Quant Lab:** indicators describe past prices and the hit rates and backtests are historical, after modelled costs only. Pooled over 40 listings, the ten indicators and the scoreboard's two price inputs do not beat an always-buy baseline on held-out bars; treat them as a description of the chart. Breadth covers 49 large listings, not every stock in each market. A set chosen by looking at the holdout needs fresh data to be trusted. Oman's prices are close-only and not adjusted for ordinary cash dividends. Research, not investment advice.

Further reading: [methodology](docs/methodology.md) · [variance and controls](docs/variance-and-controls.md) · [market pulse](docs/market-pulse.md) · [market entry](docs/market-entry.md) · [Quant Lab](docs/quant-lab.md) · [user guide](docs/user-guide.md) · [changelog](CHANGELOG.md)

## Security

The built site carries a strict Content-Security-Policy, and the API server sends security headers, limits request size, confines static files and validates every input. CI audits dependencies and pins its actions to commit SHAs. Details and how to report an issue: [SECURITY.md](SECURITY.md). Run `node --test tests/security.test.js`.

## Credits

Interactive effects from [React Bits](https://reactbits.dev) by David Haz, used under its MIT + Commons Clause licence. The source and licence are in [`src/ui/vendor/reactbits`](src/ui/vendor/reactbits), unmodified except for a header.

| Component | Where it is used |
|---|---|
| Dot Grid | The interactive dot field behind document headers (WebGL; dots ripple under the cursor, a click sends a shockwave) |
| Count Up | KPI figures that roll to their new value when levers, plays or assumptions change |
| Spotlight Card | Location advisor cards, scorecard rings and portfolio play cards |
| Click Spark | A small burst of accent dots in the market and value views |


## License and independence

MIT licensed. Independent analysis; not affiliated with or endorsed by Dubai Land Department, VARA or any source publisher. Not investment advice.
