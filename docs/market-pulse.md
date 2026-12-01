# Market Pulse

The **Live Market** tab, built for an investment manager in Dubai: one read before the investment committee on what moved,
what it means for a Dubai real-estate, hospitality, retail and logistics portfolio, and what the local papers are saying,
with a journal that holds each decision to account. **It is a reading aid, not investment advice.**

## Widgets

| Widget | What it answers |
|---|---|
| **Alert rules** | Conditions you set and switch on or off: a deal's stated size against a portfolio sector's value, a market move over 1 day, 1 week or 1 month in percent or standard deviations (the log move over the daily volatility of the 60 trading days before it, scaled by √days), a GCC fund move by fund and direction, the marked portfolio's change, or words in headlines from the last 3 days. Each rule shows its current reading, so a quiet rule shows how far it is from firing. Firing rules put an ALERT marker on the deals, fund moves (also in the Quant Lab), market rows and headlines they point at. Rules stay in the browser; five examples are loaded until you change them. |
| **Top signals** | Which moves crossed a threshold today, ranked Act now / Watch / Tailwind, each with why it matters here and the data or headlines behind it. |
| **Markets** | DFM, Tadawul, MSCI UAE, Emaar, Emaar Development, Emirates NBD, DEWA, Salik; S&P 500, STOXX 600, Nikkei, emerging markets; Brent, gold, copper; the dollar index (the dirham is pegged to it), EUR/USD, the US 10-year yield; VIX and dry-bulk freight. 1-day, 1-week, 1-month and 3-month change with a 3-month trend line. |
| **Trade, maritime and logistics** | The Strait of Hormuz, the Red Sea and Bab el-Mandeb, and the Suez Canal: headlines in the last 3 days, why each matters to the Gulf, with freight and oil alongside. |
| **Country movement** | Which countries are in the news this week, on which theme, and whether the story is building (more in the last 2 days than the rest of the week). Click a country to filter the news. |
| **News by theme** | Local and trade headlines sorted into resilience, security, economy, resources, infrastructure and society, linked to the original articles. |
| **Decision journal** | The call before you make it: stance (Buy, Add, Hold, Trim, Exit, Wait), conviction, horizon, thesis, what would change your mind, the signals it rests on, a pre-commitment checklist and a review date. Market levels are saved with each note so a review shows what has moved since. Notes stay in the browser; export and import them as JSON. |

## Signals and their thresholds

| Signal | Fires when | Why it matters in Dubai |
|---|---|---|
| Oil | Brent moves 10% or more in a month | GCC budgets, liquidity and government-linked demand vs inflation, freight and airline costs |
| Rates | US 10-year yield moves 25 bp or more in a month | The dirham peg imports US rates into mortgages, development finance and cap rates |
| Dollar | Dollar index moves 3% or more in a month | What AED assets cost European, British and Asian buyers and visitors |
| Risk-off | VIX at 25 or above | IPO windows and foreign inflows slow; liquidity matters more |
| UAE vs US equities | DFM (or MSCI UAE when the DFM month is unavailable) leads or lags the S&P 500 by 5 points in a month | Local sentiment for listings and capital recycling |
| Property bellwether | Emaar moves 10% or more in a month | Off-plan sentiment and developer financing |
| Freight | Dry-bulk freight moves 15% or more in a month | Construction-material and import costs, logistics demand |
| Chokepoints | 3 or more headlines on a chokepoint in 3 days (8 or more: Act now) | Oil flows, Jebel Ali, Asia–Europe container routes, insurance |
| Regional security | 6 or more Gulf or Iran security headlines in 3 days | Tourism, insurance and buyer sentiment move before fundamentals |

## Sources and refresh

`npm run pulse` (`scripts/fetch-pulse.mjs`) writes `data/pulse/pulse.json`. CI runs it before every build on `main`, every
15 minutes during GCC trading hours (05:00–12:59 UTC, Sunday to Friday) and every 6 hours otherwise; the committed snapshot
is the fallback. Each build also publishes the snapshot as `live/pulse.json`. An open Live Market page re-reads it once a
minute (a 304 when unchanged) and when the tab comes back into view, swaps in newer data and flashes the prices that moved.

## Portfolio, marked to market

`src/engine/marks.js` moves each modelled sector with listed peers: **marked EV = modelled EV × (1 + average peer move over the
period)**, for 1 day, 1 week, 1 month or 3 months.

| Sector | Peer | Why |
|---|---|---|
| Real estate & land | Emaar Development | Listed pure-play Dubai developer |
| Hospitality | Emaar Properties | Owns Address, Vida and other Dubai hotels |
| Leisure & entertainment | Emaar Properties | Runs Dubai Mall attractions and venues |
| Retail & asset management | Emaar Properties | Absorbed Emaar Malls, the Dubai Mall owner |
| Community management | MSCI UAE fund | No listed peer, so the broad UAE market |
| Integrated urban services | DEWA and Salik (average) | The listed utility and toll operators |

Peers move one-for-one: no leverage, beta or private-market discount. A sector whose peers have no price for the period is
held at its modelled value and counted as unpriced. It is a mark, not a valuation.

**Since your last visit** stores the last prices and deal links in the browser (`localStorage`, key `vls.visit.v1`). On the
next visit it lists new deals, price moves largest first, and the portfolio change: each sector's average peer move between
the two visits applied to its modelled value. The comparison point is held for the browser session; **Mark as seen** resets it.

## Deal flow

`src/engine/deals.js` reads deals out of the headlines with plain keyword rules you can audit:

- **Kind:** acquire/merger/stake (M&A), IPO/listing/debut, bond/sukuk/loan/raises + amount (financing), contract/agreement/tender,
  launch/unveil + a project noun in a tracked sector (project launch), profit/revenue/results. Prizes, charity, festivals and
  questions are excluded.
- **Size:** "$1.2bn", "AED 3.5 billion", "Dh2bn", "SAR 5bn", "$90mln" are converted to AED at pegged rates (USD 3.6725,
  SAR 0.9793, QAR 1.0089, KWD 11.95, BHD 9.74, OMR 9.54).
- **One story, one deal:** rewordings within four days (most words shared) or the same kind at the same AED size (±3%) count
  once, with the number of reports. Cumulative figures ("contracts hit $21.8bn") can still overlap a single award.
- **What it touches:** sector words map to the portfolio's six sectors; Emaar, Emaar Development, Emirates NBD, DEWA and
  Salik map to their tracked listings. Each deal shows the sector's share of modelled portfolio EV, the deal's size against
  that sector's value, and the listing's 1-day and 1-month move.

- **Prices:** Yahoo Finance delayed quotes. The DFM and Tadawul indices only publish monthly history on this source,
  and it currently stops in March 2025, so they show today's level and daily move only. Changes are never computed
  against a point that is not really a month (or three months) back.
- **News:** Gulf News, The National and Arabian Business feeds; Khaleej Times, WAM and Zawya through Google News
  (their own feeds block automated readers); gCaptain and Splash247 for shipping; a Google News search for the three
  chokepoints. Only headlines, links, publisher names and dates are stored, never article text.
- **If a source fails,** its last good data is kept and the Sources card marks it.
- **World Monitor** (worldmonitor.app) is linked for live maps of conflicts, shipping and flights. Its API needs a
  key; with one, its maritime and country-risk data can be added to the collector.
