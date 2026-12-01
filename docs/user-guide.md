# User guide: from market signal to a board memo

The app has five tabs that share one layout: a page header, numbered sections and a contents bar. The
**Checks** button in the top bar is available everywhere.

## 1. Live Market: what moved

1. Start with **Since your last visit**: new deals, the biggest moves, and how much the marked portfolio changed.
   Press **Mark as seen** once you have read it.
2. Set your **alert rules**: pick what to watch for (deal size, a market move in % or σ, a GCC fund move, the
   portfolio mark, headline words), check the sentence, and add it. Switch rules off or delete them; firing
   rules mark what they point at across the page and in the Quant Lab.
3. Check **Portfolio, marked to market**: pick a period to see each business moved with its listed peers. Click a
   sector to open its value plan.
4. Read the **KPIs to watch**. Each market shows its move, its trigger and how close it is. Past the
   trigger it becomes a signal; upside in UAE equities shows as a tailwind.
5. Click a headline figure (Brent, MSCI UAE, S&P 500, US 10-year, gold, VIX) to redraw the chart; hover
   it for exact values.
6. Open rows in the **signal register** for the headlines behind each signal.
7. Use the **markets** folder tabs, the **chokepoints**, **country movement** and **news by theme** for
   context. Click a market row to chart it.
8. Write the call in the **decision journal**: stance, conviction, thesis, what would change your mind,
   review date. Notes stay in the browser; export them to keep a copy.

## 2. Market Tracker: is the evidence there

1. Check the snapshot date, then switch the headline instrument between value, volume and investors.
2. Read the **variance bridge**: pick a year pair to see how much growth came from more deals and how much
   from a higher average ticket.
3. Interrogate the history chart, the community ledger and the release calendar. Partial periods are
   labelled and never compared with full years.
4. Use the scenario deck and the market-signal SOP to move from evidence to a recorded response.
5. Load a DLD Transactions CSV in the **import lab** for deal-level analysis. It stays in the browser.

## 3. Market Entry: what it takes to enter

1. Pick the business model and zone; the page names the regulator and flags traps.
2. Work through the **procedure**, ticking each item; progress is saved locally.
3. For a virtual-asset business, select activities in the **capital and fee calculator** and read the
   waterfall of cash needed before the first client.

## 4. Value Plan: what a business is worth

1. Choose the business in the header, then move levers on the left (double-click to reset), or start from
   a scenario preset.
2. **Value at stake:** pick EBITDA, EV, value created or cash to redraw the five-year path. Press
   **Play** on a next best move to apply it.
3. **Variance bridge:** read the waterfall by lever or by P&L line, and the **KPIs to watch** beside it.
4. **Rolling 12 months:** see when the plan shows up in trailing results.
5. **Sensitivity:** choose ±5%, ±10% or ±20% and click a driver for its share of risk, elasticity and
   headroom.
6. **Scorecard, business case and board memo:** click a perspective ring to filter KPIs; read the verdict
   and decisions requested; copy or download the full memo.
7. **100-day tracker:** press **Start a plan from these levers** (or open the example plan). Each moved
   lever becomes an initiative with Day 30, 60 and 100 milestones. Click **Edit** on a row to set the
   owner, dates, status and milestones. Planned impact comes from the model, so it cannot be edited.
   Set **Report as of**, then enter realised EBITDA for each closed month under **Actuals by month**. Read
   the planned-vs-realised bridge and the risks to the plan. If realised beats plan, record why in the
   initiative, or the checks flag it. **Export CSV** to keep a copy, and **Import CSV** to restore it or
   load a plan built in a spreadsheet. Plans stay in this browser.

## 5. Portfolio Lab: what the group is worth

1. Hover the dot composition to isolate a business; click to open its value plan.
2. In **Consolidation**, load the typical intercompany flows or add your own, and check the eliminations
   balance.
3. Switch **plays** on and drag their assumptions; the portfolio figures update live.
4. In the **new company case**, start from a template and tune revenue, opex, capex, working capital and
   valuation. Read funding need, breakeven, IRR and the year-1 cash waterfall, then the checks tab.

## Quant Lab

Open **Portfolio Lab → Quant Lab → Market Replay**. Choose a **Market** (the UAE opens first, then Saudi Arabia, Qatar, Kuwait and Bahrain) and a **Listing**, or choose **Import a CSV** to run your own daily history. Change the trading window, lookback, fees and slippage to compare strategies on the same observations. Use the session slider or move across the chart to inspect the strategy values on a specific day. Bundled prices are refreshed every six hours.

Press **⌘K** (Ctrl+K on Windows) or **/** anywhere to search tabs, Quant Lab tools, research topics and all 40 GCC listings; Enter opens the highlighted result. In Charts and Market Replay the **Listing** box searches every market by symbol, company, sector or country. You can also drop a price CSV onto either import box.

**Explorers** opens on **Charts**: pick a market and listing, switch between 1D, 1W and 1M, tick the overlays you want, and zoom or drag the chart. The level reader and latest setups update with the listing; the setup table below backtests three smart-money setups after fees, with a holdout. Use the other explorers to change one assumption at a time and inspect the chart and readout. A seed reproduces the same experiment.

Use **Strategy research** to choose among the 17 topics. Tune the rule, position limit, costs and time split. The dashed vertical line marks the holdout boundary. **Data Quality** accepts price CSV files and shows why an invalid dataset was rejected. [Quant Lab methods and CSV format](quant-lab.md)

## Checks and sharing

- Open **Checks** to see every logic check and the missing data that would improve the model.
- **Share** copies a link with the tab, business and levers, so a colleague opens exactly what you built.

**Tip:** use Live Market to find the question, Market Tracker to validate it, and the Value Plan to test only
the levers that answer it. Prefer short payback, manageable risks and working-capital gains over the largest
headline move.


## Portfolio Lab analysis

- **Live impact** compares the potential enterprise value and net cash effects of all seven plays on one scale. Select a row to see its calculation and use **Tune play assumptions** to open its inputs. You can adjust a play while it is excluded. Only included plays affect the totals.
- **Pin case for comparison** keeps the current enterprise value and net cash as a reference for the browser session. The **Value bridge** traces each operating and play contribution from baseline to scenario enterprise value.
- **Allocation risk** compares expected return and stressed expected shortfall. Select an allocation to see headroom against its liquidity, country concentration, tail-loss and worst-stress limits.
- **Stress matrix** shares the selected allocation with the risk plot. Switch between scenario **Return** and **vs Hold**, then select a cell to inspect profit or loss and the factor contributions. The selected allocation's worst scenarios appear first.

Share links can open the risk plot or stress matrix. Export the proposal JSON to share its assumptions.

## Save and compare portfolio cases

1. Open **Portfolio Lab → Saved cases**. Name and save the working case. Change its plays, operating levers or GCC proposal and save the next case.
2. Select the cases to compare and choose a **Baseline case**. Value and net cash deltas recalculate against that case. Use **Stress allocation** to compare each model preference or the same Hold, Pilot or Full choice across all selected cases.
3. Open **Scenario returns** to compare shared scenarios. When the scenario names, weights or shocks differ, each case shows its own scenario results.
4. Choose **Export committee report** to download a printable HTML report. **Download comparison JSON** includes the selected cases, the operating and stress assumptions, the precise results and the model version.

Cases saved under **This browser** stay on that device. **Load into Lab** restores the saved operating levers, play settings and GCC proposal as a working case. When the active proposal is locked to collected assessments, you can still compare and export saved cases. Committee assessments and decision minutes are managed in GCC investment review.

## Share a committee case library

1. In **Portfolio Lab → Saved cases**, choose **Create committee workspace**. Save the **private editor link** somewhere secure so you can reopen the workspace as an editor on another device.
2. In **This browser**, choose **Publish** for each saved case you want to share. To capture a new case in the shared library, choose **Shared cases → Save shared case**.
3. Choose **Create view-only link** and send it to committee members through your team’s approved channel. Anyone with that link can open the shared library, choose a baseline, compare the cases and export the report. Keep links within the committee.
4. **Shared cases** refreshes automatically while open. Use **Refresh shared cases** to check for changes immediately. Editors can remove published cases or revoke all view-only links. Removing a shared case leaves any browser copy available.

**Disconnect** removes access from that browser. To reconnect, open a workspace link. The shared library includes published case snapshots and their committee decisions. The separate GCC review workflow supports proposal file assessments and minutes.

## Run a committee review on a shared case

1. Open the workspace with its private editor link to act as chair. Under **Committee members**, create a voting link for each named member. Send each link privately to the named member. The same link works across the workspace’s case reviews. You can revoke or replace it while retaining their existing submissions.
2. In **Shared cases**, choose **Review** on a case, set the **Voting deadline** in Dubai time and select a reminder lead time, then **Start private voting**. Members open the case review, choose a vote and submit a comment. They can update their own submission while voting stays open. The chair sees the submission count.
3. Choose **Open discussion** and confirm. Voting closes and the chair and members can read the named votes, see their original comments and post discussion comments.
4. Record the final outcome and rationale, with conditions and a follow-up date where applicable. The decision and case are retained in the workspace. View-only links can see the final decision, and comparison HTML and JSON exports include it.

### Voting reminders and notifications

- Members who still need to vote receive a reminder in **Notifications** before the deadline. Choose 15 minutes, 1 hour, 24 hours or 48 hours in the review.
- The chair’s inbox shows when all active named members have voted and when an outstanding deadline passes. Voting closes at the deadline. The chair can extend the deadline while votes are sealed, or open discussion to reveal the submissions.
- Active members receive an inbox notification when the final decision is recorded. **Open review** marks a notice read and opens the case.
- The inbox is tied to your workspace link. The scheduler queues notices while the Lab is closed, and they appear the next time you open the workspace.

## GCC investment review

Open **Portfolio Lab → GCC investment review**. Set the market, current portfolio exposure, candidate economics and risk limits. Open the scenario editor to change the oil, demand, freight, refinancing and FX assumptions. Scenario weights must total 100 percent. The synthetic example is available under **Load example**.

Compare **Hold**, **Pilot** and **Full** in the stress test. Download the proposal before collecting initial assessments. Each member can open the same proposal on their device and send the chair an assessment file through the team's approved channel. After collection, open discussion, record changes of view and export the minutes with the decision, dissent and follow-up conditions. [Detailed workflow and calculations](gcc-investment-review.md)
