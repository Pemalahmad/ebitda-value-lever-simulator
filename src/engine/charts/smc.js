// Smart-money structure on OHLC bars. Every object carries `index` (the bar it refers to)
// and `known` (the bar on which it is confirmed); nothing reads bars after `known`.

const bullish = (b) => b.close > b.open;
const bearish = (b) => b.close < b.open;

// Trend state machine. BOS = close beyond the latest confirmed pivot in the trend's direction
// (the first break also counts as a BOS); CHoCH = close beyond the latest confirmed pivot
// against the trend, which flips the trend. A broken pivot is consumed; only a newer pivot can
// become the next reference on that side.
export function structure(bars, pivots) {
  const events = [];
  let trend = null;
  let usedHigh = -1;
  let usedLow = -1;
  let p = 0;
  let refHigh = null;
  let refLow = null;
  const ordered = [...pivots].sort((a, b) => a.known - b.known || a.index - b.index);
  for (let i = 0; i < bars.length; i += 1) {
    while (p < ordered.length && ordered[p].known <= i) {
      const pivot = ordered[p];
      if (pivot.kind === 'high' && pivot.index > usedHigh) refHigh = pivot;
      if (pivot.kind === 'low' && pivot.index > usedLow) refLow = pivot;
      p += 1;
    }
    const { close } = bars[i];
    if (refHigh && close > refHigh.price) {
      events.push({ kind: trend === 'bear' ? 'CHoCH' : 'BOS', side: 'bull', index: i, known: i, level: refHigh.price, from: refHigh.index });
      trend = 'bull';
      usedHigh = refHigh.index;
      refHigh = null;
    } else if (refLow && close < refLow.price) {
      events.push({ kind: trend === 'bull' ? 'CHoCH' : 'BOS', side: 'bear', index: i, known: i, level: refLow.price, from: refLow.index });
      trend = 'bear';
      usedLow = refLow.index;
      refLow = null;
    }
  }
  return events;
}

// Order block: the last opposite-coloured candle at or before the extreme the breaking leg
// started from (lowest low for a bullish break, highest high for a bearish one).
export function orderBlocks(bars, events) {
  const blocks = [];
  for (const e of events) {
    const bull = e.side === 'bull';
    let extreme = e.from;
    for (let k = e.from; k < e.index; k += 1) {
      if (bull ? bars[k].low < bars[extreme].low : bars[k].high > bars[extreme].high) extreme = k;
    }
    let j = extreme;
    while (j >= Math.max(0, e.from - 10) && !(bull ? bearish(bars[j]) : bullish(bars[j]))) j -= 1;
    if (j < Math.max(0, e.from - 10)) continue;
    const top = bars[j].high;
    const bottom = bars[j].low;
    let mitigated = null;
    let invalidated = null;
    for (let k = e.index + 1; k < bars.length && invalidated == null; k += 1) {
      if (mitigated == null && (bull ? bars[k].low <= top : bars[k].high >= bottom)) mitigated = k;
      if (bull ? bars[k].close < bottom : bars[k].close > top) invalidated = k;
    }
    blocks.push({ side: e.side, index: j, known: e.index, top, bottom, mitigated, invalidated });
  }
  return blocks;
}

// Three-bar imbalance. Bullish when low[i] > high[i-2]; bearish when high[i] < low[i-2].
export function fairValueGaps(bars) {
  const gaps = [];
  for (let i = 2; i < bars.length; i += 1) {
    const a = bars[i - 2];
    const c = bars[i];
    let gap = null;
    if (c.low > a.high) gap = { side: 'bull', index: i - 1, known: i, top: c.low, bottom: a.high };
    else if (c.high < a.low) gap = { side: 'bear', index: i - 1, known: i, top: a.low, bottom: c.high };
    if (!gap) continue;
    gap.filled = null;
    for (let k = i + 1; k < bars.length; k += 1) {
      if (gap.side === 'bull' ? bars[k].low <= gap.bottom : bars[k].high >= gap.top) { gap.filled = k; break; }
    }
    gaps.push(gap);
  }
  return gaps;
}

// Liquidity hunter: two or more same-kind pivots within `tol × ATR` (ATR at the later pivot's
// confirmation) form buy-side (highs) or sell-side (lows) liquidity at their extreme.
// Swept = a later bar trades beyond the pool and closes back inside on that bar.
// Broken = a later close beyond the pool without a sweep (the pool stops being tracked).
function settle(pool, bars, until = bars.length) {
  pool.swept = null;
  pool.broken = null;
  for (let k = pool.known + 1; k < until; k += 1) {
    const b = bars[k];
    if (pool.side === 'buy' ? b.high > pool.price && b.close < pool.price : b.low < pool.price && b.close > pool.price) { pool.swept = k; return; }
    if (pool.side === 'buy' ? b.close > pool.price : b.close < pool.price) { pool.broken = k; return; }
  }
}

export function liquidityPools(bars, pivots, atrSeries, tol = .25) {
  const pools = [];
  const ordered = [...pivots].sort((a, b) => a.known - b.known || a.index - b.index);
  const loose = { high: [], low: [] };
  for (const pivot of ordered) {
    const width = (atrSeries[pivot.known] ?? atrSeries[pivot.index] ?? 0) * tol;
    if (!(width > 0)) { loose[pivot.kind].push(pivot); continue; }
    const side = pivot.kind === 'high' ? 'buy' : 'sell';
    // A pool is fixed once known. A pivot that joins a pool still untouched when the pivot is
    // confirmed retires it at that bar and starts a wider pool, so the past never changes.
    const live = (pool) => pool.superseded == null && (pool.swept ?? Infinity) > pivot.known && (pool.broken ?? Infinity) > pivot.known;
    const open = pools.find((pool) => pool.side === side && live(pool) && Math.abs(pool.price - pivot.price) <= width);
    if (open) {
      open.superseded = pivot.known;
      settle(open, bars, pivot.known + 1);
      pools.push({ side, price: side === 'buy' ? Math.max(open.price, pivot.price) : Math.min(open.price, pivot.price),
        members: [...open.members, pivot.index], known: pivot.known, swept: null, broken: null, superseded: null });
      settle(pools.at(-1), bars);
      continue;
    }
    const partner = [...loose[pivot.kind]].reverse().find((other) => Math.abs(other.price - pivot.price) <= width);
    if (partner) {
      pools.push({ side, price: side === 'buy' ? Math.max(partner.price, pivot.price) : Math.min(partner.price, pivot.price),
        members: [partner.index, pivot.index], known: pivot.known, swept: null, broken: null, superseded: null });
      settle(pools.at(-1), bars);
      loose[pivot.kind] = loose[pivot.kind].filter((other) => other !== partner);
    } else {
      loose[pivot.kind].push(pivot);
    }
  }
  return pools;
}
