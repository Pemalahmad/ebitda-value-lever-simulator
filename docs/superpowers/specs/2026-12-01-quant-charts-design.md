# Quant Lab Charts: pro trading chart on real GCC prices

Status: draft for approval · 2026-12-01

## Intent

Mohammad wants Value Lever's Quant Lab to show a trading chart that looks and works at least as well as TradingView, on real GCC prices, with smart-money tooling a recruiter or trader recognises: volume profile, liquidity, levels, RSI, SMC structure, confluence targets and higher-timeframe sweep + CISD setups. It is a portfolio piece: it has to look designer-made and every signal has to be defensible.

He chose:
- **Where:** a new **Charts** tool, first in the Explorers row (Portfolio Lab → Quant Lab → Explorers → Charts), on the bundled GCC history (40 listings, UAE first).
- **What:** both **visual signals** and **backtests** of the setups.
- **Look:** **B · Night desk** from the mockups: dark terminal, muted green/red candles, hairline grid, flat translucent zones, amber signal accent, no glow.

## Goals

1. Candlestick chart of any bundled listing with daily, weekly and monthly views, smooth zoom/pan over ~4,000 bars, crosshair with OHLCV readout and a last-price tag.
2. Toggleable indicators (definitions below): Volume profile, Liquidity hunter, Level reader, RSI 14, SMC signals (BOS, CHoCH, order blocks, fair-value gaps), Key-level confluence target zones, SMC targets, HTF sweep + CISD setups.
3. Setup backtests for the three setup families, with fixed rules, modeled costs and a training/holdout split, reported like Market Replay (trades, win rate, average R, expectancy, net return, max drawdown, profit factor, equity curve, trades marked on the chart).
4. Explorers' other charts adopt the same Night desk chart styling so the tab reads as one tool. Market Replay and Strategy research keep the paper style; the restyle is scoped to Explorers through a wrapper class, not by changing the shared `QuantChart` defaults.

## Non-goals

- Intraday data, live tick streaming, order placement, alerts.
- Drawing tools (trend lines, fib) and user-saved layouts (later, if asked).
- Parameter optimisation: rules are fixed and displayed; no curve fitting.
- Oman (MSX) and Abu Dhabi (ADX) listings until a legitimate feed exists (CSV import stays in Market Replay).

## Anti-goals (a failure even if it works)

- Any "AI template" look: glow, neon, gradients, gradient bands, coloured left bars or underline tabs, diamond markers, uppercase mono eyebrows, a bordered box around everything. (His standing rule; see feedback memory.)
- Signals that cannot be traced to a written rule, or that use future bars (look-ahead).
- A new runtime dependency or a loosened Content-Security-Policy.
- Breaking Market Replay, its CSV import, or its tests.

## Constraints

- Repo rules (`AGENTS.md`): pure, tested engine in `src/engine/`; React + Vite UI; one palette in `src/ui/styles.css` tokens; strict CSP; `npm run ship-check` before push; release = version bump + CHANGELOG + README counts + screenshots.
- No new runtime dependencies.
- Data is daily only. "HTF" means weekly and monthly bars resampled from daily (ISO week, calendar month).
- Bundled files today hold `[date, close, volume]`. Sweeps, order blocks, FVGs and CISD need open, high and low.

## Approaches considered

| Approach | Trade-off |
|---|---|
| **In-house Canvas 2D chart engine** (chosen) | Full control of the Night desk look, no dependency, fast enough for 4,000 bars with layered canvases; more build and test work. |
| TradingView `lightweight-charts` + custom primitives | Proven pan/zoom quickly, but adds a runtime dependency (against repo rules) and would look like TradingView rather than beat it. |
| Extend the existing SVG `QuantChart` | No new tech, but thousands of SVG nodes stutter on pan/zoom and hit-testing gets heavy. |

## Design

### Data

- `scripts/fetch-gcc-history.mjs` stores **OHLCV**: rows become `[date, open, high, low, close, volume]`, catalog `version: 7`. Kuwait fils still converted for all four prices. A row is kept only if `low ≤ min(open, close) ≤ max(open, close) ≤ high` and all are positive.
- **Prices are adjusted for dividends, splits and bonus shares** (each bar's OHLC scaled by Yahoo's `adjclose / close` for that day). Unadjusted GCC history has bonus-share gaps that would show up as false FVGs, sweeps and structure breaks. Market Replay switches to the same adjusted series, so its buy-and-hold becomes a total-return figure and its numbers move once; its copy says so. *(Builder's call.)*
- `decodeGccArchive` accepts both 3-column (legacy CSV-shaped) and 6-column rows; Market Replay keeps using closes. Size roughly doubles (~8 MB total, ~200 KB per listing, fetched one listing at a time).

### Engine (`src/engine/charts/`, pure functions, unit-tested with hand-built fixtures)

All functions take bars `{ time, open, high, low, close, volume }` sorted ascending and only use bars at or before the bar being evaluated (no look-ahead). Every detected object carries the index where it became **known** (confirmation index) as well as the index it refers to.

- **resample(bars, 'W'|'M')** → weekly/monthly OHLCV.
- **rsi(bars, 14)**: Wilder smoothing.
- **swings(bars, n = 2)**: fractal pivot: high strictly above the `n` highs on each side (lows mirrored). Confirmed at index `i + n`.
- **structure(bars, swings)**: trend state machine. **BOS** = close beyond the latest confirmed swing in the current trend direction. **CHoCH** = first close beyond the latest confirmed swing against the trend (flips trend).
- **orderBlocks**: for each BOS/CHoCH, the last opposite-coloured candle before the leg that broke structure; zone = that candle's high–low. Mitigated when a later bar trades into it; invalidated on a close through its far side.
- **fairValueGaps**: bullish when `low[i] > high[i-2]`, bearish when `high[i] < low[i-2]`; filled when price trades back through.
- **liquidityPools** (Liquidity hunter): two or more confirmed swing highs (lows) within `0.25 × ATR(14)` form buy-side (sell-side) liquidity at their extreme. **Swept** when a later bar trades beyond the pool and **closes back inside** on that bar.
- **volumeProfile(bars, bins = 48)**: each bar's volume spread evenly across the price bins its low–high range covers; **POC** = highest-volume bin; **value area** = contiguous bins around POC holding 70% of volume (**VAH/VAL**). Two uses: the **display** profile covers the visible window; anything that feeds a signal (Level reader, zones, targets, backtests) uses a **trailing 120-bar profile ending at the bar being evaluated**, so zooming never changes a signal and no future volume is used. *(Builder's call.)*
- **levelReader**: candidate levels = confirmed swing highs/lows, POC, VAH, VAL, prior weekly and monthly high/low, round numbers (nearest 0.5/1/5/10 depending on price scale). Score = touches (bars whose range comes within `0.1 × ATR`) + recency weight + HTF weight (weekly ×1.5, monthly ×2) + volume share at level. Top 8 shown with score.
- **confluenceZones** (Key-level confluence target zones): cluster level-reader levels within `0.5 × ATR`; a zone needs ≥ 2 distinct level types; strength = sum of member scores; zone band = min–max of members.
- **smcTargets(setup)**: in order: nearest opposing liquidity pool, nearest unfilled FVG or unmitigated order block on the target side, nearest confluence zone; at least one, up to three.
- **Timeframes:** on 1W or 1M the chart runs every detector (swings, structure, order blocks, FVGs, pools, Level reader) on those resampled bars. HTF sweep + CISD always reads weekly/monthly sweeps and confirms on daily bars; the setup backtests run on daily bars only. *(Builder's call.)*
- **htfSweepCisd(daily, 'W'|'M')**: an HTF bar sweeps the prior confirmed HTF swing (trades beyond it, closes back inside). Within the next 10 daily bars after that HTF bar closes, **CISD** = the first daily close beyond the **open of the first candle of the most recent opposing run** (the last streak of consecutive same-direction candles into the sweep). Bullish after a low sweep, bearish after a high sweep. Confirmed on the CISD close.

### Setup backtest (`src/engine/charts/setups.js`)

Three families, fixed rules:

1. **HTF sweep + CISD**: entry next daily open after CISD; stop beyond the sweep extreme; target 1 = first SMC target.
2. **BOS + order-block retest**: after a BOS, entry when price first trades into the order block; stop beyond the block; target = first SMC target.
3. **Liquidity sweep reversal**: daily pool swept; entry next open; stop beyond the sweep wick; target = opposing pool.

Shared rules: **sizing = all equity in each trade**, like Market Replay, so net return and drawdown compare directly with buy-and-hold (R-based stats are reported alongside); one position at a time per family; long and short; if a target is not ≥ 1R away, fall back to 2R; exit on stop, target or 30-bar time stop; if stop and target fall inside the same bar, assume the stop (conservative); Charts has **its own fee, slippage and training-share sliders with Market Replay's defaults** (8 bps, 5 bps, 65%), so neither tool's state leaks into the other; holdout split uses that training share (no parameters are fitted, the split just shows out-of-sample behaviour). Output per family: trades list, win rate, average R, expectancy (R), net return, max drawdown, profit factor, equity curve.

### UI

- **Charts** is the first Explorers tool. Layout: chart workspace (left, ~75%) + side panel (right): listing picker (Market → Listing, UAE first), timeframe pills (1D / 1W / 1M), indicator toggles, Level reader list, active setups list, setup backtest table.
- **Chart renderer** (`src/ui/components/quant/charts/`): three stacked canvases (static layer: grid, volume profile, zones, candles; signal layer: labels, markers; overlay: crosshair, readouts), `devicePixelRatio`-aware, redraw on `requestAnimationFrame`. Price pane + volume histogram + RSI pane with a draggable splitter. Wheel/pinch zoom around the cursor, drag to pan, arrow keys pan, `+`/`-` zoom, double-click resets. Price axis right, time axis bottom, last-price tag, crosshair with OHLCV + change.
- **Repo rule:** `AGENTS.md` allows one palette. Night desk is added as a scoped `--chart-*` token set inside the same "One palette" block (no raw hex in components), and `AGENTS.md` gains one line naming it as the approved chart-panel palette, chosen by Mohammad on 2026-12-01.
- **Night desk tokens**: bg `#0f1318`, grid `#1d232b`, text `#e8eaee`, muted `#6f7782`, up `#26a17b`, down `#e0525a`, signal amber `#f0b43c`, zones as 10–12% fills of up/down, no shadows/glow. The chart panel is dark in both app themes; the surrounding page follows the app theme. Labels are short plain words ("BOS", "Sweep", "CISD", "Target zone").
- **Accessibility**: the canvas gets an `aria-label` summarising listing, timeframe and last close; a visually hidden list mirrors visible levels, zones and setups; all controls are native inputs; keyboard pan/zoom; `prefers-reduced-motion` turns off animated transitions.

### Testing

- Unit tests per engine function with small hand-built bar fixtures that pin each definition (including no-look-ahead checks: removing future bars never changes past signals).
- Fetch parser test for OHLC validation and fils conversion.
- Browser smoke test (extend `scripts/smoke-quant.mjs`): Charts renders for a listing in each market, toggles change the drawn layers, timeframe switch works, zoom/pan changes the visible range, a setup backtest table appears, no console or CSP errors, 320–1440 px layouts.
- Performance check: pan/zoom over the longest listing stays responsive (frame time logged in a dev-only check).

## Left to the builder

File split inside `src/engine/charts/` and `src/ui/components/quant/charts/`; exact bin counts, label placement/collision avoidance, axis tick algorithm, the Explorers chart restyle details within the tokens above.
