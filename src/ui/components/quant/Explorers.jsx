import React, { useState } from 'react';
import { ChartsTool } from './charts/ChartsTool.jsx';
import { CltStudy, DistributionStudy, FrontierStudy, MonteCarloStudy, OverfitStudy, RegressionStudy } from './Studies.jsx';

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

export function Explorers({ tool }) {
  const [settings, setSettings] = useState(DEFAULTS);
  const update = (key, value) => setSettings((current) => ({ ...current, [tool]: { ...current[tool], [key]: value } }));
  const active = { charts: ChartsTool, monte: MonteCarloStudy, frontier: FrontierStudy, clt: CltStudy, overfit: OverfitStudy, distribution: DistributionStudy, regression: RegressionStudy }[tool];
  const Tool = active ?? MonteCarloStudy;
  return <Tool key={tool} settings={settings[tool]} update={update} clt={tool === 'clt'} />;
}
