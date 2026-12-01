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
