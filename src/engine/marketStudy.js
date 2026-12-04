// Two studies over every bundled GCC listing, built by scripts/build-market-study.mjs after each price refresh:
//
//  breadth   how many listings take part in a move: the share above their 50- and 200-day averages,
//            advancers against decliners and new 52-week highs against lows, per country and for the region.
//  evidence  how often each chart indicator, the composite at every indicator count, and the scoreboard's two
//            price inputs were right on bars held out of the fitting, pooled across listings.
//
// Pure functions over [{ id, country, bars }] with bars as { time, open?, high?, low?, close, volume? }.
import { INDICATORS, compositeScores, hitRate, indicatorSignals, scoreVotes } from './charts/signals.js';
import { normalCdf } from './overview.js';

const DAY = 86_400_000;
const iso = (time) => new Date(time).toISOString().slice(0, 10);

/** Simple moving average of the last `n` values ending at each index; null until n values exist. */
function trailingMean(values, n) {
  const out = Array(values.length).fill(null);
  let sum = 0;
  for (let i = 0; i < values.length; i += 1) {
    sum += values[i];
    if (i >= n) sum -= values[i - n];
    if (i >= n - 1) out[i] = sum / n;
  }
  return out;
}

/** Per bar: 1 when the close is above every close of the previous `n` bars, −1 when below every one, else 0. Needs n earlier bars. */
function extremes(closes, n) {
  return closes.map((c, i) => {
    if (i < n) return 0;
    let hi = -Infinity;
    let lo = Infinity;
    for (let k = i - n; k < i; k += 1) { if (closes[k] > hi) hi = closes[k]; if (closes[k] < lo) lo = closes[k]; }
    return c > hi ? 1 : c < lo ? -1 : 0;
  });
}

/**
 * Breadth per group ('GCC' and each country code): { dates, n, above50, above200, adv, dec, highs, lows }, one entry
 * per session over the last `sessions` dates on which any listing in the group traded.
 *  n          listings with a 50-day reading that day (a listing counts from its latest bar, if under `stale` days old)
 *  above50    share of those above their 50-day average; above200 the same over listings with 200 bars (null if none)
 *  adv, dec   listings that closed up or down that day (only those that traded that day)
 *  highs, lows  listings closing above or below every close of the previous 252 sessions (only those that traded)
 * Every value uses bars up to that day only.
 */
export function marketBreadth(listings, { fast = 50, slow = 200, year = 252, sessions = 260, stale = 7 } = {}) {
  const prepared = listings.filter((l) => l?.bars?.length >= fast).map((l) => {
    const closes = l.bars.map((b) => b.close);
    return { country: l.country, times: l.bars.map((b) => b.time), closes, fast: trailingMean(closes, fast), slow: trailingMean(closes, slow), extreme: extremes(closes, year) };
  });
  const groups = { GCC: prepared };
  for (const p of prepared) (groups[p.country] ??= []).push(p);
  const out = {};
  for (const [name, members] of Object.entries(groups)) {
    const calendar = [...new Set(members.flatMap((m) => m.times))].sort((a, b) => a - b).slice(-sessions);
    const g = { dates: [], n: [], above50: [], above200: [], adv: [], dec: [], highs: [], lows: [] };
    const at = members.map(() => -1);
    for (const day of calendar) {
      let n = 0, up50 = 0, n200 = 0, up200 = 0, adv = 0, dec = 0, highs = 0, lows = 0;
      members.forEach((m, k) => {
        while (at[k] + 1 < m.times.length && m.times[at[k] + 1] <= day) at[k] += 1;
        const i = at[k];
        if (i < 0 || day - m.times[i] > stale * DAY) return;
        if (m.fast[i] != null) { n += 1; if (m.closes[i] > m.fast[i]) up50 += 1; }
        if (m.slow[i] != null) { n200 += 1; if (m.closes[i] > m.slow[i]) up200 += 1; }
        if (m.times[i] !== day || i === 0) return;
        if (m.closes[i] > m.closes[i - 1]) adv += 1; else if (m.closes[i] < m.closes[i - 1]) dec += 1;
        if (m.extreme[i] === 1) highs += 1; else if (m.extreme[i] === -1) lows += 1;
      });
      g.dates.push(iso(day));
      g.n.push(n);
      g.above50.push(n ? up50 / n : null);
      g.above200.push(n200 ? up200 / n200 : null);
      g.adv.push(adv);
      g.dec.push(dec);
      g.highs.push(highs);
      g.lows.push(lows);
    }
    out[name] = g;
  }
  return out;
}

// The regime rules, in the order they are tried. `hi` and `lo` are the two shares that define participation.
const HI = 0.6;
const LO = 0.4;
export const BREADTH_REGIMES = [
  { name: 'Broad advance', tone: 'pos', rule: `${HI * 100}% or more above both averages`, test: (a50, a200) => a200 >= HI && a50 >= HI },
  { name: 'Pullback in an uptrend', tone: '', rule: `${HI * 100}% or more above the 200-day, ${LO * 100}% or fewer above the 50-day`, test: (a50, a200) => a200 >= HI && a50 <= LO },
  { name: 'Rebound in a downtrend', tone: '', rule: `${LO * 100}% or fewer above the 200-day, ${HI * 100}% or more above the 50-day`, test: (a50, a200) => a200 <= LO && a50 >= HI },
  { name: 'Broad decline', tone: 'neg', rule: `${LO * 100}% or fewer above both averages`, test: (a50, a200) => a200 <= LO && a50 <= LO },
  { name: 'Mixed', tone: '', rule: 'anything between', test: () => true },
];

/** The latest reading of one breadth group, its change over `back` sessions and the regime the rules give it. */
export function breadthRead(group, back = 21) {
  const last = (group?.dates?.length ?? 0) - 1;
  if (last < 0) return null;
  const a50 = group.above50[last];
  const a200 = group.above200[last];
  const diff = (xs) => (last - back >= 0 && xs[last] != null && xs[last - back] != null ? xs[last] - xs[last - back] : null);
  const match = a50 == null || a200 == null ? null : BREADTH_REGIMES.find((r) => r.test(a50, a200));
  return { date: group.dates[last], n: group.n[last], above50: a50, above200: a200, change50: diff(group.above50), change200: diff(group.above200),
    adv: group.adv[last], dec: group.dec[last], highs: group.highs[last], lows: group.lows[last], netHighs: group.highs[last] - group.lows[last],
    regime: match?.name ?? null, tone: match?.tone ?? '' };
}

// ---------- evidence ----------
const MIN_BARS = 260;   // enough for the 200-day average and a holdout after it
const hasRange = (bars) => bars.length >= MIN_BARS && bars.every((b) => Number.isFinite(b.high) && Number.isFinite(b.low));
const tally = () => ({ calls: 0, hits: 0, rate: null });
const add = (into, part) => { into.calls += part.calls; into.hits += part.hits; };
const close = (t) => { t.rate = t.calls ? t.hits / t.calls : null; return t; };

/** Pooled { train, holdout } for one vote series per listing. */
function pooled(sets, votesOf, opts) {
  const train = tally();
  const holdout = tally();
  for (const set of sets) {
    const r = hitRate(set.bars, votesOf(set), opts);
    add(train, r.train);
    add(holdout, r.holdout);
  }
  return { train: close(train), holdout: close(holdout) };
}

/**
 * Hit rates pooled over every listing with open, high and low prices and at least 260 bars.
 *  baseline    always buying: the share of holdout windows that rose
 *  indicators  each indicator's pooled training and holdout hit rate and its edge over the baseline
 *  path        indicators added one at a time, each step taking the one that most improves the pooled *training*
 *              hit rate of the composite; `holdout` is what that set did on bars it never saw
 *  best        the indicator count with the highest holdout hit rate
 */
export function indicatorEvidence(listings, { horizon = 10, split = 0.65, threshold = 0.2 } = {}) {
  const opts = { horizon, split };
  const sets = listings.filter((l) => hasRange(l.bars)).map((l) => ({ bars: l.bars, signals: indicatorSignals(l.bars) }));
  const baseline = pooled(sets, (s) => s.bars.map(() => 1), opts).holdout;
  const indicators = INDICATORS.map((x) => {
    const r = pooled(sets, (s) => s.signals[x.id].votes, opts);
    return { id: x.id, ...r, edge: r.holdout.rate != null && baseline.rate != null ? r.holdout.rate - baseline.rate : null };
  });
  const chosen = [];
  const path = [];
  while (sets.length && chosen.length < INDICATORS.length) {
    let pick = null;
    for (const { id } of INDICATORS) {
      if (chosen.includes(id)) continue;
      const ids = [...chosen, id];
      const r = pooled(sets, (s) => scoreVotes(compositeScores(s.signals, ids), threshold), opts);
      const key = r.train.rate ?? -1;
      if (!pick || key > pick.key) pick = { key, id, r };
    }
    chosen.push(pick.id);
    path.push({ count: chosen.length, added: pick.id, train: pick.r.train, holdout: pick.r.holdout });
  }
  const best = path.reduce((b, step) => ((step.holdout.rate ?? -1) > (path[b - 1]?.holdout.rate ?? -1) ? step.count : b), path.length ? 1 : 0);
  return { listings: sets.length, skipped: listings.length - sets.length, bars: sets.reduce((a, s) => a + s.bars.length, 0), horizon, split, threshold, baseline, indicators, path, best };
}

/**
 * The scoreboard's momentum input as a call per bar: s = Φ(z), z = ln(P ÷ P₋ₙ) ÷ (σ √n) with σ the daily volatility of
 * the 60 sessions before the move. Buy at s ≥ `buy`, sell at s ≤ `sell`, otherwise no call. Uses bars up to each day only.
 */
export function momentumVotes(bars, n = 21, { buy = 0.6, sell = 0.4 } = {}) {
  const c = bars.map((b) => b.close);
  return c.map((_, end) => {
    if (end - n < 1) return 0;
    const before = c.slice(Math.max(0, end - n - 60), end - n + 1);
    const rets = before.slice(1).map((x, i) => Math.log(x / before[i])).filter(Number.isFinite);
    if (rets.length < 20) return 0;
    const mean = rets.reduce((s, x) => s + x, 0) / rets.length;
    const sigma = Math.sqrt(rets.reduce((s, x) => s + (x - mean) ** 2, 0) / (rets.length - 1)) * Math.sqrt(n);
    if (!(sigma > 0)) return 0;
    const s = normalCdf(Math.log(c[end] / c[end - n]) / sigma);
    return s >= buy ? 1 : s <= sell ? -1 : 0;
  });
}

/** The scoreboard's two price inputs (momentum and the ten-indicator chart composite), scored `horizon` sessions ahead. */
export function scoreboardEvidence(listings, { horizon = 21, split = 0.65, threshold = 0.2 } = {}) {
  const opts = { horizon, split };
  const ids = INDICATORS.map((x) => x.id);
  const sets = listings.filter((l) => hasRange(l.bars)).map((l) => ({ bars: l.bars }));
  const baseline = pooled(sets, (s) => s.bars.map(() => 1), opts).holdout;
  const withEdge = (r) => ({ ...r, edge: r.holdout.rate != null && baseline.rate != null ? r.holdout.rate - baseline.rate : null });
  return { listings: sets.length, horizon, split, baseline,
    momentum: withEdge(pooled(sets, (s) => momentumVotes(s.bars, horizon), opts)),
    trend: withEdge(pooled(sets, (s) => scoreVotes(compositeScores(indicatorSignals(s.bars), ids), threshold), opts)) };
}
