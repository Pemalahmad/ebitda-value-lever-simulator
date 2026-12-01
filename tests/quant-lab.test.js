import test from 'node:test';
import assert from 'node:assert/strict';
import {
  monteCarlo, efficientFrontier, histogram, sampleDistribution, linearRegression, overfitExperiment,
  strategyBacktest, callSpread, executionComparison, parsePriceSeries, performance,
} from '../src/engine/index.js';

const close = (actual, expected, epsilon = 1e-9) => assert.ok(Math.abs(actual - expected) < epsilon, `${actual} differs from ${expected}`);

test('Monte Carlo reconciles to a constant path at zero drift and volatility', () => {
  const result = monteCarlo({ drift: 0, volatility: 0, start: 125, paths: 12, months: 8 });
  assert.equal(result.fan.length, 9);
  assert.equal(result.lossProbability, 0);
  assert.ok(result.terminals.every((end) => end === 125));
  assert.deepEqual(result.fan[8], { x: 8, low: 125, lower: 125, median: 125, upper: 125, high: 125 });
});

test('seeded simulations reproduce every percentile and order the fan bands', () => {
  const settings = { seed: 413, paths: 112, months: 12 };
  const draw = monteCarlo(settings);
  assert.deepEqual(draw, monteCarlo(settings));
  assert.notDeepEqual(draw.fan, monteCarlo({ ...settings, seed: 414 }).fan);
  assert.ok(draw.fan.every(({ low, lower, median, upper, high }) => low <= lower && lower <= median && median <= upper && upper <= high));
});

test('frontier satisfies concentration constraints and reconciles variance', () => {
  const assets = [{ expected: .03, volatility: .2 }, { expected: .05, volatility: .2 }, { expected: .07, volatility: .2 }];
  const f = efficientFrontier({ assets, correlation: 0, cap: .45 });
  for (const point of f.cloud) {
    close(point.weights.reduce((total, value) => total + value, 0), 1);
    assert.ok(point.weights.every((weight) => weight >= 0 && weight <= .45));
    close(point.x ** 2, .04 * point.weights.reduce((total, weight) => total + weight ** 2, 0));
  }
  close(f.minRisk.x, Math.sqrt(.04 * (.33 ** 2 + .33 ** 2 + .34 ** 2)));
  assert.ok(f.edge.every((point, i) => i === 0 || point.x >= f.edge[i - 1].x && point.y > f.edge[i - 1].y));
});

test('histogram endpoints and clipping reconcile to the full sample mass', () => {
  const bins = histogram([-2, -1, -.5, 0, .5, 1, 2], -1, 1, 2);
  assert.deepEqual(bins.map(({ count }) => count), [2, 3]);
  close(bins.reduce((total, bin) => total + bin.y * bin.width, 0), 5 / 7);
  assert.deepEqual(histogram([], -1, 1), []);
});

test('standardized means use independent draws and finite population moments', () => {
  const result = sampleDistribution({ family: 'exponential', sampleSize: 35, repetitions: 5000, seed: 8 });
  assert.equal(result.values.length, 5000);
  assert.ok(Math.abs(result.mean) < .05);
  assert.ok(Math.abs(result.deviation - 1) < .07);
  assert.ok(result.p05 < 0 && result.p95 > 0);
  assert.deepEqual(result, sampleDistribution({ family: 'exponential', sampleSize: 35, repetitions: 5000, seed: 8 }));
});

test('OLS fits the training observations only and handles constant predictors', () => {
  const points = Array.from({ length: 10 }, (_, x) => ({ x, y: 3 + x * 2 + (x >= 7 ? 12 : 0) }));
  const fit = linearRegression(points);
  close(fit.slope, 2); close(fit.intercept, 3); close(fit.r2, 1); close(fit.testRmse, 12);
  assert.equal(linearRegression(points.map(({ y }) => ({ x: 1, y }))), null);
});

test('overfitting experiment selects only the training winner', () => {
  const experiment = overfitExperiment({ seed: 919, trials: 30 });
  assert.equal(experiment.points.length, 30);
  close(experiment.winner.x, Math.max(...experiment.points.map(({ x }) => x)));
  close(experiment.decay, experiment.winner.x - experiment.winner.y);
});

test('backtest places exposure after the signal and deducts costs exactly once per change', () => {
  const bars = Array.from({ length: 16 }, (_, index) => ({ close: 100 + index }));
  const run = strategyBacktest(bars, { signal: 'market', lookback: 3, grossLimit: .5, costBps: 10, slippageBps: 5 });
  for (const trade of run.trades) {
    assert.equal(trade.fillBar, trade.signalBar + 1);
    assert.equal(trade.bar, trade.fillBar + 1);
    close(trade.netReturn, trade.grossReturn - trade.cost);
  }
  close(run.turnover, .5);
  close(run.cost, .00075);
  assert.equal(run.validation[2].to, run.trades.length);
  assert.equal(strategyBacktest(bars, { signal: 'spread' }), null);
});

test('holdout prices cannot revise earlier exposures and post-cost wealth reconciles', () => {
  const bars = Array.from({ length: 100 }, (_, index) => ({ close: 100 + index }));
  const old = strategyBacktest(bars);
  const changed = strategyBacktest(bars.map((bar, index) => index > 65 ? { close: 150 - index } : bar));
  assert.deepEqual(old.trades.filter(({ bar }) => bar <= 65), changed.trades.filter(({ bar }) => bar <= 65));
  close(old.net.equity.at(-1).y, old.trades.reduce((value, trade) => value * (1 + trade.netReturn), 100));
});

test('risk metrics capture peak-to-trough loss and a fractional empirical tail', () => {
  const outcome = performance([.1, -.2, -.1, .05]);
  close(outcome.maxDrawdown, .28);
  close(outcome.totalReturn, 1.1 * .8 * .9 * 1.05 - 1);
  close(outcome.var95, .2);
  close(outcome.es95, .2);
  assert.equal(performance([0, 0, 0]).sharpe, null);
});

test('option payoff and execution quantities reconcile on both sides of the breakeven', () => {
  const payoff = callSpread({ strike: 95, width: 15, premium: 5 });
  assert.equal(payoff.breakEven, 100);
  close(Math.min(...payoff.points.map(({ y }) => y)), -5);
  close(Math.max(...payoff.points.map(({ y }) => y)), 10);
  const orders = executionComparison({ quantity: 12345, impact: 0 });
  for (const plan of orders.plans) close(plan.fills.reduce((total, fill) => total + fill.y, 0), 12345);
  close(orders.plans[0].shortfallBps, 0);
});

test('price import catches duplicates and rejects nonnumeric and invalid dates', () => {
  const rows = Array.from({ length: 60 }, (_, index) => `${new Date(Date.UTC(2025, 0, index + 1)).toISOString().slice(0, 10)},${100 + index},${120 + index}`);
  const good = parsePriceSeries('Date,Close,CloseB\n' + rows.join('\n'));
  assert.ok(good.valid);
  assert.equal(good.quality.count, 60);
  rows[2] = rows[1];
  rows[3] = '2025-02-32,<img src=x onerror=alert(1)>,100';
  const bad = parsePriceSeries('Date,Close,CloseB\n' + rows.join('\n'));
  assert.equal(bad.valid, false);
  assert.equal(bad.quality.duplicates, 1);
  assert.equal(bad.quality.invalid, 1);
});

test('intraday strategy flattens across a session boundary and omits the overnight price jump', () => {
  const bars = Array.from({ length: 20 }, (_, index) => ({
    time: Date.UTC(2026, 0, index < 10 ? 1 : 2, 10, (index % 10) * 30),
    close: index < 10 ? 100 : 120,
  }));
  const run = strategyBacktest(bars, { intraday: true, lookback: 3, signal: 'market', costBps: 10, slippageBps: 0 });
  const boundary = run.trades.find(({ bar }) => bar === 10);
  assert.deepEqual([boundary.exposure, boundary.grossReturn, boundary.benchmark], [0, 0, 0]);
  close(boundary.cost, .001);
});

test('skewness is zero for symmetric data, positive for a right tail and shrinks with averaging', async () => {
  const { skewness } = await import('../src/engine/index.js');
  assert.equal(skewness([1, 2, 3, 4, 5]), 0);
  assert.ok(skewness([1, 1, 1, 2, 9]) > 1);
  assert.ok(skewness([9, 8, 8, 8, 1]) < 0);
  assert.equal(skewness([3, 3, 3]), 0, 'no spread, no skew');
  const source = sampleDistribution({ family: 'exponential', sampleSize: 1, seed: 3 }).values;
  const means = sampleDistribution({ family: 'exponential', sampleSize: 16, seed: 3 }).values;
  assert.ok(Math.abs(skewness(source) - 2) < .3, 'exponential skew is about 2');
  assert.ok(Math.abs(skewness(means) - .5) < .2, 'means of 16 keep about 2 / √16 of it');
});
