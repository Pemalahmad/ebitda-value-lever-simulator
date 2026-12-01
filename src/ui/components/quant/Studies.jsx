// Monte Carlo, Central Limit Theorem and Overfitting as purpose-built studies: the answer first as a
// large figure, then one chart drawn for that question (round scales, direct labels, no legend).
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { DISTRIBUTIONS, histogram, monteCarlo, normalDensity, overfitExperiment, sampleDistribution, skewness } from '../../../engine/index.js';
import { Select, Slider, decimal, pct } from './QuantChart.jsx';
import { niceScale } from './niceScale.js';

const NUM = new Intl.NumberFormat('en', { maximumFractionDigits: 2, minimumFractionDigits: 2 });
const two = (v) => (Number.isFinite(v) ? NUM.format(v) : '—');
const whole = new Intl.NumberFormat('en', { maximumFractionDigits: 0 }).format;
const percent = (v) => `${decimal(v)}%`;
const signed = (v) => decimal(v).replace(/^-/, '\u2212');
const range = (lo, hi) => `${signed(lo)} to ${signed(hi)}`;

function useWidth(fallback = 720) {
  const ref = useRef(null);
  const [width, setWidth] = useState(fallback);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(Math.max(240, Math.round(entry.contentRect.width))));
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);
  return [ref, width];
}

// Spread labels vertically so none sit closer than `gap` px, keeping their order.
function spread(items, gap, top, bottom) {
  const out = [...items].sort((a, b) => a.y - b.y).map((item) => ({ ...item }));
  for (let i = 1; i < out.length; i += 1) out[i].y = Math.max(out[i].y, out[i - 1].y + gap);
  const overflow = out.length ? out.at(-1).y - bottom : 0;
  if (overflow > 0) for (const item of out) item.y -= overflow;
  for (let i = out.length - 2; i >= 0; i -= 1) out[i].y = Math.min(out[i].y, out[i + 1].y - gap);
  if (out.length && out[0].y < top) { const shift = top - out[0].y; for (const item of out) item.y += shift; }
  return out;
}

function Study({ title, figure, sentence, figures, controls, note, children }) {
  return <div className="quant-experiment study">
    <div className="quant-visual">
      <header className="study-head">
        <h3>{title}</h3>
        <p className="study-answer"><strong>{figure}</strong><span>{sentence}</span></p>
      </header>
      <dl className="quant-readout study-figures">{figures.map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>
      {children}
      {note && <p className="study-note">{note}</p>}
    </div>
    <aside className="quant-settings" aria-label="Experiment controls">
      <h4>Assumptions</h4>
      <div className="quant-fields">{controls}</div>
    </aside>
  </div>;
}

const resample = (s, update) => <button type="button" className="ghost study-resample" onClick={() => update('seed', s.seed + 1)}>Draw a new sample</button>;

/* ---------------------------------------------------------------- Monte Carlo */

const FAN_KEYS = [['high', '95th'], ['upper', '75th'], ['median', 'Median'], ['lower', '25th'], ['low', '5th']];

export function MonteCarloStudy({ settings: s, update }) {
  const { drift, volatility, months, paths, seed } = s;
  const data = useMemo(() => monteCarlo({ drift: drift / 100, volatility: volatility / 100, months, paths, seed }), [drift, volatility, months, paths, seed]);
  const [ref, width] = useWidth();
  const [hover, setHover] = useState(null);
  const final = data.fan.at(-1);
  const height = 340;
  const top = 18, bottom = height - 30;
  const marginalW = width < 560 ? 0 : 96;
  const labelW = width < 480 ? 60 : 84;
  const fanW = width - marginalW - (marginalW ? 12 : 0);
  const left = 40, right = fanW - labelW;
  const yScale = niceScale(Math.min(100, ...data.fan.map((f) => f.low)), Math.max(100, ...data.fan.map((f) => f.high)), 5);
  const monthStep = months <= 12 ? 3 : months <= 36 ? 6 : months <= 72 ? 12 : 24;
  const monthTicks = Array.from({ length: Math.floor(months / monthStep) + 1 }, (_, k) => k * monthStep);
  const x = (m) => left + m / months * (right - left);
  const y = (v) => bottom - (v - yScale.min) / (yScale.max - yScale.min) * (bottom - top);
  const path = (key) => data.fan.map((f) => `${x(f.x)},${y(f[key])}`).join(' ');
  const band = (lo, hi) => [...data.fan.map((f) => `${x(f.x)},${y(f[hi])}`), ...[...data.fan].reverse().map((f) => `${x(f.x)},${y(f[lo])}`)].join(' ');
  const ends = spread(FAN_KEYS.map(([key, name]) => ({ key, name, value: final[key], y: y(final[key]) })), 15, top + 6, bottom - 4);
  const active = hover == null ? null : data.fan[hover];
  const onMove = (event) => {
    const box = event.currentTarget.getBoundingClientRect();
    const px = (event.clientX - box.left) / box.width * fanW;
    if (px < left || px > right) { setHover(null); return; }
    setHover(Math.round((px - left) / (right - left) * months));
  };
  // Marginal: where the paths finish, on the same vertical scale; finishes below 100 in red.
  const bins = 28;
  const binH = (yScale.max - yScale.min) / bins;
  const counts = Array.from({ length: bins }, (_, k) => data.terminals.filter((t) => t >= yScale.min + k * binH && t < yScale.min + (k + 1) * binH).length);
  const peak = Math.max(1, ...counts);
  const lossShare = pct(data.lossProbability);
  return <Study title="Monte Carlo"
    figure={`${Math.round(data.lossProbability * 100)}%`}
    sentence={`of ${whole(paths)} simulated paths finish below where they started after ${months} months. Half end above ${decimal(final.median)}; one in twenty ends below ${decimal(final.low)}.`}
    figures={[['Median terminal value', decimal(final.median)], ['5th–95th percentile', range(final.low, final.high)], ['Paths below starting value', lossShare]]}
    controls={<>
      <Slider label="Annual drift" value={s.drift} min={-25} max={35} step={.5} onChange={(v) => update('drift', v)} format={percent} />
      <Slider label="Annual volatility" value={s.volatility} min={0} max={60} onChange={(v) => update('volatility', v)} format={percent} />
      <Slider label="Horizon (months)" value={s.months} min={6} max={120} step={6} onChange={(v) => update('months', v)} />
      <Slider label="Simulation paths" value={s.paths} min={200} max={2000} step={200} onChange={(v) => update('paths', v)} />
      <label className="quant-check"><input type="checkbox" checked={s.sample} onChange={(event) => update('sample', event.target.checked)} /> Show sample paths</label>
      {resample(s, update)}
    </>}
    note={`An index starts at 100 and takes independent monthly lognormal steps with constant drift and volatility. Seed ${seed}.`}>
    <div className="study-figure" ref={ref}>
      <svg className="study-plot" viewBox={`0 0 ${fanW} ${height}`} width={fanW} height={height} role="img"
        aria-label="Monte Carlo percentile fan" onPointerMove={onMove} onPointerLeave={() => setHover(null)}>
        {yScale.ticks.map((t) => <g key={t}><line className="study-grid" x1={left} x2={right} y1={y(t)} y2={y(t)} />
          <text className="study-tick" x={left - 8} y={y(t) + 4} textAnchor="end">{whole(t)}</text></g>)}
        {monthTicks.map((t) => <text key={t} className="study-tick" x={x(t)} y={bottom + 18} textAnchor="middle">{t === 0 ? 'Now' : `${t} mo`}</text>)}
        <polygon className="study-band outer" points={band('low', 'high')} />
        <polygon className="study-band inner" points={band('lower', 'upper')} />
        {s.sample && data.samples.map((p, k) => <polyline key={k} className="study-path" points={p.map((q) => `${x(q.x)},${y(q.y)}`).join(' ')} />)}
        <line className="study-baseline" x1={left} x2={right} y1={y(100)} y2={y(100)} />
        <text className="study-tick" x={left + 6} y={y(100) - 6}>Start 100</text>
        <polyline className="study-median" points={path('median')} />
        {ends.map((e) => <g key={e.key}>
          <text className={`study-end${e.key === 'median' ? ' strong' : ''}`} x={right + 8} y={e.y + 4}>{e.name}</text>
          <text className={`study-end value${e.key === 'median' ? ' strong' : ''}`} x={fanW - 2} y={e.y + 4} textAnchor="end">{whole(e.value)}</text>
        </g>)}
        {active && <g>
          <line className="study-cursor" x1={x(active.x)} x2={x(active.x)} y1={top} y2={bottom} />
          {FAN_KEYS.map(([key]) => <circle key={key} className={key === 'median' ? 'study-dot strong' : 'study-dot'} cx={x(active.x)} cy={y(active[key])} r={key === 'median' ? 3.5 : 2.5} />)}
          <text className="study-readout" x={x(active.x) + (x(active.x) > (left + right) / 2 ? -10 : 10)} y={top + 12} textAnchor={x(active.x) > (left + right) / 2 ? 'end' : 'start'}>
            {active.x === 0 ? 'Now' : `Month ${active.x}`} · median {decimal(active.median)} · 5th–95th {whole(active.low)}–{whole(active.high)}</text>
        </g>}
      </svg>
      {marginalW > 0 && <svg className="study-plot" viewBox={`0 0 ${marginalW} ${height}`} width={marginalW} height={height} role="img"
        aria-label="Monte Carlo terminal distribution">
        <text className="study-tick" x={0} y={top - 6}>Finish</text>
        {counts.map((c, k) => {
          const lo = yScale.min + k * binH;
          return <rect key={k} className={lo + binH <= 100 ? 'study-margin loss' : 'study-margin'} x={0} y={y(lo + binH) + .5}
            width={Math.max(c ? 1 : 0, c / peak * (marginalW - 8))} height={Math.max(0, y(lo) - y(lo + binH) - 1)} />;
        })}
        <line className="study-baseline" x1={0} x2={marginalW} y1={y(100)} y2={y(100)} />
      </svg>}
    </div>
  </Study>;
}

/* ---------------------------------------------------------------- Central Limit Theorem */

function Histogram({ label, values, height, width, curve, strong }) {
  const top = 14, bottom = height - 24, left = 34, right = width - 10;
  const bins = histogram(values, -4, 4, 32);
  const yScale = niceScale(0, Math.max(curve ? .42 : 0, ...bins.map((b) => b.y)), height > 200 ? 4 : 2);
  const x = (v) => left + (v + 4) / 8 * (right - left);
  const y = (v) => bottom - v / yScale.max * (bottom - top);
  const normal = Array.from({ length: 121 }, (_, i) => { const v = -4 + i / 15; return `${x(v)},${y(normalDensity(v))}`; }).join(' ');
  return <svg className="study-plot" viewBox={`0 0 ${width} ${height}`} width={width} height={height} role="img" aria-label={label}>
    {yScale.ticks.map((t) => <g key={t}><line className="study-grid" x1={left} x2={right} y1={y(t)} y2={y(t)} />
      <text className="study-tick" x={left - 6} y={y(t) + 4} textAnchor="end">{t}</text></g>)}
    {[-4, -2, 0, 2, 4].map((t) => <text key={t} className="study-tick" x={x(t)} y={bottom + 16} textAnchor="middle">{t > 0 ? `+${t}` : t}</text>)}
    {bins.map((b, k) => <rect key={k} className={strong ? 'study-bar' : 'study-bar faint'} x={x(b.x) + .5} y={y(b.y)}
      width={Math.max(1, x(b.x + b.width) - x(b.x) - 1.5)} height={Math.max(0, bottom - y(b.y))} />)}
    {curve && <><polyline className="study-median" points={normal} />
      <text className="study-end strong" x={x(1.15)} y={y(normalDensity(1.15)) - 8}>Normal curve</text></>}
  </svg>;
}

export function CltStudy({ settings: s, update }) {
  const means = useMemo(() => sampleDistribution({ family: s.family, sampleSize: s.size, seed: s.seed }), [s.family, s.size, s.seed]);
  const source = useMemo(() => sampleDistribution({ family: s.family, sampleSize: 1, seed: s.seed }), [s.family, s.seed]);
  const skewMeans = skewness(means.values);
  const skewSource = skewness(source.values);
  const [ref, width] = useWidth();
  const inset = width >= 620;
  const mainW = inset ? width - 236 : width;
  const shown = means.values.filter((v) => v >= -4 && v < 4).length / means.values.length;
  const name = DISTRIBUTIONS[s.family];
  const symmetric = Math.abs(skewSource) < .15;
  return <Study title="Central Limit Theorem"
    figure={two(skewMeans)}
    sentence={symmetric
      ? `skew in the averages of ${s.size} draws from a ${name.toLowerCase()} source, which is already symmetric. Averaging pulls its tails toward the normal curve.`
      : `skew left after averaging ${s.size} ${s.size === 1 ? 'draw' : 'draws'}, down from ${two(skewSource)} for single draws from a ${name.toLowerCase()} source. A normal curve has none.`}
    figures={[['Sample mean', decimal(means.mean)], ['Sample deviation', decimal(means.deviation)],
      ['5th–95th percentile', range(means.p05, means.p95)], ['Outside ±2 σ', pct(means.tailShare)]]}
    controls={<>
      <Select label="Source distribution" value={s.family} onChange={(v) => update('family', v)} options={Object.entries(DISTRIBUTIONS)} />
      <Slider label="Observations per mean" value={s.size} min={1} max={100} onChange={(v) => update('size', v)} />
      {resample(s, update)}
    </>}
    note={`${means.values.length.toLocaleString('en')} averages, each scaled by √n so every panel shares one axis. ${pct(1 - shown)} fall outside ±4 and are left off the chart; the figures use all of them. A normal curve puts 4.55% outside ±2 σ. Seed ${s.seed}.`}>
    <div className="study-figure" ref={ref}>
      <div className="study-panel">
        <p className="study-caption">Averages of {s.size} {s.size === 1 ? 'draw' : 'draws'}, standardized</p>
        <Histogram label="Histogram of standardized sample means" values={means.values} width={mainW} height={300} curve strong />
      </div>
      {inset && <div className="study-panel inset">
        <p className="study-caption">One draw at a time · skew {two(skewSource)}</p>
        <Histogram label="Source distribution" values={source.values} width={220} height={150} />
        <p className="study-caption muted">{name}. Each bar on the left is the average of {s.size} of these.</p>
      </div>}
    </div>
  </Study>;
}

/* ---------------------------------------------------------------- Overfitting */

export function OverfitStudy({ settings: s, update }) {
  const result = useMemo(() => overfitExperiment(s), [s]);
  const [ref, width] = useWidth();
  const { winner, points } = result;
  const top10 = [...points].sort((a, b) => b.x - a.x).slice(0, Math.max(1, Math.round(points.length / 10)));
  const avg = (list, key) => list.reduce((sum, p) => sum + p[key], 0) / list.length;
  const topTrain = avg(top10, 'x');
  const topHold = avg(top10, 'y');
  const kept = winner.x > 0 ? winner.y / winner.x : 0;
  const height = 360;
  const top = 40, bottom = height - 20;
  const scale = niceScale(Math.min(0, ...points.flatMap((p) => [p.x, p.y])), Math.max(0, ...points.flatMap((p) => [p.x, p.y])), 6);
  const span = Math.min(680, width - 170);
  const left = Math.max(70, (width - span) / 2), right = left + span;
  const y = (v) => bottom - (v - scale.min) / (scale.max - scale.min) * (bottom - top);
  const cutoff = top10.at(-1).x;
  return <Study title="Overfitting Visualizer"
    figure={<>{two(winner.x)}<span className="study-arrow" aria-hidden="true"> → </span>{two(winner.y)}<span className="visually-hidden"> to </span></>}
    sentence={`Sharpe of the best of ${whole(s.trials)} strategies that have no real edge: in training, then on new data${winner.x > 0 ? ` (${Math.round(Math.max(0, kept) * 100)}% kept)` : ''}. The top 10% fell from ${two(topTrain)} to ${two(topHold)}. Picking the best backtest picks luck.`}
    figures={[['Winner trial', decimal(winner.id)], ['Training Sharpe', decimal(winner.x)], ['Holdout Sharpe', decimal(winner.y)],
      ['Training minus holdout', decimal(result.decay)], ['Top 10% on new data', two(topHold)]]}
    controls={<>
      <Slider label="Strategy trials" value={s.trials} min={8} max={512} step={8} onChange={(v) => update('trials', v)} />
      <Slider label="Training bars" value={s.trainBars} min={21} max={252} step={21} onChange={(v) => update('trainBars', v)} />
      <Slider label="Holdout bars" value={s.testBars} min={21} max={252} step={21} onChange={(v) => update('testBars', v)} />
      {resample(s, update)}
    </>}
    note={`Every trial draws independent normal returns with mean zero, so any Sharpe away from 0 is chance. Selection uses training only; the holdout stays untouched until the winner is chosen. Seed ${s.seed}.`}>
    <div className="study-figure" ref={ref}>
      <svg className="study-plot" viewBox={`0 0 ${width} ${height}`} width={width} height={height} role="img" aria-label="Training versus holdout Sharpe by strategy trial">
        <text className="study-column" x={left} y={18} textAnchor="middle">In training</text>
        <text className="study-column" x={right} y={18} textAnchor="middle">On new data</text>
        {scale.ticks.map((t) => <g key={t}><line className="study-grid" x1={left} x2={right} y1={y(t)} y2={y(t)} />
          <text className="study-tick" x={left - 12} y={y(t) + 4} textAnchor="end">{t}</text></g>)}
        <line className="study-axis" x1={left} x2={left} y1={top} y2={bottom} />
        <line className="study-axis" x1={right} x2={right} y1={top} y2={bottom} />
        <line className="study-baseline" x1={left} x2={right} y1={y(0)} y2={y(0)} />
        <text className="study-tick" x={right + 10} y={y(0) + 4}>No edge</text>
        {points.map((p) => p.id !== winner.id && <line key={p.id} className={p.x >= cutoff ? 'study-trial top' : 'study-trial'} x1={left} x2={right} y1={y(p.x)} y2={y(p.y)} />)}
        <line className="study-average" x1={left} x2={right} y1={y(topTrain)} y2={y(topHold)} />
        <text className="study-end" x={right + 10} y={y(topHold) + (Math.abs(y(topHold) - y(winner.y)) < 16 ? 16 : 4)}>Top 10% {two(topHold)}</text>
        <text className="study-end" x={left - 12} y={y(topTrain) + (Math.abs(y(topTrain) - y(winner.x)) < 16 ? 16 : 4)} textAnchor="end">{two(topTrain)}</text>
        <line className="study-winner" x1={left} x2={right} y1={y(winner.x)} y2={y(winner.y)} />
        <circle className="study-dot strong" cx={left} cy={y(winner.x)} r={4.5} />
        <circle className="study-dot strong" cx={right} cy={y(winner.y)} r={4.5} />
        <text className="study-end strong" x={left - 12} y={y(winner.x) + 4} textAnchor="end">{two(winner.x)}</text>
        <text className="study-end strong" x={right + 10} y={y(winner.y) + 4}>Best {two(winner.y)}</text>
      </svg>
    </div>
  </Study>;
}
