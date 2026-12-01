import React, { useMemo, useState } from 'react';
import { ChartsTool } from './charts/ChartsTool.jsx';
import { CltStudy, MonteCarloStudy, OverfitStudy } from './Studies.jsx';
import {
  DISTRIBUTIONS, FRONTIER_ASSETS, efficientFrontier, histogram, linearRegression, normalDensity,
  regressionExperiment, sampleDistribution,
} from '../../../engine/index.js';
import { Experiment, Legend, QuantChart, Select, Slider, decimal, pct } from './QuantChart.jsx';

export { EXPLORERS } from '../../routes.js';
const DEFAULTS = {
  charts: { country: 'AE', id: 'ae-EMAAR', timeframe: 'D', costBps: 8, slippageBps: 5, split: .65,
    layers: { profile: true, liquidity: true, levels: false, rsi: true, smc: true, zones: true, targets: true, cisd: true, trades: false } },
  monte: { drift: 7, volatility: 20, months: 36, paths: 600, seed: 42, chart: 'fan', sample: false },
  frontier: { correlation: 15, cap: 100, hurdle: 2.5, rank: 45, returns: [10, 4.5, 7.5] },
  clt: { family: 'exponential', size: 12, seed: 42 },
  distribution: { family: 'student', size: 1, seed: 42 },
  regression: { slope: .8, noise: .65, train: 70, outlier: false, seed: 42, chart: 'fit' },
  overfit: { trials: 96, trainBars: 84, testBars: 84, seed: 42 },
};

const line = (data, ink = 'accent', inspect = false, thin = false) => ({ data, ink, inspect, thin });
const series = (values, key) => values.map(({ x, [key]: y }) => ({ x, y }));
const percentInput = (value) => `${decimal(value)}%`;
const seedControl = (settings, update) => <button type="button" className="ghost quant-seed" onClick={() => update('seed', settings.seed + 1)}>
  Resample · seed {settings.seed}</button>;

function Frontier({ settings: s, update }) {
  const { returns, cap, correlation, hurdle } = s;
  const result = useMemo(() => efficientFrontier({
    assets: FRONTIER_ASSETS.map((asset, index) => ({ ...asset, expected: returns[index] / 100 })),
    cap: cap / 100, correlation: correlation / 100, hurdle: hurdle / 100,
  }), [returns, cap, correlation, hurdle]);
  const target = result.edge[Math.round((result.edge.length - 1) * s.rank / 100)];
  const cloud = result.cloud.filter((_, index) => index % Math.max(1, Math.ceil(result.cloud.length / 420)) === 0);
  return <Experiment title="Efficient Frontier Explorer" description="Move along the long-only frontier and see which mix delivers each modeled risk–return trade-off."
    controls={<>
      {FRONTIER_ASSETS.map((asset, index) => <Slider key={asset.name} label={`${asset.name} expected return`} value={s.returns[index]}
        min={-10} max={24} step={.5} format={percentInput} onChange={(v) => update('returns', s.returns.map((value, j) => j === index ? v : value))} />)}
      <Slider label="Common correlation" value={s.correlation} min={-45} max={95} step={5} onChange={(v) => update('correlation', v)} format={(v) => decimal(v / 100)} />
      <Slider label="Maximum asset weight" value={s.cap} min={35} max={100} step={5} onChange={(v) => update('cap', v)} format={percentInput} />
      <Slider label="Risk-free rate" value={s.hurdle} min={0} max={10} step={.25} onChange={(v) => update('hurdle', v)} format={percentInput} />
      <Slider label="Frontier position" value={s.rank} min={0} max={100} onChange={(v) => update('rank', v)} format={percentInput} />
    </>} readout={[[ 'Selected return / volatility', `${pct(target.y)} / ${pct(target.x)}`], ['Selected Sharpe', decimal(target.sharpe)],
      ...target.weights.map((weight, index) => [FRONTIER_ASSETS[index].name, pct(weight)])]}
    note={`The frontier enumerates 1% weight increments. Assumed volatilities are equities 22%, bonds 7.5%, and real assets 15%. ${result.cloud.length} feasible mixes tested.`}>
    <QuantChart label="Feasible portfolios and efficient frontier" xLabel="Annual volatility" yLabel="Expected annual return"
      xFormat={pct} yFormat={pct} lines={[line(result.edge, 'accent')]}
      points={[{ data: cloud, ink: 'muted', dim: true, radius: 2 }, { data: [result.minRisk], ink: 'pos', radius: 5 },
        ...(result.bestSharpe ? [{ data: [result.bestSharpe], ink: 'touch', radius: 5 }] : []),
        { data: [target], ink: 'accent', radius: 6 }]} />
    <Legend items={[[ 'Feasible mixes', 'muted'], ['Selected frontier', 'accent'], ['Minimum variance', 'pos'], ['Highest Sharpe on frontier', 'touch']]} />
  </Experiment>;
}

function Distribution({ settings: s, update, clt }) {
  const result = useMemo(() => sampleDistribution({ family: s.family, sampleSize: clt ? s.size : 1, seed: s.seed }),
    [s.family, s.size, s.seed, clt]);
  const bins = histogram(result.values, -4, 4, 32);
  const overlay = Array.from({ length: 121 }, (_, index) => {
    const x = -4 + 8 * index / 120;
    return { x, y: normalDensity(x) };
  });
  const outside = 1 - bins.reduce((count, bin) => count + bin.count, 0) / result.values.length;
  return <Experiment title={clt ? 'Central Limit Theorem' : 'Distribution Explorer'}
    description={clt ? 'See how normalized sample means change as each independent sample grows.' : 'Compare shape, skew and tail frequency across four standardized distributions.'}
    controls={<>
      <Select label="Source distribution" value={s.family} onChange={(v) => update('family', v)} options={Object.entries(DISTRIBUTIONS)} />
      {clt && <Slider label="Observations per mean" value={s.size} min={1} max={100} onChange={(v) => update('size', v)} />}
      {seedControl(s, update)}
    </>} readout={[[ 'Sample mean', decimal(result.mean)], ['Sample deviation', decimal(result.deviation)],
      ['5th–95th percentile', `${decimal(result.p05)}–${decimal(result.p95)}`], ['Outside ±2 σ', pct(result.tailShare)]]}
    note={`${result.values.length.toLocaleString('en')} seeded replicates. The chart shows −4 to +4 and omits ${pct(outside)} of observations. Metrics use all observations.`}>
    <QuantChart label={clt ? 'Histogram of standardized sample means' : 'Distribution histogram'}
      xLabel={clt ? '√n × sample mean' : 'Standardized observation'} yLabel="Density"
      bars={[{ data: bins, ink: 'accent' }]} lines={[line(overlay, 'touch')]} />
    <Legend items={[[clt ? 'Sampling distribution' : DISTRIBUTIONS[s.family], 'accent'], ['Standard normal reference', 'touch']]} />
  </Experiment>;
}

function Regression({ settings: s, update }) {
  const { slope, noise, outlier, seed, train } = s;
  const data = useMemo(() => regressionExperiment({ slope, noise, outlier, seed }), [slope, noise, outlier, seed]);
  const fit = useMemo(() => linearRegression(data, train / 100), [data, train]);
  const fitLine = [Math.min(...data.map(({ x }) => x)), Math.max(...data.map(({ x }) => x))]
    .map((x) => ({ x, y: fit.intercept + fit.slope * x }));
  return <Experiment title="Regression Playground" description="Fit ordinary least squares on the first block, then inspect the holdout error and residuals."
    controls={<>
      <Slider label="True slope" value={s.slope} min={-2} max={2} step={.05} onChange={(v) => update('slope', v)} />
      <Slider label="Noise deviation" value={s.noise} min={.05} max={2} step={.05} onChange={(v) => update('noise', v)} />
      <Slider label="Training share" value={s.train} min={50} max={85} step={5} onChange={(v) => update('train', v)} format={percentInput} />
      <label className="quant-check"><input type="checkbox" checked={s.outlier} onChange={(event) => update('outlier', event.target.checked)} /> Add a training outlier</label>
      <Select label="Chart view" value={s.chart} onChange={(v) => update('chart', v)} options={[[ 'fit', 'Fit and observations'], ['residual', 'Residuals']]}/>
      {seedControl(s, update)}
    </>} readout={[[ 'Fitted slope', decimal(fit.slope)], ['Intercept', decimal(fit.intercept)],
      ['Training R²', decimal(fit.r2)], ['Holdout RMSE', decimal(fit.testRmse)]]}
    note="OLS minimizes squared errors in the training block. The fitted line stays fixed when scoring holdout observations.">
    {s.chart === 'fit' ? <QuantChart label="Regression fit with training and holdout points" xLabel="Predictor x" yLabel="Response y"
      lines={[line(fitLine)]} points={[{ data: fit.training, ink: 'muted', dim: true }, { data: fit.holdout, ink: 'touch' }]} />
      : <QuantChart label="Regression residuals by observation" xLabel="Observation" yLabel="Fit residual" horizontal={0}
        vertical={fit.training.length + .5} points={[{ data: fit.residuals.slice(0, fit.training.length), ink: 'muted', dim: true },
          { data: fit.residuals.slice(fit.training.length), ink: 'touch' }]} />}
    <Legend items={[[ 'Training', 'muted'], ['Holdout', 'touch'], ...(s.chart === 'fit' ? [['OLS fit', 'accent']] : [])]} />
  </Experiment>;
}

export function Explorers({ tool }) {
  const [settings, setSettings] = useState(DEFAULTS);
  const update = (key, value) => setSettings((current) => ({ ...current, [tool]: { ...current[tool], [key]: value } }));
  const active = { charts: ChartsTool, monte: MonteCarloStudy, frontier: Frontier, clt: CltStudy, overfit: OverfitStudy, distribution: Distribution, regression: Regression }[tool];
  const Tool = active ?? MonteCarloStudy;
  return <Tool key={tool} settings={settings[tool]} update={update} clt={tool === 'clt'} />;
}
