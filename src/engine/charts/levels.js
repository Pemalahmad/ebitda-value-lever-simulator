// Volume profile, level reader, confluence zones and SMC targets.
import { atr as atrSeries, resample, swings } from './series.js';
import { structure, orderBlocks, fairValueGaps, liquidityPools } from './smc.js';

const round3 = (x) => Math.round(x * 1000) / 1000;

// Each bar's volume is spread evenly across the bins its low–high range covers.
// POC = busiest bin (its midpoint); value area = bins around POC holding ≥ 70% of volume.
export function volumeProfile(bars, bins = 48) {
  if (!bars.length) return null;
  const min = Math.min(...bars.map((b) => b.low));
  const max = Math.max(...bars.map((b) => b.high));
  const width = (max - min) / bins || 1e-9;
  const edges = Array.from({ length: bins }, (_, k) => ({ low: min + k * width, high: min + (k + 1) * width, volume: 0 }));
  let total = 0;
  for (const b of bars) {
    if (!(b.volume > 0)) continue;
    const lo = Math.min(bins - 1, Math.floor((b.low - min) / width));
    const hi = b.high === b.low ? lo : Math.max(lo, Math.min(bins - 1, Math.ceil((b.high - min) / width) - 1));
    const share = b.volume / (hi - lo + 1);
    for (let k = lo; k <= hi; k += 1) edges[k].volume += share;
    total += b.volume;
  }
  if (!total) return null;
  let poc = 0;
  edges.forEach((e, k) => { if (e.volume > edges[poc].volume) poc = k; });
  let lo = poc;
  let hi = poc;
  let inside = edges[poc].volume;
  while (inside < total * .7 && (lo > 0 || hi < bins - 1)) {
    const below = lo > 0 ? edges[lo - 1].volume : -1;
    const above = hi < bins - 1 ? edges[hi + 1].volume : -1;
    if (above > below) { hi += 1; inside += above; } else { lo -= 1; inside += below; }
  }
  return { bins: edges, poc: (edges[poc].low + edges[poc].high) / 2, val: edges[lo].low, vah: edges[hi].high };
}

// Everything the detectors share, built once per listing.
export function chartContext(bars) {
  const pivots = swings(bars, 2);
  const atr = atrSeries(bars);
  const events = structure(bars, pivots);
  return {
    pivots, atr, events,
    blocks: orderBlocks(bars, events),
    fvgs: fairValueGaps(bars),
    pools: liquidityPools(bars, pivots, atr),
    weekly: resample(bars, 'W'),
    monthly: resample(bars, 'M'),
  };
}

const roundStep = (price) => (price < 5 ? .5 : price < 20 ? 1 : price < 100 ? 5 : 10);
const previousBar = (series, time) => {
  let k = -1;
  while (k + 1 < series.length && series[k + 1].time <= time) k += 1;
  return k > 0 ? series[k - 1] : null;
};

// Level reader: candidate levels known at bar i, scored by touches, recency, timeframe weight
// and the share of trailing-120-bar volume traded at the level. Top 4 above and top 4 below the close.
export function levelsAt(bars, i, ctx) {
  const window = bars.slice(Math.max(0, i - 119), i + 1);
  const profile = volumeProfile(window);
  const avgRange = window.reduce((s, b) => s + b.high - b.low, 0) / window.length;
  const a = ctx.atr[i] ?? avgRange;
  const candidates = [];
  const recentPivots = ctx.pivots.filter((p) => p.known <= i).slice(-12);
  for (const p of recentPivots) candidates.push({ price: p.price, type: p.kind === 'high' ? 'swing-high' : 'swing-low', base: Math.max(0, 1 - (i - p.index) / 120), weight: 1 });
  if (profile) {
    candidates.push({ price: profile.poc, type: 'poc', base: 1, weight: 1 });
    candidates.push({ price: profile.vah, type: 'vah', base: 1, weight: 1 });
    candidates.push({ price: profile.val, type: 'val', base: 1, weight: 1 });
  }
  const week = previousBar(ctx.weekly, bars[i].time);
  if (week) candidates.push({ price: week.high, type: 'week-high', base: 1, weight: 1.5 }, { price: week.low, type: 'week-low', base: 1, weight: 1.5 });
  const month = previousBar(ctx.monthly, bars[i].time);
  if (month) candidates.push({ price: month.high, type: 'month-high', base: 1, weight: 2 }, { price: month.low, type: 'month-low', base: 1, weight: 2 });
  const step = roundStep(bars[i].close);
  candidates.push({ price: Math.floor(bars[i].close / step) * step, type: 'round', base: 0, weight: 1 },
    { price: Math.ceil(bars[i].close / step) * step, type: 'round', base: 0, weight: 1 });
  const total = profile ? profile.bins.reduce((s, x) => s + x.volume, 0) : 0;
  const scored = candidates.map(({ price, type, base, weight }) => {
    const touches = window.filter((b) => b.low <= price + .1 * a && b.high >= price - .1 * a).length;
    const bin = profile?.bins.find((x) => price >= x.low && price <= x.high);
    const share = total && bin ? bin.volume / total : 0;
    return { price: round3(price), type, score: round3((touches * .25 + base) * weight + share * 5) };
  });
  const close = bars[i].close;
  const best = (list) => list.sort((x, y) => y.score - x.score || x.price - y.price).slice(0, 4);
  return [...best(scored.filter((l) => l.price > close)), ...best(scored.filter((l) => l.price <= close))]
    .sort((x, y) => y.score - x.score || x.price - y.price);
}

// Cluster levels within half an ATR; a zone needs two different level types.
export function confluenceZones(levels, atrValue) {
  const sorted = [...levels].sort((x, y) => x.price - y.price);
  const groups = [];
  for (const level of sorted) {
    const last = groups.at(-1);
    if (last && level.price - last.at(-1).price <= .5 * atrValue) last.push(level);
    else groups.push([level]);
  }
  return groups
    .map((g) => ({ bottom: g[0].price, top: g.at(-1).price, strength: round3(g.reduce((s, l) => s + l.score, 0)), types: [...new Set(g.map((l) => l.type))].sort() }))
    .filter((z) => z.types.length >= 2)
    .sort((x, y) => y.strength - x.strength);
}

const liveAt = (i, ...marks) => marks.every((m) => m == null || m > i);

// Up to three targets on the profit side, known at bar i: nearest untouched opposing liquidity
// pool, nearest unfilled FVG or unmitigated order block, nearest confluence zone.
export function smcTargets({ side, entry, i }, ctx) {
  const long = side === 'long';
  const beyond = (price) => (long ? price > entry : price < entry);
  const nearest = (items) => items.sort((x, y) => Math.abs(x.price - entry) - Math.abs(y.price - entry))[0];
  const out = [];
  const pool = nearest((ctx.pools ?? []).filter((p) => p.side === (long ? 'buy' : 'sell') && p.known <= i && liveAt(i, p.swept, p.broken, p.superseded) && beyond(p.price))
    .map((p) => ({ price: p.price, kind: 'liquidity' })));
  if (pool) out.push(pool);
  const imbalance = nearest([
    ...(ctx.fvgs ?? []).filter((g) => g.known <= i && liveAt(i, g.filled)).map((g) => ({ price: long ? g.bottom : g.top, kind: 'fvg' })),
    ...(ctx.blocks ?? []).filter((b) => b.known <= i && liveAt(i, b.mitigated, b.invalidated)).map((b) => ({ price: long ? b.bottom : b.top, kind: 'order-block' })),
  ].filter((t) => beyond(t.price)));
  if (imbalance) out.push(imbalance);
  const zone = nearest((ctx.zones ?? []).map((z) => ({ price: long ? z.bottom : z.top, kind: 'zone' })).filter((t) => beyond(t.price)));
  if (zone) out.push(zone);
  return out;
}
