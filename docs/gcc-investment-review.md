# GCC investment review

Open **Portfolio Lab → GCC investment review**, or add `#tab=investment` to the workspace URL. Each review compares up to three allocation choices for a single proposal in one of the six GCC markets. The example is synthetic. Record the date and source of your own return, exposure, liquidity and scenario assumptions before using a proposal in committee.

The scenario themes come from the IMF’s discussion of energy exposures, shipping disturbances, demand and tighter financing in the Gulf. The example shock sizes, probabilities and limits are illustrative choices. Aladdin Studio informed the separation into proposal inputs, portfolio exposures, scenario analysis and machine-readable reports. The data stays inside the app and its local export files. [IMF GCC remarks, October 2026](https://www.imf.org/en/news/articles/2026/10/01/sp10012026-managing-director-remarks-meeting-gulf-cooperation-council) · [BlackRock Aladdin Risk](https://www.blackrock.com/aladdin/platforms/products/aladdin-risk) · [API Evangelist’s Aladdin Studio catalog](https://github.com/api-evangelist/aladdin-studio)

## Calculations

All returns cover one year in AED. Each scenario gives both the current portfolio and the proposal the same shocks. For each sleeve, modeled return equals its base return plus the sum of factor shock × sensitivity. Divide the funding spread shock by 100 before applying sensitivity. Subtract the one-time entry cost from the proposal sleeve.

For an allocation weight `w`, the portfolio return is `(1 − w) × current scenario return + w × proposal scenario return`. The proposal is funded pro rata. Country exposure and liquid share use the same weighting. The full proposal allocation lands in the selected country. The concentration input represents the existing portfolio exposure to that country.

The model evaluates the following for Hold, Pilot and Full.

- **Expected return and P/L** use the entered scenario probabilities. Expected P/L is that return times the portfolio value.
- **Stressed improvement** uses scenario-by-scenario return differences from Hold. Up to the configured probability shift moves from the strongest differences to the weakest. The reported improvement is the smallest expected difference within that probability budget.
- **Stressed expected shortfall** measures the average loss in the weakest portion of portfolio outcomes. A scenario can contribute part of its probability to fill the tail exactly. This calculation shifts probability toward the weakest absolute portfolio returns.
- **Worst stress loss** uses the least favorable listed return, including explicitly listed scenarios with zero starting weight.
- **Scenario correlation** uses the entered scenario weights to compare the current portfolio and proposal returns. A constant return series leaves correlation unavailable. This statistic describes only the entered scenarios.
- **Break-even base return** gives the candidate base return at which the stressed improvement equals zero, holding shocks, sensitivities and costs fixed. Liquidity, concentration and loss limits remain separate tests.

A new allocation qualifies only if it meets the minimum liquid share, country cap and both loss limits, then shows positive stressed improvement. The feasible allocation with the highest stressed improvement leads the comparison. Ties favor the smaller allocation. Hold remains the fallback when no new allocation qualifies. The Hold row continues to show any existing breaches.

In the example, 25% of the portfolio is already exposed to Saudi Arabia. An 8% pilot raises that mix to 31%, while a 20% full position raises it to 40%. The chosen 35% country cap blocks Full. The pilot clears the other example limits and improves on Hold by about 0.24 percentage points after the probability stress. The example illustrates the risk rule using synthetic data.

## Committee workflow

1. **Before discussion.** Share the proposal JSON and source documents through your team’s approved channel. Each reviewer loads the same proposal and independently records a position, rationale and the assumption that could change their view. Send the chair the resulting assessment file. The chair confirms each identity and imports the files. The screen shows only the count until discussion opens. Two members and one chair are required to open a review.
2. **During discussion.** The collected files lock the proposal assumptions. Open discussion to see the speaking order, from the first member to the last, with the chair at the end. Select a member to challenge the proposal. Each member can retain or revise their position. Record why a changed position changed.
3. **Decision.** Select a permitted size, document the rationale and decision conditions, and schedule a follow-up. Export the minutes to preserve the assumptions, results, independent views, revisions and dissent. The follow-up can review what the committee knew at the time, whether the conditions held and which evidence would justify a different allocation.
4. **Handoff.** Proposal, assessment and minutes files are versioned JSON. Each assessment contains its original proposal assumptions, and the collector rejects assessments based on different inputs. The app retains the working review for the browser session. Use the approved document store to retain exports and limit who can access the committee’s notes.

## Verify with Selenium and Python

Start the workspace build and run `python scripts/smoke-investment.py http://127.0.0.1:4179` with Chrome and Selenium installed in a test environment. The smoke test tightens the country cap, checks the ranking, collects three independent views, verifies the speaking order and inspects exported dissent. It also checks the exported math using a second implementation.

Run `python scripts/verify-investment.py path/to/export.json` on the model results or minutes. It reconstructs returns with rational arithmetic and verifies the adverse distribution using its cumulative probability bound. On Windows, pywinauto can drive an approved desktop workbook or file-selection dialog to pass the same exported JSON to this verifier. Browser actions use Selenium. The verifier accepts a local file and computes results without a browser or vendor account. [Selenium waits](https://www.selenium.dev/documentation/webdriver/waits/) · [pywinauto documentation](https://pywinauto.readthedocs.io/en/latest/)


## Reading the stress matrix

The matrix shows the modeled one-year return for each allocation and scenario. **vs Hold** shows the difference from the Hold return in that same scenario in percentage points.

The scenario detail breaks the selected return into the blended base return, five shock contributions and the one-time entry cost. Each shock contribution uses the allocation-weighted sensitivity. Funding spread sensitivities apply per 100 basis points. Contributions sum to the scenario return before display rounding. Scenario P/L multiplies that return by the portfolio value entered in the proposal.
