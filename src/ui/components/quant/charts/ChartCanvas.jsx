// Canvas 2D trading chart: candles, volume, price-scale indicator lines, overlays and an optional
// lower indicator pane (RSI, MACD, Stochastic, ADX or OBV).
// Three stacked canvases: `base` (grid, profile, zones, candles), `marks` (signals, labels)
// and `cross` (crosshair). Colours come from the --chart-* tokens on the wrapper.
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { initialView, zoomView, panView, priceScale, niceTicks, timeTicks, visibleRange, alpha, paneRange } from './viewport.js';

const AXIS = 64;
const TIME_AXIS = 22;
const HEADER = 0;
const dateLabel = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const num = new Intl.NumberFormat('en', { maximumFractionDigits: 4 });
const vol = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 });

// The canvas paints colours once per frame, so it has to redraw when the page theme changes.
function useThemeKey() {
  const read = () => (typeof document === 'undefined' ? '' : `${document.documentElement.dataset.theme ?? ''}:${window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'd' : 'l'}`);
  const [key, setKey] = useState(read);
  useEffect(() => {
    const update = () => setKey(read());
    const observer = new MutationObserver(update);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    const query = window.matchMedia?.('(prefers-color-scheme: dark)');
    query?.addEventListener?.('change', update);
    return () => { observer.disconnect(); query?.removeEventListener?.('change', update); };
  }, []);
  return key;
}

function tokens(el) {
  const css = getComputedStyle(el);
  const v = (name) => css.getPropertyValue(name).trim();
  return { bg: v('--chart-bg'), grid: v('--chart-grid'), text: v('--chart-text'), muted: v('--chart-muted'),
    up: v('--chart-up'), down: v('--chart-down'), signal: v('--chart-signal'), accent: v('--gold'), touch: v('--touch'),
    font: getComputedStyle(document.body).fontFamily };
}

// Resizes the backing store only when the size or pixel ratio changed; otherwise just clears.
function setup(canvas, width, height, ratio) {
  const w = Math.round(width * ratio);
  const h = Math.round(height * ratio);
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
  }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.clearRect(0, 0, width, height);
  return ctx;
}

const tone = (t, name) => ({ up: t.up, down: t.down, signal: t.signal, text: t.text, accent: t.accent, touch: t.touch })[name] ?? t.muted;

// Strokes one value series across the visible bars; nulls break the line.
function strokeSeries(ctx, values, from, to, x, y) {
  ctx.beginPath();
  let pen = false;
  for (let i = from; i < to; i += 1) {
    const v = values[i];
    if (v == null || !Number.isFinite(v)) { pen = false; continue; }
    if (!pen) { ctx.moveTo(x(i), y(v)); pen = true; } else ctx.lineTo(x(i), y(v));
  }
  ctx.stroke();
}

export function layout(width, height, rsiShare) {
  const plotW = Math.max(10, width - AXIS);
  const body = height - TIME_AXIS - HEADER;
  const rsiH = rsiShare ? Math.round(body * rsiShare) : 0;
  const priceH = body - rsiH - (rsiShare ? 8 : 0);
  return { plotW, priceTop: HEADER, priceH, rsiTop: HEADER + priceH + 8, rsiH, timeTop: height - TIME_AXIS };
}

export function ChartCanvas({ bars, overlays = {}, view, onView, height = 460, label, paneShare = .22, onPaneShare }) {
  const theme = useThemeKey();
  const wrap = useRef(null);
  const base = useRef(null);
  const marks = useRef(null);
  const cross = useRef(null);
  const [width, setWidth] = useState(0);
  const [ratio, setRatio] = useState(() => (typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1));
  // Redraw sharp when the window moves to a screen with a different pixel ratio, or on browser zoom.
  useEffect(() => {
    const query = window.matchMedia?.(`(resolution: ${ratio}dppx)`);
    if (!query) return undefined;
    const change = () => setRatio(window.devicePixelRatio || 1);
    query.addEventListener('change', change);
    return () => query.removeEventListener('change', change);
  }, [ratio]);
  const splitDrag = useRef(null);
  useEffect(() => () => splitDrag.current?.(), []);
  const [hover, setHover] = useState(null);
  const drag = useRef(null);
  // Latest view, updated as soon as an input event moves it, so rapid wheel or key events
  // chain from each other instead of from the last render.
  const viewRef = useRef(view);
  viewRef.current = view;
  const move = (next) => { viewRef.current = next; onView(next); };
  const pinch = useRef(new Map());
  const pane = overlays.pane ?? null;
  const showPane = Boolean(pane);
  const share = showPane ? paneShare : 0;

  useLayoutEffect(() => {
    const el = wrap.current;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const geometry = () => {
    const box = layout(width, height, share);
    const span = view.end - view.start;
    const pxPerBar = box.plotW / span;
    const scale = priceScale(bars, view);
    const x = (i) => (i - view.start + .5) * pxPerBar;
    const y = (p) => box.priceTop + (scale.max - p) / (scale.max - scale.min) * box.priceH;
    return { ...box, pxPerBar, scale, x, y };
  };

  // Base layer.
  useEffect(() => {
    if (!width || !bars.length) return undefined;
    const frame = requestAnimationFrame(() => {
      // React detaches refs on unmount before passive cleanups cancel this frame; skip if gone.
      if (!wrap.current || !base.current) return;
      const t = tokens(wrap.current);
      const g = geometry();
      const ctx = setup(base.current, width, height, ratio);
      ctx.fillStyle = t.bg;
      ctx.fillRect(0, 0, width, height);
      ctx.font = `10.5px ${t.font}`;
      ctx.textBaseline = 'middle';
      // Grid + price axis.
      ctx.strokeStyle = t.grid;
      ctx.lineWidth = 1;
      ctx.fillStyle = t.muted;
      for (const p of niceTicks(g.scale.min, g.scale.max, Math.max(3, Math.round(g.priceH / 60)))) {
        const yy = Math.round(g.y(p)) + .5;
        ctx.beginPath(); ctx.moveTo(0, yy); ctx.lineTo(g.plotW, yy); ctx.stroke();
        ctx.fillText(num.format(p), g.plotW + 8, yy);
      }
      // Time axis.
      ctx.textAlign = 'center';
      for (const { index, label: text } of timeTicks(bars, view, g.plotW)) {
        const xx = Math.round(g.x(index)) + .5;
        ctx.beginPath(); ctx.moveTo(xx, g.priceTop); ctx.lineTo(xx, g.timeTop); ctx.stroke();
        ctx.fillText(text, xx, g.timeTop + TIME_AXIS / 2);
      }
      ctx.textAlign = 'left';
      ctx.save();
      ctx.beginPath(); ctx.rect(0, g.priceTop, g.plotW, g.priceH); ctx.clip();
      // Volume profile on the right edge of the plot.
      const profile = overlays.profile;
      if (profile) {
        const maxVol = Math.max(...profile.bins.map((b) => b.volume)) || 1;
        for (const b of profile.bins) {
          const y1 = g.y(b.high);
          const y2 = g.y(b.low);
          const w = b.volume / maxVol * g.plotW * .18;
          const inValue = b.low >= profile.val - 1e-9 && b.high <= profile.vah + 1e-9;
          ctx.fillStyle = alpha(t.text, inValue ? .1 : .05);
          ctx.fillRect(g.plotW - w, y1 + .5, w, Math.max(1, y2 - y1 - 1));
        }
        ctx.strokeStyle = alpha(t.signal, .75);
        ctx.setLineDash([2, 3]);
        const yy = Math.round(g.y(profile.poc)) + .5;
        ctx.beginPath(); ctx.moveTo(0, yy); ctx.lineTo(g.plotW, yy); ctx.stroke();
        ctx.setLineDash([]);
      }
      // Zones (confluence / target bands).
      for (const z of overlays.zones ?? []) {
        ctx.fillStyle = alpha(tone(t, z.tone), .11);
        ctx.fillRect(0, g.y(z.top), g.plotW, Math.max(1, g.y(z.bottom) - g.y(z.top)));
      }
      // Boxes (order blocks, FVGs) from their bar to mitigation or the right edge.
      for (const b of overlays.boxes ?? []) {
        const x1 = g.x(b.from) - g.pxPerBar / 2;
        const x2 = b.to == null ? g.plotW : g.x(b.to) + g.pxPerBar / 2;
        if (x2 < 0 || x1 > g.plotW) continue;
        ctx.fillStyle = alpha(tone(t, b.tone), .1);
        ctx.fillRect(x1, g.y(b.top), x2 - x1, Math.max(1, g.y(b.bottom) - g.y(b.top)));
        ctx.strokeStyle = alpha(tone(t, b.tone), .35);
        ctx.strokeRect(Math.round(x1) + .5, Math.round(g.y(b.top)) + .5, Math.round(x2 - x1), Math.round(Math.max(1, g.y(b.bottom) - g.y(b.top))));
      }
      // Candles + volume histogram (bottom 16% of the price pane).
      const [from, to] = visibleRange(bars, view);
      let maxVolume = 1;
      for (let i = from; i < to; i += 1) maxVolume = Math.max(maxVolume, bars[i].volume ?? 0);
      const bodyW = Math.max(1, Math.min(14, g.pxPerBar * .68));
      for (let i = from; i < to; i += 1) {
        const b = bars[i];
        const up = b.close >= b.open;
        const color = up ? t.up : t.down;
        const xx = g.x(i);
        const vh = (b.volume ?? 0) / maxVolume * g.priceH * .16;
        ctx.fillStyle = alpha(color, .28);
        ctx.fillRect(xx - bodyW / 2, g.priceTop + g.priceH - vh, bodyW, vh);
        ctx.strokeStyle = color;
        ctx.beginPath(); ctx.moveTo(Math.round(xx) + .5, g.y(b.high)); ctx.lineTo(Math.round(xx) + .5, g.y(b.low)); ctx.stroke();
        const top = g.y(Math.max(b.open, b.close));
        ctx.fillStyle = color;
        ctx.fillRect(xx - bodyW / 2, top, bodyW, Math.max(1, g.y(Math.min(b.open, b.close)) - top));
      }
      // Indicator lines on the price scale (moving averages, bands, trailing stops).
      for (const line of overlays.series ?? []) {
        ctx.strokeStyle = tone(t, line.tone);
        ctx.lineWidth = line.width ?? 1.2;
        ctx.setLineDash(line.dash ? [4, 3] : []);
        strokeSeries(ctx, line.values, from, to, g.x, g.y);
      }
      ctx.setLineDash([]);
      ctx.lineWidth = 1;
      ctx.restore();
      // Lower indicator pane.
      if (showPane) {
        const [lo, hi] = paneRange(pane, from, to);
        const py = (v) => g.rsiTop + (hi - v) / (hi - lo) * g.rsiH;
        ctx.strokeStyle = t.grid;
        ctx.beginPath(); ctx.moveTo(0, g.rsiTop - 4.5); ctx.lineTo(width, g.rsiTop - 4.5); ctx.stroke();
        ctx.save();
        ctx.beginPath(); ctx.rect(0, g.rsiTop, width, g.rsiH); ctx.clip();
        ctx.fillStyle = t.muted;
        for (const v of pane.guides ?? []) {
          ctx.setLineDash(v === 0 || v === 50 ? [] : [2, 3]);
          ctx.beginPath(); ctx.moveTo(0, Math.round(py(v)) + .5); ctx.lineTo(g.plotW, Math.round(py(v)) + .5); ctx.stroke();
          ctx.fillText(num.format(v), g.plotW + 8, py(v));
        }
        ctx.setLineDash([]);
        if (pane.hist) {
          const w = Math.max(1, Math.min(10, g.pxPerBar * .6));
          for (let i = from; i < to; i += 1) {
            const v = pane.hist[i];
            if (v == null) continue;
            ctx.fillStyle = alpha(v >= 0 ? t.up : t.down, .55);
            const y0 = py(0);
            ctx.fillRect(g.x(i) - w / 2, Math.min(y0, py(v)), w, Math.max(1, Math.abs(py(v) - y0)));
          }
        }
        for (const line of pane.lines) {
          ctx.strokeStyle = tone(t, line.tone);
          ctx.lineWidth = 1.2;
          strokeSeries(ctx, line.values, from, to, g.x, py);
        }
        ctx.lineWidth = 1;
        ctx.fillStyle = t.muted;
        ctx.fillText(pane.title, 8, g.rsiTop + 8);
        ctx.restore();
      }
      // Last price tag.
      const last = bars.at(-1);
      const ly = g.y(last.close);
      if (ly >= g.priceTop && ly <= g.priceTop + g.priceH) {
        const color = last.close >= last.open ? t.up : t.down;
        ctx.strokeStyle = alpha(color, .7);
        ctx.setLineDash([1, 2]);
        ctx.beginPath(); ctx.moveTo(0, Math.round(ly) + .5); ctx.lineTo(g.plotW, Math.round(ly) + .5); ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = color;
        ctx.fillRect(g.plotW + 2, ly - 9, AXIS - 4, 18);
        ctx.fillStyle = t.bg;
        ctx.fillText(num.format(last.close), g.plotW + 7, ly);
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [bars, overlays, view, width, height, share, ratio, theme]);

  // Signal layer: lines and labelled marks.
  useEffect(() => {
    if (!width || !bars.length) return undefined;
    const frame = requestAnimationFrame(() => {
      if (!wrap.current || !marks.current) return;
      const t = tokens(wrap.current);
      const g = geometry();
      const ctx = setup(marks.current, width, height, ratio);
      ctx.save();
      ctx.beginPath(); ctx.rect(0, g.priceTop, g.plotW, g.priceH); ctx.clip();
      ctx.font = `10.5px ${t.font}`;
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      // Labels get a halo in the chart background so they stay legible over candles.
      const label = (text, x, y) => { ctx.save(); ctx.strokeStyle = t.bg; ctx.lineWidth = 3; ctx.strokeText(text, x, y); ctx.restore(); ctx.fillText(text, x, y); };
      for (const line of overlays.lines ?? []) {
        const yy = Math.round(g.y(line.price)) + .5;
        const x1 = line.from == null ? 0 : Math.max(0, g.x(line.from));
        ctx.strokeStyle = tone(t, line.tone);
        ctx.setLineDash(line.dash ? [4, 3] : []);
        ctx.beginPath(); ctx.moveTo(x1, yy); ctx.lineTo(g.plotW, yy); ctx.stroke();
        ctx.setLineDash([]);
        if (line.label) {
          ctx.fillStyle = tone(t, line.tone);
          ctx.textAlign = 'right';
          label(line.label, g.plotW - 6, yy - 7);
          ctx.textAlign = 'left';
        }
      }
      for (const m of overlays.marks ?? []) {
        if (m.index < view.start - 1 || m.index > view.end) continue;
        const xx = g.x(m.index);
        const yy = g.y(m.price) + (m.placement === 'below' ? 12 : -12);
        ctx.fillStyle = tone(t, m.tone);
        const half = ctx.measureText(m.label).width / 2;
        ctx.textAlign = 'center';
        label(m.label, Math.min(g.plotW - half - 2, Math.max(half + 2, xx)), yy);
        ctx.textAlign = 'left';
      }
      for (const tr of overlays.trades ?? []) {
        if (tr.exitIndex < view.start || tr.entryIndex > view.end) continue;
        ctx.strokeStyle = tr.win ? t.up : t.down;
        ctx.setLineDash([3, 3]);
        ctx.beginPath(); ctx.moveTo(g.x(tr.entryIndex), g.y(tr.entry)); ctx.lineTo(g.x(tr.exitIndex), g.y(tr.exit)); ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.restore();
    });
    return () => cancelAnimationFrame(frame);
  }, [bars, overlays, view, width, height, share, ratio, theme]);

  // Crosshair layer.
  useEffect(() => {
    if (!width || !wrap.current || !cross.current) return;
    const t = tokens(wrap.current);
    const ctx = setup(cross.current, width, height, ratio);
    if (!hover) return;
    const g = geometry();
    ctx.strokeStyle = alpha(t.text, .35);
    ctx.setLineDash([3, 3]);
    ctx.beginPath(); ctx.moveTo(Math.round(hover.x) + .5, 0); ctx.lineTo(Math.round(hover.x) + .5, g.timeTop); ctx.stroke();
    if (hover.y <= g.priceTop + g.priceH) { ctx.beginPath(); ctx.moveTo(0, Math.round(hover.y) + .5); ctx.lineTo(g.plotW, Math.round(hover.y) + .5); ctx.stroke(); }
    ctx.setLineDash([]);
    if (hover.y <= g.priceTop + g.priceH) {
      const price = g.scale.max - (hover.y - g.priceTop) / g.priceH * (g.scale.max - g.scale.min);
      ctx.fillStyle = t.text;
      ctx.fillRect(g.plotW + 2, hover.y - 9, AXIS - 4, 18);
      ctx.fillStyle = t.bg;
      ctx.font = `10.5px ${t.font}`;
      ctx.textBaseline = 'middle';
      ctx.fillText(num.format(Number(price.toPrecision(5))), g.plotW + 7, hover.y);
    }
  }, [hover, width, height, view, bars, share, ratio, theme]);

  const indexAt = (clientX) => {
    const rect = wrap.current.getBoundingClientRect();
    const g = layout(width, height, share);
    return Math.max(0, Math.min(bars.length - 1, Math.floor(view.start + (clientX - rect.left) / g.plotW * (view.end - view.start))));
  };
  // A plain wheel zooms only once the chart has focus (click it first); otherwise the page scrolls.
  // Trackpad pinch arrives as a ctrl-wheel and always zooms.
  const onWheel = (event) => {
    if (!(event.ctrlKey || event.metaKey) && document.activeElement !== wrap.current) return;
    event.preventDefault();
    const rect = wrap.current.getBoundingClientRect();
    const g = layout(width, height, share);
    const anchor = Math.min(1, Math.max(0, (event.clientX - rect.left) / g.plotW));
    move(zoomView(viewRef.current, bars.length, event.deltaY > 0 ? 1.12 : 1 / 1.12, anchor));
  };
  useEffect(() => {
    const el = wrap.current;
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  });
  const onPointerDown = (event) => {
    wrap.current.setPointerCapture?.(event.pointerId);
    pinch.current.set(event.pointerId, event.clientX);
    drag.current = { x: event.clientX, view };
  };
  const onPointerMove = (event) => {
    const rect = wrap.current.getBoundingClientRect();
    setHover({ x: event.clientX - rect.left, y: event.clientY - rect.top, index: indexAt(event.clientX) });
    if (pinch.current.size === 2 && pinch.current.has(event.pointerId)) {
      const before = [...pinch.current.values()];
      pinch.current.set(event.pointerId, event.clientX);
      const after = [...pinch.current.values()];
      const d0 = Math.abs(before[0] - before[1]) || 1;
      const d1 = Math.abs(after[0] - after[1]) || 1;
      move(zoomView(viewRef.current, bars.length, d0 / d1, .5));
      return;
    }
    if (!drag.current) return;
    const g = layout(width, height, share);
    const deltaBars = -(event.clientX - drag.current.x) / g.plotW * (drag.current.view.end - drag.current.view.start);
    onView(panView(drag.current.view, bars.length, deltaBars));
  };
  const onPointerUp = (event) => { pinch.current.delete(event.pointerId); drag.current = null; };
  const onKeyDown = (event) => {
    const view = viewRef.current;
    const span = view.end - view.start;
    const actions = {
      ArrowLeft: () => panView(view, bars.length, -span * .1), ArrowRight: () => panView(view, bars.length, span * .1),
      '+': () => zoomView(view, bars.length, .8, 1), '=': () => zoomView(view, bars.length, .8, 1),
      '-': () => zoomView(view, bars.length, 1.25, 1), Home: () => initialView(bars.length),
    };
    if (!actions[event.key]) return;
    event.preventDefault();
    move(actions[event.key]());
  };
  const clampShare = (v) => Math.min(.45, Math.max(.12, v));
  const onSplitter = (event) => {
    event.preventDefault();
    event.stopPropagation();
    splitDrag.current?.();
    const rect = wrap.current.getBoundingClientRect();
    const follow = (e) => onPaneShare?.(clampShare((rect.bottom - TIME_AXIS - e.clientY) / (rect.height - TIME_AXIS)));
    const stop = () => {
      removeEventListener('pointermove', follow);
      removeEventListener('pointerup', stop);
      removeEventListener('pointercancel', stop);
      splitDrag.current = null;
    };
    addEventListener('pointermove', follow);
    addEventListener('pointerup', stop);
    addEventListener('pointercancel', stop);
    splitDrag.current = stop;
  };
  const onSplitterKey = (event) => {
    const steps = { ArrowUp: .02, ArrowDown: -.02, PageUp: .08, PageDown: -.08 };
    const next = event.key === 'Home' ? .12 : event.key === 'End' ? .45 : steps[event.key] != null ? clampShare(paneShare + steps[event.key]) : null;
    if (next == null) return;
    event.preventDefault();
    event.stopPropagation();
    onPaneShare?.(next);
  };

  const hb = hover ? bars[hover.index] : bars.at(-1);
  const prev = hover ? bars[hover.index - 1] : bars.at(-2);
  const change = hb && prev ? hb.close / prev.close - 1 : 0;
  const g = width ? layout(width, height, share) : null;

  return <div className="chart-canvas" ref={wrap} style={{ height }} tabIndex={0} role="group" aria-roledescription="interactive chart" aria-label={label} data-span={Math.round(view.end - view.start)}
    onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}
    onPointerLeave={() => setHover(null)} onDoubleClick={() => onView(initialView(bars.length))} onKeyDown={onKeyDown}>
    <canvas ref={base} aria-hidden="true" />
    <canvas ref={marks} aria-hidden="true" />
    <canvas ref={cross} aria-hidden="true" />
    {hb && <div className="chart-readout" aria-live="off">
      <time>{dateLabel.format(hb.time)}</time>
      <span>O <b>{num.format(hb.open)}</b></span><span>H <b>{num.format(hb.high)}</b></span>
      <span>L <b>{num.format(hb.low)}</b></span><span>C <b>{num.format(hb.close)}</b></span>
      <span className={change >= 0 ? 'chart-up' : 'chart-down'}>{change >= 0 ? '+' : ''}{(change * 100).toFixed(2)}%</span>
      {hb.volume != null && <span>Vol <b>{vol.format(hb.volume)}</b></span>}
    </div>}
    {showPane && g && <div className="chart-splitter" style={{ top: g.rsiTop - 8, width: g.plotW }} onPointerDown={onSplitter}
      onKeyDown={onSplitterKey} tabIndex={0} role="separator" aria-orientation="horizontal" aria-label={`Resize ${pane.title} pane`}
      aria-valuemin={12} aria-valuemax={45} aria-valuenow={Math.round(paneShare * 100)} aria-valuetext={`${pane.title} pane ${Math.round(paneShare * 100)}% of the chart`} />}
    {overlays.summary?.length > 0 && <ul className="visually-hidden">{overlays.summary.map((s) => <li key={s}>{s}</li>)}</ul>}
  </div>;
}
