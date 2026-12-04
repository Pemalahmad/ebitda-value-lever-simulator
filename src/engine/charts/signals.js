// Signal board: each indicator votes buy (1), neutral (0) or sell (−1) on every bar by a stated rule,
// the votes combine into one score, and every vote series can be scored against what price did next.
//
// Why votes are averaged per family first: indicators in one family read the same thing (four trend
// indicators are mostly one trend reading counted four times). Averaging inside each family, then
// across families, stops a stack of similar indicators from outvoting the others. Whether adding an
// indicator helps is an empirical question; hitRate and signalBacktest answer it on held-out bars.
import { rsi, swings } from './series.js';
import { structure } from './smc.js';
import { adx, bollinger, ema, macd, obv, stochastic, supertrend } from './indicators.js';

export const FAMILIES = [['trend', 'Trend'], ['momentum', 'Momentum'], ['volatility', 'Volatility'], ['volume', 'Volume'], ['structure', 'Market structure']];

export const INDICATORS = [
  { id: 'ema200', name: 'Price vs EMA 200', family: 'trend', rule: 'Buy above the 200-day EMA, sell below it.' },
  { id: 'emaCross', name: 'EMA 20 / 50', family: 'trend', rule: 'Buy while the 20 EMA is above the 50 EMA, sell while below.' },
  { id: 'macd', name: 'MACD 12/26/9', family: 'trend', rule: 'Buy while MACD is above its signal line, sell while below.' },
  { id: 'supertrend', name: 'Supertrend 10, 3', family: 'trend', rule: 'Buy while price is above the trailing ATR band, sell while below.' },
  { id: 'adx', name: 'ADX / DMI 14', family: 'trend', rule: 'Neutral when ADX is under 20 (no trend); otherwise buy if +DI leads, sell if −DI leads.' },
  { id: 'rsi', name: 'RSI 14', family: 'momentum', rule: 'Buy above 55, sell below 45, neutral between (momentum reading).' },
  { id: 'stoch', name: 'Stochastic 14, 3', family: 'momentum', rule: 'Buy when %K is above %D and below 80; sell when %K is below %D and above 20.' },
  { id: 'bollinger', name: 'Bollinger %B 20, 2', family: 'volatility', rule: 'Buy in the top fifth of the bands, sell in the bottom fifth, neutral between.' },
  { id: 'obv', name: 'On-balance volume', family: 'volume', rule: 'Buy while OBV is above its 20-bar EMA (volume confirms), sell while below.' },
  { id: 'smc', name: 'SMC structure', family: 'structure', rule: 'Follow the latest break of structure or change of character.' },
];

const fmt = new Intl.NumberFormat('en', { maximumFractionDigits: 2 });
const sign = (x) => (x > 0 ? 1 : x < 0 ? -1 : 0);
const has = (...values) => values.every((v) => v != null && Number.isFinite(v));

/** Every indicator's series, votes and a reader that describes bar i in words. */
export function indicatorSignals(bars) {
  const c = bars.map((b) => b.close);
  const e20 = ema(c, 20);
  const e50 = ema(c, 50);
  const e200 = ema(c, 200);
  const m = macd(bars);
  const st = supertrend(bars);
  const dmi = adx(bars);
  const r = rsi(bars);
  const so = stochastic(bars);
  const bb = bollinger(bars);
  const ob = obv(bars);
  const obEma = ema(ob, 20);
  const events = structure(bars, swings(bars, 2));
  const smcSide = Array(bars.length).fill(0);
  let k = 0;
  let side = 0;
  for (let i = 0; i < bars.length; i += 1) {
    while (k < events.length && events[k].known <= i) { side = events[k].side === 'bull' ? 1 : -1; k += 1; }
    smcSide[i] = side;
  }
  const pctB = (i) => (has(bb.upper[i], bb.lower[i]) && bb.upper[i] > bb.lower[i] ? (c[i] - bb.lower[i]) / (bb.upper[i] - bb.lower[i]) : null);
  const vote = (fn) => bars.map((_, i) => fn(i));
  return {
    ema200: { series: { ema200: e200 }, votes: vote((i) => (has(e200[i]) ? sign(c[i] - e200[i]) : 0)),
      read: (i) => (has(e200[i]) ? `${fmt.format(c[i])} ${c[i] >= e200[i] ? 'above' : 'below'} EMA 200 (${fmt.format(e200[i])})` : 'Needs 200 bars') },
    emaCross: { series: { ema20: e20, ema50: e50 }, votes: vote((i) => (has(e20[i], e50[i]) ? sign(e20[i] - e50[i]) : 0)),
      read: (i) => (has(e20[i], e50[i]) ? `EMA 20 ${fmt.format(e20[i])} ${e20[i] >= e50[i] ? '>' : '<'} EMA 50 ${fmt.format(e50[i])}` : 'Needs 50 bars') },
    macd: { series: m, votes: vote((i) => (has(m.macd[i], m.signal[i]) ? sign(m.macd[i] - m.signal[i]) : 0)),
      read: (i) => (has(m.hist[i]) ? `Histogram ${fmt.format(m.hist[i])}` : 'Needs 34 bars') },
    supertrend: { series: st, votes: vote((i) => st.dir[i] ?? 0),
      read: (i) => (has(st.line[i]) ? `${st.dir[i] === 1 ? 'Up' : 'Down'}trend, line ${fmt.format(st.line[i])}` : 'Needs 10 bars') },
    adx: { series: dmi, votes: vote((i) => (has(dmi.adx[i]) && dmi.adx[i] >= 20 ? sign(dmi.plus[i] - dmi.minus[i]) : 0)),
      read: (i) => (has(dmi.adx[i]) ? `ADX ${fmt.format(dmi.adx[i])}, +DI ${fmt.format(dmi.plus[i])} / −DI ${fmt.format(dmi.minus[i])}` : 'Needs 28 bars') },
    rsi: { series: { rsi: r }, votes: vote((i) => (has(r[i]) ? (r[i] > 55 ? 1 : r[i] < 45 ? -1 : 0) : 0)),
      read: (i) => (has(r[i]) ? `RSI ${fmt.format(r[i])}` : 'Needs 15 bars') },
    stoch: { series: so, votes: vote((i) => {
      if (!has(so.k[i], so.d[i])) return 0;
      if (so.k[i] > so.d[i] && so.k[i] < 80) return 1;
      if (so.k[i] < so.d[i] && so.k[i] > 20) return -1;
      return 0;
    }), read: (i) => (has(so.k[i], so.d[i]) ? `%K ${fmt.format(so.k[i])}, %D ${fmt.format(so.d[i])}` : 'Needs 16 bars') },
    bollinger: { series: bb, votes: vote((i) => { const b = pctB(i); return b == null ? 0 : b > 0.8 ? 1 : b < 0.2 ? -1 : 0; }),
      read: (i) => { const b = pctB(i); return b == null ? 'Needs 20 bars' : `%B ${fmt.format(b)}`; } },
    obv: { series: { obv: ob, obvEma: obEma }, votes: vote((i) => (has(obEma[i]) ? sign(ob[i] - obEma[i]) : 0)),
      read: (i) => (has(obEma[i]) ? `OBV ${ob[i] >= obEma[i] ? 'above' : 'below'} its 20 EMA` : 'Needs 20 bars') },
    smc: { series: {}, votes: smcSide,
      read: (i) => { const last = events.filter((e) => e.known <= i).at(-1); return last ? `Last ${last.kind} ${last.side === 'bull' ? 'up' : 'down'}` : 'No structure break yet'; } },
  };
}

/** Mean of family means over [{ family, vote }]; families with only neutral votes still count as 0. */
export function combineVotes(entries) {
  const byFamily = new Map();
  for (const { family, vote } of entries) {
    const f = byFamily.get(family) ?? { sum: 0, n: 0 };
    f.sum += vote;
    f.n += 1;
    byFamily.set(family, f);
  }
  if (!byFamily.size) return 0;
  let total = 0;
  for (const { sum, n } of byFamily.values()) total += sum / n;
  return total / byFamily.size;
}

/** Composite score per bar from the chosen indicator ids, in [−1, 1]. */
export function compositeScores(signals, ids) {
  const chosen = INDICATORS.filter((x) => ids.includes(x.id) && signals[x.id]);
  const length = Object.values(signals)[0]?.votes.length ?? 0;
  return Array.from({ length }, (_, i) => combineVotes(chosen.map((x) => ({ family: x.family, vote: signals[x.id].votes[i] }))));
}

export function scoreLabel(score) {
  if (score >= 0.5) return 'Strong buy';
  if (score >= 0.2) return 'Buy';
  if (score <= -0.5) return 'Strong sell';
  if (score <= -0.2) return 'Sell';
  return 'Neutral';
}

/** Turns scores into calls: 1 at or above `threshold`, −1 at or below −threshold, else 0. */
export const scoreVotes = (scores, threshold = 0.2) => scores.map((s) => (s >= threshold ? 1 : s <= -threshold ? -1 : 0));

/**
 * How often a call was right: a buy (sell) on bar i is a hit when close[i + horizon] is above (below) close[i].
 * Neutral bars are not calls. `holdout` counts calls from bar floor(n × split) on. `train` counts calls whose outcome is
 * also known before that bar (i + horizon < split), so no training score uses a holdout price; calls in between count
 * only in `all`.
 */
export function hitRate(bars, votes, { horizon = 10, split = 0.65 } = {}) {
  const start = Math.floor(bars.length * split);
  const tally = () => ({ calls: 0, hits: 0, rate: null });
  const all = tally();
  const train = tally();
  const holdout = tally();
  for (let i = 0; i + horizon < bars.length; i += 1) {
    const v = votes[i];
    if (!v) continue;
    const hit = sign(bars[i + horizon].close - bars[i].close) === v;
    const groups = i >= start ? [all, holdout] : i + horizon < start ? [all, train] : [all];
    for (const t of groups) { t.calls += 1; if (hit) t.hits += 1; }
  }
  for (const t of [all, train, holdout]) t.rate = t.calls ? t.hits / t.calls : null;
  return { all, train, holdout, horizon };
}

/**
 * Does adding indicators help? Starting from none, add at each step the indicator whose inclusion gives
 * the best training hit rate for the composite call, and record the holdout hit rate of that set. If
 * accuracy came from more indicators, holdout would keep rising; when it only fits the past, training
 * climbs while holdout stalls or falls.
 */
export function forwardSelection(bars, signals, { horizon = 10, split = 0.65, threshold = 0.2 } = {}) {
  const pool = INDICATORS.map((x) => x.id).filter((id) => signals[id]);
  const chosen = [];
  const path = [];
  while (chosen.length < pool.length) {
    let best = null;
    for (const id of pool) {
      if (chosen.includes(id)) continue;
      const ids = [...chosen, id];
      const result = hitRate(bars, scoreVotes(compositeScores(signals, ids), threshold), { horizon, split });
      const key = result.train.rate ?? -1;
      if (!best || key > best.key) best = { key, id, ids, result };
    }
    chosen.push(best.id);
    path.push({ added: best.id, ids: best.ids, train: best.result.train, holdout: best.result.holdout, all: best.result.all });
  }
  return path;
}

/**
 * Long/flat test of a score series: long over bar i → i + 1 when score[i] ≥ threshold, otherwise flat.
 * Each switch in or out pays (costBps + slippageBps). Reports the whole run and the holdout from floor(n × split).
 */
export function signalBacktest(bars, scores, { threshold = 0.2, costBps = 8, slippageBps = 5, split = 0.65 } = {}) {
  const start = Math.floor(bars.length * split);
  const unit = (costBps + slippageBps) / 10_000;
  const run = (from) => {
    let equity = 1;
    let pos = 0;
    let switches = 0;
    let held = 0;
    let periods = 0;
    for (let i = from; i + 1 < bars.length; i += 1) {
      const next = scores[i] >= threshold ? 1 : 0;
      if (next !== pos) { equity *= 1 - unit; switches += 1; pos = next; }
      equity *= 1 + pos * (bars[i + 1].close / bars[i].close - 1);
      held += pos;
      periods += 1;
    }
    const first = bars[from]?.close;
    return { netReturn: equity - 1, benchmark: first ? bars.at(-1).close / first - 1 : 0, switches, exposure: periods ? held / periods : 0 };
  };
  return { all: run(0), holdout: run(start) };
}
