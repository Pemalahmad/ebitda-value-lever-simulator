// Fixed-rule backtests of three smart-money setup families on daily bars.
import { chartContext, confluenceZones, levelsAt, smcTargets } from './levels.js';
import { htfSweepCisd } from './cisd.js';

export const SETUP_FAMILIES = [['cisd', 'HTF sweep + CISD'], ['obRetest', 'BOS + order-block retest'], ['sweepReversal', 'Liquidity sweep reversal']];
const TIME_STOP = 30;
const MIN_BARS = 60;

// Enter at the open of entryIndex (or at `entry` when given), then walk forward. A stop hit fills at
// the worse of the stop and the bar's open (gaps). Stop wins when
// stop and target fall inside the same bar; after TIME_STOP bars the trade exits at that close.
// An entry inside the bar (entryBarTarget = false) can be stopped on that bar but not reach target,
// since the bar's high or low may have printed before the fill. Returns null when the data ends first.
export function simulateTrade(bars, { side, entryIndex, stop, target, entry = bars[entryIndex]?.open, entryBarTarget = true, riskBasis }, { costBps = 8, slippageBps = 5 } = {}) {
  if (entry == null) return null;
  const long = side === 'long';
  const risk = long ? entry - stop : stop - entry;
  const c = (costBps + slippageBps) / 1e4;
  // A resting order the market gaps through fills at the open, already beyond the stop, and is
  // stopped at once; R is measured against the planned risk (`riskBasis`).
  if (!(risk > 0) && riskBasis > 0) {
    const pnl = -c * 2 * entry;
    return { side, entryIndex, entry, stop, target, exitIndex: entryIndex, exit: entry, reason: 'stop', r: pnl / riskBasis, ret: pnl / entry };
  }
  if (!(risk > 0)) return null;
  for (let k = entryIndex; k < bars.length; k += 1) {
    const b = bars[k];
    let exit = null;
    let reason = null;
    if (long ? b.low <= stop : b.high >= stop) { exit = long ? Math.min(stop, b.open) : Math.max(stop, b.open); reason = 'stop'; }
    else if ((k > entryIndex || entryBarTarget) && (long ? b.high >= target : b.low <= target)) { exit = target; reason = 'target'; }
    else if (k - entryIndex >= TIME_STOP) { exit = b.close; reason = 'time'; }
    if (exit == null) continue;
    const pnl = (long ? exit - entry : entry - exit) - c * (entry + exit);
    return { side, entryIndex, entry, stop, target, exitIndex: k, exit, reason, r: pnl / risk, ret: pnl / entry };
  }
  return null;
}

function stats(trades) {
  let equity = 100;
  let peak = 100;
  let maxDrawdown = 0;
  let gains = 0;
  let losses = 0;
  for (const t of trades) {
    equity *= 1 + t.ret;
    peak = Math.max(peak, equity);
    maxDrawdown = Math.max(maxDrawdown, 1 - equity / peak);
    if (t.ret > 0) gains += t.ret; else losses -= t.ret;
  }
  const n = trades.length;
  return {
    trades: n,
    winRate: n ? trades.filter((t) => t.r > 0).length / n : 0,
    avgR: n ? trades.reduce((s, t) => s + t.r, 0) / n : 0,
    expectancy: n ? trades.reduce((s, t) => s + t.ret, 0) / n : 0,
    netReturn: equity / 100 - 1,
    maxDrawdown,
    profitFactor: losses > 0 ? gains / losses : null,
  };
}

// Candidate signals per family: { k (confirmation bar), side, stop, entryIndex, entry? }.
export function setupCandidates(bars, ctx, htf) {
  const out = { cisd: [], obRetest: [], sweepReversal: [] };
  for (const s of htfSweepCisd(bars, htf)) {
    out.cisd.push({ k: s.cisdIndex, side: s.side === 'bull' ? 'long' : 'short', stop: s.sweepExtreme, entryIndex: s.cisdIndex + 1 });
  }
  for (const e of ctx.events.filter((x) => x.kind === 'BOS')) {
    const block = ctx.blocks.find((b) => b.known === e.index && b.side === e.side);
    // A block broken on an earlier bar is skipped. One broken by the fill bar's own close is still traded: that close is
    // not known at the fill, and dropping those retests would remove only losing trades.
    if (!block || block.mitigated == null || (block.invalidated != null && block.invalidated < block.mitigated)) continue;
    const long = e.side === 'bull';
    const k = block.mitigated;
    const edge = long ? block.top : block.bottom;
    const entry = long ? Math.min(bars[k].open, edge) : Math.max(bars[k].open, edge);
    // Levels and targets come from the bar before the fill: the fill bar's own range is not known yet.
    out.obRetest.push({ k: k - 1, side: long ? 'long' : 'short', stop: long ? block.bottom : block.top, entryIndex: k, entry, inBar: true, riskBasis: block.top - block.bottom });
  }
  for (const p of ctx.pools.filter((x) => x.swept != null)) {
    const k = p.swept;
    const long = p.side === 'sell';
    out.sweepReversal.push({ k, side: long ? 'long' : 'short', stop: long ? bars[k].low : bars[k].high, entryIndex: k + 1 });
  }
  for (const list of Object.values(out)) list.sort((a, b) => a.entryIndex - b.entryIndex);
  return out;
}

export function runSetups(bars, { costBps = 8, slippageBps = 5, split = .65, htf = 'W' } = {}) {
  const empty = () => SETUP_FAMILIES.map(([family]) => ({ family, trades: [], stats: stats([]), holdout: stats([]), equity: [] }));
  if (bars.length < MIN_BARS) return empty();
  const ctx = chartContext(bars);
  const holdoutStart = Math.floor(split * bars.length);
  const all = setupCandidates(bars, ctx, htf);
  return SETUP_FAMILIES.map(([family]) => {
    const trades = [];
    let freeFrom = 0;
    for (const s of all[family]) {
      if (s.entryIndex < freeFrom || s.entryIndex >= bars.length) continue;
      const entry = s.entry ?? bars[s.entryIndex].open;
      const gapped = s.riskBasis > 0 && (s.side === 'long' ? entry <= s.stop : entry >= s.stop);
      const risk = gapped ? s.riskBasis : Math.abs(entry - s.stop);
      const floor = .25 * (ctx.atr[s.entryIndex - 1] ?? 0);
      if (!(risk > 0) || risk < floor) continue;
      const zones = confluenceZones(levelsAt(bars, s.k, ctx), ctx.atr[s.k] ?? risk);
      const first = smcTargets({ side: s.side, entry, i: s.k }, { ...ctx, zones })[0];
      const dir = s.side === 'long' ? 1 : -1;
      const target = first && Math.abs(first.price - entry) >= risk ? first.price : entry + dir * 2 * risk;
      const trade = simulateTrade(bars, { side: s.side, entryIndex: s.entryIndex, entry, stop: s.stop, target, entryBarTarget: !s.inBar, riskBasis: s.riskBasis }, { costBps, slippageBps });
      if (!trade) continue;
      trades.push(trade);
      freeFrom = trade.exitIndex + 1;
    }
    let equity = 100;
    const curve = trades.map((t) => ({ x: bars[t.exitIndex].time, y: (equity *= 1 + t.ret) }));
    return { family, trades, stats: stats(trades), holdout: stats(trades.filter((t) => t.entryIndex >= holdoutStart)), equity: curve };
  });
}
