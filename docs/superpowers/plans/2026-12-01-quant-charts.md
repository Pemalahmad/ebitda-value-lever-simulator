# Quant Lab Charts Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a Night-desk "Charts" tool (first in Quant Lab → Explorers) that draws adjusted daily/weekly/monthly candles for the 40 bundled GCC listings with volume profile, liquidity, levels, RSI, SMC signals, confluence/SMC targets and HTF sweep + CISD setups, and backtests three setup families.

**Architecture:** Data script stores adjusted OHLCV. All detection and backtesting are pure functions in `src/engine/charts/` (no look-ahead, each object carries its confirmation index). A dependency-free Canvas 2D renderer in `src/ui/components/quant/charts/` draws layered canvases; pure viewport/axis helpers are unit-tested.

**Tech Stack:** Node 22 ESM, `node:test`, React 19 + Vite 8, Canvas 2D, Playwright (smoke only, via `PLAYWRIGHT_PATH`).

**Spec:** `docs/superpowers/specs/2026-12-01-quant-charts-design.md`

## Global Constraints

- No new runtime dependencies; never loosen the CSP (`vite.config.js`, `server/index.js`).
- Colours only from tokens in the "One palette" block of `src/ui/styles.css`; Night desk = `--chart-*` tokens: bg `#0f1318`, grid `#1d232b`, text `#e8eaee`, muted `#6f7782`, up `#26a17b`, down `#e0525a`, signal `#f0b43c`; zones are 10–12% fills of up/down; no shadows, glow, gradients, underline/left-bar accents, diamonds or uppercase mono eyebrows.
- Engine functions use only bars at or before the evaluated index; every detected object has `index` (what it refers to) and `known` (confirmation index).
- Bar shape everywhere: `{ time: number /* UTC ms */, open, high, low, close, volume: number|null }`.
- Commits authored as the repo's configured author; no Co-Authored-By or assistant credit (AGENTS.md rule 4).
- Release: `npm run ship-check` PASS before push; bump to **1.20.0**, CHANGELOG entry, README test counts, refreshed screenshots.

## Review Focus

1. A listing with fewer bars than a lookback (e.g. Parkin, 552 sessions, on 1M ≈ 26 bars) must render and show "not enough history" for that indicator, never throw. → tests in Tasks 2, 4, 6.
2. Flat bars (`high === low`) and `volume: null` must not produce NaN in ATR, RSI or the volume profile. → tests in Tasks 2, 4.
3. Adding future bars must never change a past signal (look-ahead). → property test in Tasks 3 and 5.
4. A Yahoo day missing `adjclose` (null) must fall back to the unadjusted bar, not drop or NaN it. → test in Task 1.
5. Weekly resampling across a holiday week with 2–3 sessions must still produce one weekly bar with correct OHLC. → test in Task 2.

---

### Task 1: Adjusted OHLCV history

**Files:**
- Modify: `scripts/fetch-gcc-history.mjs` (`toRows`, catalog `version: 7`, `adjustment: 'Adjusted for dividends, splits and bonus shares'`)
- Modify: `src/engine/gccMarket.js` (`decodeGccArchive`; new `decodeGccBars`)
- Modify: `src/ui/components/quant/MarketReplay.jsx` (notes copy: "adjusted for dividends and splits")
- Modify: `tests/gccMarket.test.js`, regenerate `public/market-history/*.json`

**Interfaces:**
- Produces: `toRows(result, divisor) -> Array<[date, open, high, low, close, volume|null]>`; `decodeGccBars(rows, instrument) -> Bar[]` (6-column rows); `decodeGccArchive(rows, instrument)` keeps returning `{ time, close, volume }[]` and accepts 3- or 6-column rows (close at index 1 or 4).

- [ ] **Step 1: Failing tests** in `tests/gccMarket.test.js`:
```js
test('fetch rows are adjusted OHLCV, valid, deduped and fils-converted', async () => {
  const { toRows } = await import('../scripts/fetch-gcc-history.mjs');
  const t = (d) => Date.parse(`${d}T09:00:00Z`) / 1000;
  const rows = toRows({ timestamp: [t('2026-11-27'), t('2026-11-30'), t('2026-12-01')],
    indicators: { quote: [{ open: [900, 880, 10], high: [910, 890, 9], low: [870, 870, 8], close: [880, 885, 9], volume: [6, 10, 7] }],
      adjclose: [{ adjclose: [440, null, 9] }] } }, 1000);
  assert.deepEqual(rows, [['2026-11-27', 0.45, 0.455, 0.435, 0.44, 6], ['2026-11-30', 0.88, 0.89, 0.87, 0.885, 10]]);
});
test('bundled catalog is v7 and every listing decodes to valid OHLC bars', () => {
  const { instruments, version } = read('catalog.json');
  assert.equal(version, 7);
  for (const i of instruments) for (const b of decodeGccBars(read(`${i.id}.json`), i))
    assert.ok(b.low <= Math.min(b.open, b.close) && Math.max(b.open, b.close) <= b.high && b.low > 0);
});
```
(Row 3 is dropped: high 9 < open 10. Row 2 has null adjclose → factor 1.)
- [ ] **Step 2:** `node --test tests/gccMarket.test.js` → FAIL (old 3-column rows / toRows shape).
- [ ] **Step 3:** Implement: factor = `adjclose[i] / close[i]` when both finite and > 0, else 1; scale O/H/L/C by factor then divide by `divisor`; round 4 dp; keep only rows passing `low ≤ min(o,c) ≤ max(o,c) ≤ high`, all > 0. `decodeGccBars` validates count/first/last against catalog like `decodeGccArchive`. Run `npm run gcc-history` to regenerate files.
- [ ] **Step 4:** `npm test` → all pass (update the existing archive test to `version 7`).
- [ ] **Step 5:** Commit `feat(data): adjusted OHLCV GCC history (catalog v7)`.

### Task 2: Series basics — resample, ATR, RSI, swings

**Files:** Create `src/engine/charts/series.js`; Test `tests/charts-series.test.js`; export from `src/engine/charts/index.js` and re-export in `src/engine/index.js`.

**Interfaces:**
- Produces: `resample(bars: Bar[], unit: 'W'|'M') -> Bar[]` (ISO week Mon–Sun / calendar month, `time` = first session's time); `atr(bars, n = 14) -> (number|null)[]` (Wilder); `rsi(bars, n = 14) -> (number|null)[]` (Wilder, null until index n); `swings(bars, n = 2) -> { kind: 'high'|'low', index, known, price }[]` (strict fractal, `known = index + n`).

- [ ] **Step 1: Failing tests**: holiday week of 3 sessions → one weekly bar `{ open: first.open, high: max, low: min, close: last.close, volume: sum }`; monthly resample of 2 months → 2 bars; `rsi` of 20 strictly rising closes → last value 100; flat bars and `volume: null` → `atr` finite, `rsi` 50 on flat; `swings` on a hand-built zigzag returns the expected pivots and equal highs are not pivots (strict); `swings(bars.slice(0, k))` is a prefix-subset of `swings(bars)` for every `k` (no look-ahead).
- [ ] **Step 2:** run `node --test tests/charts-series.test.js` → FAIL (module missing).
- [ ] **Step 3:** implement.
- [ ] **Step 4:** test → PASS.
- [ ] **Step 5:** commit `feat(charts): resample, ATR, RSI and swing pivots`.

### Task 3: SMC — structure, order blocks, FVGs, liquidity

**Files:** Create `src/engine/charts/smc.js`; Test `tests/charts-smc.test.js`.

**Interfaces:**
- Consumes: `swings`, `atr` (Task 2).
- Produces:
  - `structure(bars, pivots) -> { kind: 'BOS'|'CHoCH', side: 'bull'|'bear', index /* breaking bar */, known, level, from /* pivot index */ }[]` (first event decides trend; BOS = close beyond latest confirmed pivot with trend; CHoCH = close beyond latest confirmed pivot against trend, flips trend).
  - `orderBlocks(bars, events) -> { side, index, known, top, bottom, mitigated: number|null, invalidated: number|null }[]` (last opposite-coloured candle before the breaking leg; zone = its high–low).
  - `fairValueGaps(bars) -> { side, index /* middle bar */, known /* i */, top, bottom, filled: number|null }[]` (bull: `low[i] > high[i-2]`; bear: `high[i] < low[i-2]`).
  - `liquidityPools(bars, pivots, atrSeries, tol = 0.25) -> { side: 'buy'|'sell', price, members: number[], known, swept: number|null }[]` (≥ 2 same-kind pivots within `tol × ATR`; swept = later bar trades beyond and closes back inside).
- [ ] **Step 1: Failing tests** with hand-built fixtures: an uptrend with one higher-high close → one bull BOS at that bar; a subsequent close below the last higher low → bear CHoCH; the order block for that CHoCH is the last bullish candle before the down leg; a 3-bar gap fixture yields one bull FVG filled when a later low ≤ its bottom; two equal highs then a wick above with a close below → buy-side pool swept at that bar; prefix property: events from `bars.slice(0, k)` equal the events of `bars` whose `known < k`.
- [ ] **Steps 2–5:** run → FAIL; implement; run → PASS; commit `feat(charts): SMC structure, order blocks, FVGs and liquidity pools`.

### Task 4: Volume profile, level reader, confluence zones, SMC targets

**Files:** Create `src/engine/charts/levels.js`; Test `tests/charts-levels.test.js`.

**Interfaces:**
- Consumes: Tasks 2–3 outputs.
- Produces:
  - `volumeProfile(bars, bins = 48) -> { bins: { low, high, volume }[], poc: number, vah: number, val: number } | null` (volume spread evenly over the bins a bar's low–high covers; flat bar → its single bin; null volume skipped; `null` when total volume is 0; value area = contiguous bins around POC to ≥ 70%).
  - `levelsAt(bars, i, ctx) -> { price, type: 'swing-high'|'swing-low'|'poc'|'vah'|'val'|'week-high'|'week-low'|'month-high'|'month-low'|'round', score }[]` top 8, using only bars ≤ i and the trailing 120-bar profile ending at `i`; `ctx = { pivots, weekly, monthly, atr }`. Score = touches (bars within `0.1 × ATR`) + recency `1 − age/120` + HTF weight (week ×1.5, month ×2) + profile share at the level.
  - `confluenceZones(levels, atrValue) -> { top, bottom, strength, types: string[] }[]` (cluster within `0.5 × ATR`, keep ≥ 2 distinct types, sorted by strength).
  - `smcTargets({ side, entry, i }, ctx) -> { price, kind: 'liquidity'|'fvg'|'order-block'|'zone' }[]` (1–3 targets on the profit side in order: nearest unswept opposing pool, nearest unfilled FVG / unmitigated OB, nearest zone; all known at ≤ i).
- [ ] **Step 1: Failing tests:** a 3-bar fixture with known ranges → exact POC bin and VAH/VAL; zero-volume window → `null`; `levelsAt` never changes when bars after `i` are appended; two levels 0.2 ATR apart of different types form one zone, same-type pair does not; `smcTargets` for a long returns only prices above entry, nearest first.
- [ ] **Steps 2–5:** FAIL → implement → PASS → commit `feat(charts): volume profile, level reader, confluence zones and SMC targets`.

### Task 5: HTF sweep + CISD

**Files:** Create `src/engine/charts/cisd.js`; Test `tests/charts-cisd.test.js`.

**Interfaces:**
- Consumes: `resample`, `swings` (Task 2).
- Produces: `htfSweepCisd(daily: Bar[], unit: 'W'|'M', { pivotN = 2, window = 10 }) -> { side: 'bull'|'bear', htfIndex, sweptLevel, sweepExtreme, cisdIndex /* daily */, cisdLevel, known: cisdIndex }[]`.
- Rule: HTF bar sweeps the latest confirmed HTF pivot (trades beyond, closes back inside). In the next `window` daily bars after that HTF bar's last session, find the most recent opposing run (consecutive candles in the sweep direction, ending at or before the sweep) and confirm CISD on the first daily close beyond the open of that run's first candle.
- [ ] **Step 1: Failing tests:** weekly fixture with a low sweep followed by daily closes → one bull setup with the exact `cisdIndex` and `cisdLevel`; no CISD within 10 days → no setup; prefix property (no look-ahead).
- [ ] **Steps 2–5:** FAIL → implement → PASS → commit `feat(charts): HTF sweep + CISD setups`.

### Task 6: Setup backtests

**Files:** Create `src/engine/charts/setups.js`; Test `tests/charts-setups.test.js`; export via `src/engine/charts/index.js`.

**Interfaces:**
- Consumes: Tasks 3–5.
- Produces: `SETUP_FAMILIES = [['cisd', 'HTF sweep + CISD'], ['obRetest', 'BOS + order-block retest'], ['sweepReversal', 'Liquidity sweep reversal']]`; `runSetups(bars: Bar[], { costBps = 8, slippageBps = 5, split = .65, htf = 'W' }) -> { family, trades: { side, entryIndex, entry, stop, target, exitIndex, exit, reason: 'target'|'stop'|'time', r: number }[], stats: { trades, winRate, avgR, expectancy, netReturn, maxDrawdown, profitFactor }, holdout: same stats shape, equity: { x: time, y }[] }[]`.
- Rules: entry next open after confirmation; stop beyond the setup extreme; target = first `smcTargets` price if ≥ 1R away else 2R; one position per family; time stop 30 bars; stop wins when stop and target are inside one bar; all-equity sizing; costs `(costBps + slippageBps) / 1e4` on entry and exit; equity starts at 100; holdout = trades with `entryIndex ≥ floor(split × bars.length)`.
- [ ] **Step 1: Failing tests:** fixture where a long hits target → `reason 'target'`, `r` matches `(target−entry)/(entry−stop)` net of costs; same-bar stop+target → `'stop'`; 30 idle bars → `'time'`; < 60 bars → every family returns `trades: []` without throwing; `stats.trades === trades.length`.
- [ ] **Steps 2–5:** FAIL → implement → PASS → commit `feat(charts): setup backtests for three SMC families`.

### Task 7: Canvas chart engine

**Files:** Create `src/ui/components/quant/charts/viewport.js` (pure), `src/ui/components/quant/charts/ChartCanvas.jsx`; Test `tests/charts-viewport.test.js`.

**Interfaces:**
- Produces:
  - `viewport.js`: `initialView(count, width) -> { start, end }` (last ~120 bars); `zoomView(view, count, factor, anchorRatio) -> view` (min 20 bars, max `count`, keeps the bar under the cursor fixed); `panView(view, count, deltaBars) -> view` (clamped); `priceScale(bars, view, pad = .06) -> { min, max }` (from visible highs/lows); `niceTicks(min, max, target = 6) -> number[]`; `timeTicks(bars, view, width) -> { index, label }[]`.
  - `<ChartCanvas bars layers indicators view onView height label />`: three stacked `<canvas>` (static, signals, overlay), DPR-aware, `requestAnimationFrame` redraw; panes: price + volume histogram + RSI (splitter drag); wheel/pinch zoom at cursor, drag pan, arrows pan, `+`/`-` zoom, double-click reset; crosshair with OHLCV + change readout; last-price tag; `aria-label={label}`; visually hidden `<ul>` listing visible levels, zones and setups.
- [ ] **Step 1: Failing tests** for `viewport.js`: zoom clamps at 20 bars and at `count`; zoom keeps the anchor bar's index fixed (±1); pan clamps at both ends; `priceScale` ignores bars outside the view; `niceTicks(10.5, 14.3)` returns ascending round steps within range.
- [ ] **Steps 2–4:** FAIL → implement viewport + ChartCanvas → PASS.
- [ ] **Step 5:** commit `feat(charts): canvas chart engine with zoom, pan and crosshair`.

### Task 8: Charts tool UI, Night desk tokens, Explorers restyle

**Files:** Create `src/ui/components/quant/charts/ChartsTool.jsx`; Modify `src/ui/components/quant/Explorers.jsx` (add `['charts', 'Charts']` first; `DEFAULTS.charts`), `src/ui/components/QuantLab.jsx` (default tool `'charts'`), `src/ui/styles.css` (`--chart-*` tokens in the One palette block; `.quant-charts` layout; `.quant-explorers .quant-plot` Night desk wrapper), `AGENTS.md` (one line: Night desk chart-panel palette approved by Mohammad 2026-12-01).

**Interfaces:**
- Consumes: catalog + `decodeGccBars` (Task 1), engine (Tasks 2–6), `ChartCanvas` (Task 7), existing `Select`, `Slider`, `Segmented`.
- Produces: `<ChartsTool settings update />` with settings `{ country: 'AE', id: 'ae-EMAAR', timeframe: 'D'|'W'|'M', layers: { profile, liquidity, levels, rsi, smc, zones, targets, cisd }: boolean, costBps: 8, slippageBps: 5, split: .65 }`.
- Layout: workspace (chart) + side panel: Market → Listing (UAE first), timeframe pills 1D/1W/1M, indicator toggles (native checkboxes), Level reader list (price, type, score), active setups list (latest 5 with targets), setup backtest table (three families × stats, holdout toggle) + equity mini-chart; per-indicator "Not enough history" notes.
- [ ] **Step 1:** Build ChartsTool and wiring; `npm run build` → success.
- [ ] **Step 2:** Manual check in `vite preview` (Chromium via Playwright script): Charts is first and default; each market loads; toggles add/remove layers; 1W/1M switch; no console/CSP errors; screenshot reviewed against the Night desk mockup and the anti-goals list (no glow, gradients, accent bars, diamonds).
- [ ] **Step 3:** commit `feat(charts): Charts tool in Explorers with Night desk styling`.

### Task 9: Smoke test, docs and release 1.20.0

**Files:** Modify `scripts/smoke-quant.mjs`, `scripts/capture.mjs` (add `screenshot-quant-charts`), `docs/quant-lab.md` (Charts section with every indicator definition from the spec), `README.md`, `docs/user-guide.md`, `CHANGELOG.md`, `package.json`/lock (1.20.0).

- [ ] **Step 1:** Extend smoke: Charts renders for one listing per market; toggling RSI hides/shows the RSI pane; `+` key changes the visible-range readout; switching to 1W changes the bar count; the setup table lists three families; Explorers' other tools still pass; 320–1440 px fit; zero console/CSP errors; performance: 20 wheel-zoom events plus a full-history drag pan on EMAAR (4,000+ bars) complete in under 1 s of main-thread time.
- [ ] **Step 2:** `npm run build && npx vite preview` then `PLAYWRIGHT_PATH=… node scripts/smoke-quant.mjs <url>` → "Verified …".
- [ ] **Step 3:** Docs + CHANGELOG `## 1.20.0 (2026-12-01): Charts`; recapture screenshots; README counts; `npm run ship-check` → `PASS 9/9`.
- [ ] **Step 4:** Commit, issue + PR, CI green, squash-merge, wait for Pages deploy, run the smoke test against `https://pemalahmad.github.io/ebitda-value-lever-simulator/`.
