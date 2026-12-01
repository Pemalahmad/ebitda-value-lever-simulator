// Higher-timeframe liquidity sweep confirmed by a daily change in state of delivery (CISD).
import { resample, swings } from './series.js';

const bullish = (b) => b.close > b.open;
const bearish = (b) => b.close < b.open;

// An HTF bar sweeps the latest confirmed HTF pivot (trades beyond it, closes back inside).
// After that HTF bar's last session, within `window` daily bars, CISD confirms on the first
// daily close beyond the open of the first candle of the most recent opposing run
// (consecutive candles in the sweep's direction, ending at or before the sweep).
export function htfSweepCisd(daily, unit, { pivotN = 2, window = 10 } = {}) {
  const htf = resample(daily, unit);
  const pivots = swings(htf, pivotN);
  const setups = [];
  // Last daily index belonging to each HTF bar.
  const lastDaily = [];
  let d = 0;
  for (let h = 0; h < htf.length; h += 1) {
    const next = htf[h + 1]?.time ?? Infinity;
    while (d + 1 < daily.length && daily[d + 1].time < next) d += 1;
    lastDaily[h] = d;
  }
  let usedHigh = -1;
  let usedLow = -1;
  for (let h = 0; h < htf.length; h += 1) {
    const known = pivots.filter((p) => p.known < h);
    const high = [...known].reverse().find((p) => p.kind === 'high');
    const low = [...known].reverse().find((p) => p.kind === 'low');
    const bar = htf[h];
    let side = null;
    let pivot = null;
    if (low && low.index > usedLow && bar.low < low.price && bar.close > low.price) { side = 'bull'; pivot = low; usedLow = low.index; }
    else if (high && high.index > usedHigh && bar.high > high.price && bar.close < high.price) { side = 'bear'; pivot = high; usedHigh = high.index; }
    if (!side) continue;
    const end = lastDaily[h];
    const intoSweep = side === 'bull' ? bearish : bullish;
    let j = end;
    while (j >= 0 && !intoSweep(daily[j])) j -= 1;
    if (j < 0) continue;
    while (j - 1 >= 0 && intoSweep(daily[j - 1])) j -= 1;
    const cisdLevel = daily[j].open;
    for (let k = end + 1; k <= Math.min(daily.length - 1, end + window); k += 1) {
      if (side === 'bull' ? daily[k].close > cisdLevel : daily[k].close < cisdLevel) {
        setups.push({ side, htfIndex: h, sweptLevel: pivot.price, sweepExtreme: side === 'bull' ? bar.low : bar.high, cisdIndex: k, cisdLevel, known: k });
        break;
      }
    }
  }
  return setups;
}
