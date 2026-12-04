// Pure helpers for the Charts canvas: visible range, zoom, pan, price scale and axis ticks.
// A view is { start, end } in bar indices (end exclusive, fractional while zooming).

const MIN_BARS = 20;
const clampView = (start, span, count) => {
  const s = Math.max(0, Math.min(start, count - span));
  return { start: s, end: s + span };
};

export function initialView(count) {
  const span = Math.min(count, 120);
  return { start: count - span, end: count };
}

// Scale the span by `factor` around `anchor` (0 = left edge, 1 = right edge of the plot).
export function zoomView(view, count, factor, anchor = 1) {
  const span = view.end - view.start;
  const next = Math.max(Math.min(MIN_BARS, count), Math.min(count, span * factor));
  const pivot = view.start + span * anchor;
  return clampView(pivot - next * anchor, next, count);
}

export function panView(view, count, deltaBars) {
  return clampView(view.start + deltaBars, view.end - view.start, count);
}

export const visibleRange = (bars, view) => [Math.max(0, Math.floor(view.start)), Math.min(bars.length, Math.ceil(view.end))];

export function priceScale(bars, view, pad = .06) {
  const [from, to] = visibleRange(bars, view);
  let min = Infinity;
  let max = -Infinity;
  for (let i = from; i < to; i += 1) { min = Math.min(min, bars[i].low); max = Math.max(max, bars[i].high); }
  if (!Number.isFinite(min)) return { min: 0, max: 1 };
  const room = (max - min || max * .01 || 1) * pad;
  return { min: min - room, max: max + room };
}

export function niceTicks(min, max, target = 6) {
  const raw = (max - min) / target;
  if (!(raw > 0)) return [min];
  const base = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * base).reduce((best, s) => (Math.abs(s - raw) < Math.abs(best - raw) ? s : best));
  const ticks = [];
  const digits = Math.max(0, -Math.floor(Math.log10(step)) + 2);
  for (let t = Math.ceil(min / step) * step; t <= max + 1e-12; t += step) ticks.push(Number(t.toFixed(digits)));
  return ticks;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// Label the first bar of each year, month or week depending on how much time is visible,
// keeping at least 80 px between labels.
export function timeTicks(bars, view, width) {
  const [from, to] = visibleRange(bars, view);
  if (to - from < 2) return [];
  const days = (bars[to - 1].time - bars[from].time) / 86_400_000;
  const mode = days > 900 ? 'year' : days > 75 ? 'month' : 'day';
  const key = (d) => (mode === 'year' ? d.getUTCFullYear() : mode === 'month' ? d.getUTCFullYear() * 12 + d.getUTCMonth() : Math.floor(d.getTime() / 86_400_000));
  const label = (d) => (mode === 'year' ? String(d.getUTCFullYear()) : mode === 'month' ? `${MONTHS[d.getUTCMonth()]} ${String(d.getUTCFullYear()).slice(2)}` : `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`);
  const pxPerBar = width / (view.end - view.start);
  const out = [];
  let lastKey = null;
  let lastX = -Infinity;
  for (let i = from; i < to; i += 1) {
    const d = new Date(bars[i].time);
    const k = key(d);
    if (k === lastKey) continue;
    lastKey = k;
    const x = (i - view.start) * pxPerBar;
    if (x - lastX < 80 || i === from) continue;
    out.push({ index: i, label: label(d) });
    lastX = x;
  }
  return out;
}

// `color` with opacity `a`, from the forms a CSS token can hold (#rgb, #rrggbb, rgb(), rgba()).
// Unknown values fall back to a mid grey so a mark is never silently dropped.
export function alpha(color, a) {
  const c = String(color).trim();
  let rgb = null;
  let base = 1;
  const hex = c.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (hex) {
    const h = hex[1].length === 3 ? hex[1].split('').map((x) => x + x).join('') : hex[1];
    rgb = [0, 2, 4].map((k) => parseInt(h.slice(k, k + 2), 16));
  } else {
    const fn = c.match(/^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/i);
    if (fn) {
      rgb = fn.slice(1, 4).map(Number);
      if (fn[4]) base = fn[4].endsWith('%') ? parseFloat(fn[4]) / 100 : Number(fn[4]);
    }
  }
  const [r, g, b] = rgb ?? [128, 128, 128];
  return `rgba(${r}, ${g}, ${b}, ${Number((base * a).toFixed(4))})`;
}

// The lower pane's value range over the visible bars: fixed for bounded oscillators, fitted otherwise.
export function paneRange(pane, from, to) {
  if (pane.min != null && pane.max != null) return [pane.min, pane.max];
  let lo = Infinity;
  let hi = -Infinity;
  for (const values of [...pane.lines.map((l) => l.values), pane.hist ?? []]) {
    for (let i = from; i < to; i += 1) { const v = values[i]; if (v != null && Number.isFinite(v)) { lo = Math.min(lo, v); hi = Math.max(hi, v); } }
  }
  if (pane.hist) { lo = Math.min(lo, 0); hi = Math.max(hi, 0); }
  if (!Number.isFinite(lo)) return [0, 1];
  if (lo === hi) return [lo - 1, hi + 1];
  const pad = (hi - lo) * .06;
  return [lo - pad, hi + pad];
}
