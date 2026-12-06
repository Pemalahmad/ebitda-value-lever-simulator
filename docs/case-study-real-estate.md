# Case study: which plan should a Dubai master developer back first?

A second worked example of the Value Plan tab, this time on the real-estate model. Every number below comes from the app's own engine and can be reproduced with the commands at the end. The [first case study](case-study.md) does the same for hospitality.

> **Illustrative model.** The business is the built-in real-estate case: an illustrative master-developer portfolio in Dubai selling 1,800 units a year. It is not a real company, and the outputs are not investment advice.

## 1. The question

The developer makes **AED 1.26bn EBITDA** on **AED 4.50bn revenue** (28.1% margin), worth **AED 10.11bn** at 8x EV/EBITDA, with **AED 2.61bn** tied up in working capital. The transformation envelope is **AED 400m**. Three cases are on the table:

| Programme | What changes |
|---|---|
| **Launch acceleration** | Sell more, slightly dearer: units launched and sold a year 1,800 → 2,300, average selling price AED 1,850 → AED 1,900 |
| **Value engineering** | Build cheaper and faster at the same sales: construction cost AED 720 → AED 670, infrastructure cost AED 140 → AED 120, construction cycle 30 → 26 months |
| **Market correction** | Not a choice: the downside case if the market turns (price AED 1,850 → AED 1,700, units 1,800 → 1,350) |

The growth plan has the bigger headline. The question is whether it is still the better first move once cash, budget and the downside are counted.

## 2. Results side by side

| Metric | Launch acceleration | Value engineering | Market correction |
|---|---:|---:|---:|
| EBITDA | AED 1.77bn (+AED 504m) | AED 1.43bn (+AED 170m) | AED 716m (−AED 548m) |
| EBITDA margin | 30.9% (+2.7 pts) | 31.9% (+3.8 pts) | 21.1% (−7.1 pts) |
| Enterprise value | +AED 4.03bn | +AED 1.36bn | −AED 4.38bn |
| Working capital | **+AED 629m absorbed** | **−AED 533m released** | −AED 462m released |
| Value created (EV and cash) | +AED 3.40bn | +AED 1.89bn | −AED 3.92bn |
| One-off investment | AED 610m (**AED 210m over the envelope**) | AED 326m | none |
| Five-year NPV (10.0% WACC, after 9% UAE CT) | +AED 358m | **+AED 637m** | −AED 1.24bn |
| IRR / payback | 22.4% / 39 months | **115.9% / 7 months** | n/a |
| Revenue | +AED 1.23bn | no change | −AED 1.10bn |
| Units sold | 2,234 (+434) | 1,800 (no change) | 1,482 (−318) |
| Development gross margin | 41.1% (+1.6 pts) | 43.2% (+3.8 pts) | 34.1% (−5.3 pts) |
| Handover quality index | 92 pts (no change) | **86 pts (−6.4 pts)** | 92 pts (no change) |
| Board verdict / confidence | Approve with conditions, 59/100 | Approve, 90/100 | Do not approve, 68/100 |

Launch acceleration adds three times the EBITDA, but Value engineering has almost twice the NPV. The difference is cash: the growth plan needs AED 610m up front and locks a further AED 629m into working capital, while the cost plan needs AED 326m and frees AED 533m.

## 3. What actually drives each plan

**Launch acceleration** is close to a single bet on volume. Its EBITDA bridge:

| Step | EBITDA impact |
|---|---:|
| Units launched & sold per year | +AED 418m |
| Average selling price | +AED 67.4m |
| Interaction effects | +AED 18.7m |

Units deliver **83%** of the movement. The market correction is the same two levers in reverse (units −AED 376m, price −AED 229m), so the upside and the downside are one exposure.

**Value engineering** does not depend on demand at all:

| Step | EBITDA impact |
|---|---:|
| Construction cost | +AED 122m |
| Infrastructure cost (phasing) | +AED 48.6m |
| Construction cycle | AED 0.0m |

Construction cost is **71%** of the EBITDA gain. The shorter cycle adds nothing to EBITDA; its whole contribution is the working capital it releases. The cost shows in the scorecard: the handover quality index falls 6.4 points to 86, under the 88-point target.

## 4. Where the next dirham goes

The engine ranks every lever by the value of a further 10% move. Under both plans the order is the same:

| Lever | Value created | One-off cost | Payback | Owner |
|---|---:|---:|---:|---|
| Average selling price | +AED 1.92bn to 2.54bn | AED 463m | 20–26 months | Product & Pricing |
| Construction cost | +AED 1.59bn to 2.01bn | AED 259m | 14–18 months | Delivery / PMO |
| Units launched & sold per year | +AED 1.00bn to 1.13bn | AED 175m | 13 months | Sales Director |
| Infrastructure cost (phasing) | +AED 309m to 390m | AED 68.6m | 20–24 months | Master Planning |
| Construction cycle | +AED 240m to 324m | AED 36.0m | cash only | Delivery / PMO |

Selling price is the largest lever and the most sensitive one: a 10% swing moves EBITDA by AED 241m to 313m. It is also the one the developer controls least in a correction. Construction cost is the largest lever fully inside the business. The construction cycle is the cheapest: AED 36.0m buys AED 240m to 324m of value, all of it cash.

## 5. Recommendation

1. **Approve Value engineering first.** It is inside the AED 400m envelope, pays back in 7 months against 39, and its NPV of AED 637m is not exposed to the market: none of its three levers is a sales lever.
2. **Make handover quality a gating KPI.** The drop to 86 points is the real risk in this plan. Hold the 88-point target, review it at each handover, and slow the construction-cost lever before the cycle lever if it is breached, since the cycle saving costs no margin.
3. **Do not approve Launch acceleration as framed.** It is AED 210m over the envelope and absorbs AED 629m of working capital for a 22.4% IRR. Stage it instead: release the AED 485m for volume only against confirmed off-plan sales, and fund part of it from the AED 533m the cost plan frees.
4. **Plan for the correction now.** In that case EBITDA falls to AED 716m and every scorecard target except handover quality is missed. The cost plan is the hedge that can be bought in advance; a lower cost base is worth the same in any market.
5. **Fix what no plan fixes.** In-house sales share stays at 44.4% against a 50.0% target in all three cases. It needs its own initiative.

## 6. Reproduce it

```bash
node bin/value-memo.js --sector realEstate --scenario "Launch acceleration"
node bin/value-memo.js --sector realEstate --scenario "Value engineering"
node bin/value-memo.js --sector realEstate --scenario "Market correction"
```

Each command prints the full board memo used above. Add `--json` to get the same figures as data. In the [live app](https://pemalahmad.github.io/ebitda-value-lever-simulator/), open **Value Plan**, choose **Real Estate & Land**, and load each scenario to see the same bridges as waterfall charts.
