# Case study: which value plan should a Dubai hotel portfolio back?

A worked example of the Value Plan tab, end to end. Every number below comes from the app's own engine and can be reproduced with the commands at the end.

> **Illustrative model.** The business is the built-in hospitality case: an illustrative 2,400-key luxury hotel and resort portfolio in Dubai. It is not a real company, and the outputs are not investment advice.

## 1. The question

The portfolio makes **AED 374m EBITDA** on **AED 1.06bn revenue** (35.3% margin), worth **AED 5.24bn** at 14x EV/EBITDA. The board has three programmes on the table and money for one first:

| Programme | What changes |
|---|---|
| **Peak season push** | Fill more rooms and lift rate: occupancy, average daily rate, F&B spend per occupied room |
| **Margin discipline** | Take cost out without chasing volume: OTA distribution mix, F&B cost ratio, rooms labour, energy |
| **Softer market** | Not a choice: the downside case if tourism softens (lower occupancy and rate) |

The question is not "which number is biggest". It is which plan creates the most value **per unit of risk**, and what protects the portfolio if the softer market arrives.

## 2. Results side by side

| Metric | Peak season push | Margin discipline | Softer market |
|---|---:|---:|---:|
| EBITDA | AED 469m (+AED 94.5m) | AED 427m (+AED 52.3m) | AED 288m (−AED 85.8m) |
| EBITDA margin | 38.7% (+3.4 pts) | 40.2% (+4.9 pts) | 31.4% (−3.9 pts) |
| Value created (EV) | +AED 1.32bn | +AED 732m | −AED 1.20bn |
| Five-year NPV (9.5% WACC, after 9% UAE CT) | +AED 147m | +AED 81.6m | −AED 264m |
| IRR / payback | 40.1% / 27 months | 39.8% / 26 months | n/a |
| Revenue | +AED 151m | ±AED 0 | −AED 143m |
| Working capital | +AED 11.7m | ±AED 0 | −AED 11.2m |
| Guest satisfaction index | ±0 pts | **−2.4 pts** | ±0 pts |
| Direct booking share | ±0 pts | **+12 pts** | ±0 pts |
| Board confidence | 78/100 | 78/100 | 68/100 |

## 3. What actually drives each plan

**Peak season push** is almost a single bet. Its EBITDA bridge:

| Step | EBITDA impact |
|---|---:|
| Occupancy (at base rate) | +AED 65.1m |
| Average daily rate | +AED 20.5m |
| F&B spend per occupied room | +AED 6.3m |
| Interaction effects | +AED 2.6m |

Occupancy delivers **69%** of the movement, the same lever that collapses in the softer market (−5.5 pts). The upside and the downside are the same exposure.

**Margin discipline** is spread across four cost levers, none of which depend on demand:

| Step | EBITDA impact |
|---|---:|
| Distribution cost (OTA mix) | +AED 22.4m |
| F&B cost ratio | +AED 12.3m |
| Rooms labour per occupied room | +AED 9.7m |
| Energy per available room-night | +AED 7.9m |

Shifting bookings from OTAs to direct channels (+12 pts direct share) is 43% of the gain. The cost of the plan is visible in the scorecard: guest satisfaction slips 2.4 points, which is the trade-off to manage, not ignore.

## 4. Where the next dirham goes

The engine ranks every lever by the value of a further 10% move. Under both plans the top five are the same, and three are cheap and fast:

| Lever | Value created | One-off cost | Payback | Owner |
|---|---:|---:|---:|---|
| Occupancy (at base rate) | +AED 872m to 897m | AED 88.8m | 16–17 months | Commercial Director |
| Average daily rate | +AED 358m to 379m | AED 51.8m | 23–24 months | Revenue Management |
| F&B cost ratio | +AED 228m to 260m | AED 16.5m | 11–12 months | F&B Director |
| Distribution cost (OTA mix) | +AED 146m to 167m | AED 16.8m | 17–19 months | Digital & CRM |
| Rooms labour per occupied room | +AED 150m to 159m | AED 16.0m | 17–18 months | Operations |

Occupancy is the largest lever but also the most expensive to buy and the most exposed to the market. The F&B cost ratio pays back in under a year.

## 5. Recommendation

1. **Approve Margin discipline first.** It earns almost the same IRR (39.8% vs 40.1%) and payback (26 vs 27 months) as the growth plan, but its four cost levers do not depend on demand and it needs no extra working capital, so it is far less exposed if the downside case arrives.
2. **Make guest satisfaction a gating KPI.** The −2.4 pt drop is the real risk in this plan. Set a floor (for example 88 points), review it monthly, and pause the labour and F&B levers if it is breached.
3. **Stage the growth plan behind a demand trigger.** Release the occupancy and rate spend (AED 88.8m and AED 51.8m one-off) only when forward bookings confirm the season, so the AED 1.32bn upside is not bought with money the softer market would destroy.
4. **Run it as a programme, not a spreadsheet.** Each lever already has an owner in the model. Load the selected levers into the Value Plan tab's 100-day value-creation tracker, set Day 30/60/100 milestones, and enter monthly actuals so the planned-vs-realised bridge shows what has been banked.

## 6. Reproduce it

```bash
node bin/value-memo.js --sector hospitality --scenario "Peak season push"
node bin/value-memo.js --sector hospitality --scenario "Margin discipline"
node bin/value-memo.js --sector hospitality --scenario "Softer market"
```

Each command prints the full board memo (recommendation, bridge, lever ranking, risks and scorecard) used above. In the [live app](https://pemalahmad.github.io/ebitda-value-lever-simulator/), open **Value Plan**, choose **Hospitality**, and load each scenario to see the same bridges as waterfall charts, with the sensitivity summary and business case beside them.
