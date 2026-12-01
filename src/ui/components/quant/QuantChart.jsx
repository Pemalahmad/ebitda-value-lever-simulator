import React, { useEffect, useId, useRef, useState } from 'react';
import { niceScale, timeScaleTicks } from './niceScale.js';

const number = new Intl.NumberFormat('en', { maximumFractionDigits: 2 });
export const decimal = (value) => Number.isFinite(value) ? number.format(value) : '—';
export const pct = (value) => Number.isFinite(value) ? `${decimal(value * 100)}%` : '—';
const NONE = [];

export function Slider({ label, value, min, max, step = 1, onChange, format = decimal }) {
  return <label className="quant-control"><span>{label}<output>{format(value)}</output></span>
    <input aria-label={label} type="range" min={min} max={max} step={step} value={value}
      onChange={(event) => onChange(event.target.valueAsNumber)} /></label>;
}

export function Select({ label, value, onChange, options }) {
  return <label className="quant-control"><span>{label}</span><select aria-label={label} value={value}
    onChange={(event) => onChange(event.target.value)}>{options.map(([id, title]) =>
      <option key={id} value={id}>{title}</option>)}</select></label>;
}

export function Readout({ values }) {
  return <dl className="quant-readout">{values.map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>;
}

export function Legend({ items }) {
  return <ul className="quant-key" aria-label="Chart legend">{items.map(([name, ink]) =>
    <li key={name}><i data-ink={ink} />{name}</li>)}</ul>;
}

export function QuantChart({ label, lines = NONE, points = NONE, bands = NONE, bars = NONE,
  vertical, horizontal, diagonal = false, xLabel, yLabel, xFormat = decimal,
  yFormat = decimal, includeZero = false, height = 300, inspectX, onInspect }) {
  const ref = useRef(null);
  const clip = useId();
  const [width, setWidth] = useState(700);
  const [hover, setHover] = useState(null);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(Math.max(220, Math.round(entry.contentRect.width))));
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);
  const coordinates = [...lines.flatMap(({ data }) => data), ...points.flatMap(({ data }) => data),
    ...bands.flatMap(({ low, high }) => [...low, ...high]), ...bars.flatMap(({ data }) => data.flatMap(({ x, y, width: span }) =>
      [{ x, y }, { x: x + span, y: 0 }]))].filter(({ x, y }) => Number.isFinite(x) && Number.isFinite(y));
  const loX = coordinates.length ? Math.min(...coordinates.map(({ x }) => x)) : 0;
  const hiX = coordinates.length ? Math.max(...coordinates.map(({ x }) => x)) : 1;
  const verticalValues = coordinates.map(({ y }) => y);
  if (includeZero) verticalValues.push(0);
  const low = verticalValues.length ? Math.min(...verticalValues) : 0;
  const high = verticalValues.length ? Math.max(...verticalValues) : 1;
  // Round y steps; the axis runs from one step mark to another so every gridline is labelled.
  const yScale = niceScale(low, high, height < 260 ? 4 : 5);
  const loY = yScale.min, hiY = yScale.max;
  // Dates tick on calendar boundaries; other x values on round steps inside the data range.
  const isTime = loX > 1e11;
  const xTicks = isTime ? timeScaleTicks(loX, hiX, width < 430 ? 3 : 5)
    : niceScale(loX, hiX, width < 430 ? 3 : 6).ticks.filter((t) => t >= loX - 1e-9 && t <= hiX + 1e-9);
  const left = width < 430 ? 48 : 61;
  const right = width - 18, top = 22, bottom = height - 30;
  const x = (value) => left + (value - loX) / (hiX - loX || 1) * (right - left);
  const y = (value) => bottom - (value - loY) / (hiY - loY || 1) * (bottom - top);
  const polyline = (data) => data.filter((point) => Number.isFinite(point.x) && Number.isFinite(point.y))
    .map((point) => `${x(point.x)},${y(point.y)}`).join(' ');
  const primary = lines.find((series) => series.inspect)?.data;
  const inspect = (event) => {
    if (!primary?.length) return;
    const box = event.currentTarget.getBoundingClientRect();
    const px = (event.clientX - box.left) / box.width * width;
    if (px < left || px > right) { setHover(null); return; }
    const nearX = loX + (px - left) / (right - left) * (hiX - loX);
    const nearest = primary.reduce((best, point) => Math.abs(point.x - nearX) < Math.abs(best.x - nearX) ? point : best);
    if (onInspect) onInspect(nearest.x);
    else setHover(nearest);
  };
  const activeX = inspectX ?? hover?.x;
  const visibleHover = activeX != null ? primary?.find((point) => point.x === activeX) : null;
  return <div ref={ref} className="quant-plot">
    <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={label} onPointerMove={inspect} onPointerLeave={() => setHover(null)}>
      <defs><clipPath id={clip}><rect x={left} y={top} width={right - left} height={bottom - top} /></clipPath></defs>
      <rect className="quant-plot-surface" x={left} y={top} width={right - left} height={bottom - top} />
      {yScale.ticks.map((yv) => <g key={`y${yv}`}>
        <line className="quant-gridline" x1={left} x2={right} y1={y(yv)} y2={y(yv)} />
        <text className="quant-axis" x={left - 8} y={y(yv) + 4} textAnchor="end">{yFormat(yv)}</text>
      </g>)}
      {xTicks.map((xv) => <text key={`x${xv}`} className="quant-axis" x={x(xv)} y={bottom + 16} textAnchor="middle">{xFormat(xv)}</text>)}
      <text className="quant-axis quant-axis-title" x={left} y={top - 8}>{yLabel}</text>
      {xLabel && <text className="quant-axis quant-axis-title" x={right} y={top - 8} textAnchor="end">{xLabel} →</text>}
      <g clipPath={`url(#${clip})`}>
        {diagonal && <line className="quant-guide" x1={x(loX)} x2={x(hiX)} y1={y(loX)} y2={y(hiX)} />}
        {horizontal != null && <line className="quant-guide" x1={left} x2={right} y1={y(horizontal)} y2={y(horizontal)} />}
        {vertical != null && <line className="quant-guide" x1={x(vertical)} x2={x(vertical)} y1={top} y2={bottom} />}
        {bands.map(({ low: lower, high: upper, ink }, index) =>
          <polygon key={index} className="quant-band" data-ink={ink} points={polyline([...lower, ...[...upper].reverse()])} />)}
        {bars.map(({ data, ink }, index) => <g key={index} data-ink={ink}>{data.map((point, bar) =>
          <rect key={bar} className="quant-bar" x={x(point.x) + 1} y={Math.min(y(0), y(point.y))}
            width={Math.max(1, x(point.x + point.width) - x(point.x) - 2)} height={Math.abs(y(point.y) - y(0))} />)}</g>)}
        {lines.map(({ data, ink, thin }, index) =>
          <polyline key={index} className={thin ? 'quant-line thin' : 'quant-line'} data-ink={ink} points={polyline(data)} />)}
        {points.map(({ data, ink, dim, radius = 3 }, index) => <g key={index} data-ink={ink}>{data
          .filter((point) => Number.isFinite(point.x) && Number.isFinite(point.y)).map((point, i) =>
          <circle key={i} className={dim ? 'quant-point dim' : 'quant-point'} cx={x(point.x)} cy={y(point.y)} r={radius} />)}</g>)}
        {visibleHover && <line className={onInspect ? 'quant-guide replay-crosshair' : 'quant-guide'}
          x1={x(visibleHover.x)} x2={x(visibleHover.x)} y1={top} y2={bottom} />}
        {visibleHover && onInspect && lines.map(({ data, ink }) => {
          const value = data.find((point) => point.x === activeX);
          return value && <circle key={ink} className="replay-waypoint" data-ink={ink} cx={x(value.x)} cy={y(value.y)} r={4} />;
        })}
      </g>
      {visibleHover && !onInspect && <text className="quant-hover" x={left + 8} y={top + 17}>{xFormat(visibleHover.x)} · {yFormat(visibleHover.y)}</text>}
    </svg>
  </div>;
}


export function Experiment({ title, description, controls, readout, children, note }) {
  return <div className="quant-experiment">
    <div className="quant-visual">
      <header><h3>{title}</h3><p>{description}</p></header>
      {children}
      {note && <p className="quant-note">{note}</p>}
    </div>
    <aside className="quant-settings" aria-label="Experiment controls">
      <h4>Assumptions</h4>
      <div className="quant-fields">{controls}</div>
      {readout && <Readout values={readout} />}
    </aside>
  </div>;
}
