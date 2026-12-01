// Round axis: a step of 1, 2, 2.5 or 5 × 10^k covering [lo, hi] in about `count` intervals.
export function niceScale(lo, hi, count = 5) {
  if (!(hi > lo)) { const pad = Math.abs(lo) * .1 || 1; lo -= pad; hi += pad; }
  const raw = (hi - lo) / count;
  const base = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * base).find((s) => s >= raw);
  const min = Math.floor(lo / step + 1e-9) * step;
  const max = Math.ceil(hi / step - 1e-9) * step;
  const digits = Math.max(0, -Math.floor(Math.log10(step)) + 1);
  const ticks = [];
  for (let t = min; t <= max + step / 2; t += step) ticks.push(Number(t.toFixed(digits)));
  return { min, max, ticks, step };
}

// Calendar ticks for a time axis (ms): whole years, quarters or months, about `count` of them,
// all inside [lo, hi].
export function timeScaleTicks(lo, hi, count = 5) {
  const start = new Date(lo);
  const months = (hi - lo) / (30.44 * 86_400_000);
  const step = [1, 2, 3, 6, 12, 24, 36, 60, 120].find((m) => months / m <= count + 1) ?? 120;
  let year = start.getUTCFullYear();
  let month = start.getUTCMonth();
  if (step >= 12) { month = 0; year = Math.ceil((start.getUTCFullYear() + (start.getUTCMonth() || start.getUTCDate() > 1 ? 1 : 0)) / (step / 12)) * (step / 12); }
  else month = Math.ceil((month + (start.getUTCDate() > 1 ? 1 : 0)) / step) * step;
  const ticks = [];
  for (let t = Date.UTC(year, month, 1); t <= hi; t = Date.UTC(new Date(t).getUTCFullYear(), new Date(t).getUTCMonth() + step, 1)) if (t >= lo) ticks.push(t);
  return ticks;
}
