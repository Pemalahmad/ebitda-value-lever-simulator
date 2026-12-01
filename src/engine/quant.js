// Reproducible experiments. Monetary paths are indexed to 100 and all returns are decimal fractions.
const bounded = (value, min, max, fallback) => Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
export const mean = (values) => values.length ? values.reduce((sum, x) => sum + x, 0) / values.length : 0;
const stdev = (values) => {
  const center = mean(values);
  return values.length > 1 ? Math.sqrt(values.reduce((sum, value) => sum + (value - center) ** 2, 0) / (values.length - 1)) : 0;
};
const sortedQuantile = (sorted, p) => {
  const index = (sorted.length - 1) * p;
  return sorted[Math.floor(index)] + (sorted[Math.ceil(index)] - sorted[Math.floor(index)]) * (index % 1);
};

export function seededRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6D2B79F5) | 0;
    let t = Math.imul(state ^ state >>> 15, 1 | state);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

const uniform = (random) => 1 - random();
export const gaussian = (random) => Math.sqrt(-2 * Math.log(uniform(random))) * Math.cos(2 * Math.PI * random());
export const normalDensity = (z) => Math.exp(-z * z / 2) / Math.sqrt(2 * Math.PI);

export const DISTRIBUTIONS = { normal: 'Normal', exponential: 'Skewed exponential', student: 'Student t (3 df)', bimodal: 'Bimodal' };

function draw(family, random) {
  if (family === 'exponential') return -Math.log(uniform(random)) - 1;
  if (family === 'student') {
    const numerator = gaussian(random);
    const chi = gaussian(random) ** 2 + gaussian(random) ** 2 + gaussian(random) ** 2;
    return numerator / Math.sqrt(Math.max(1e-20, chi));
  }
  if (family === 'bimodal') return (random() < 0.5 ? -0.85 : 0.85) + Math.sqrt(1 - 0.85 ** 2) * gaussian(random);
  return gaussian(random);
}

export function sampleDistribution({ family = 'normal', seed = 42, sampleSize = 1, repetitions = 3600 } = {}) {
  const random = seededRandom(seed);
  const size = Math.round(bounded(sampleSize, 1, 100, 1));
  const count = Math.round(bounded(repetitions, 100, 10000, 3600));
  const values = Array.from({ length: count }, () => {
    let total = 0;
    for (let sample = 0; sample < size; sample++) total += draw(family, random);
    // The four source distributions have population mean 0 and variance 1.
    return total / Math.sqrt(size);
  });
  const sorted = [...values].sort((a, b) => a - b);
  return { values, mean: mean(values), deviation: stdev(values), p05: sortedQuantile(sorted, .05),
    p95: sortedQuantile(sorted, .95), tailShare: values.filter((value) => Math.abs(value) > 2).length / count };
}

export function histogram(values, low, high, count = 28) {
  if (!values.length || !(high > low) || !Number.isInteger(count) || count < 1 || count > 100) return [];
  const width = (high - low) / count;
  const bins = Array.from({ length: count }, (_, index) => ({ x: low + index * width, width, count: 0, y: 0 }));
  for (const value of values) {
    if (value < low || value > high || !Number.isFinite(value)) continue;
    bins[Math.min(count - 1, Math.floor((value - low) / width))].count++;
  }
  for (const bin of bins) bin.y = bin.count / values.length / width;
  return bins;
}

export function monteCarlo({ seed = 42, paths = 600, months = 36, drift = .07, volatility = .2, start = 100 } = {}) {
  const random = seededRandom(seed);
  const steps = Math.round(bounded(months, 1, 120, 36));
  const size = Math.round(bounded(paths, 2, 2500, 600));
  const mu = bounded(drift, -.5, 1, .07);
  const sigma = bounded(volatility, 0, 1.5, .2);
  const initial = bounded(start, .01, 1e8, 100);
  const periodDrift = (mu - sigma * sigma / 2) / 12;
  const periodShock = sigma / Math.sqrt(12);
  const pathsByMonth = Array.from({ length: steps + 1 }, () => []);
  const samples = [];
  for (let path = 0; path < size; path++) {
    let value = initial;
    pathsByMonth[0].push(initial);
    if (path < 16) samples.push([{ x: 0, y: initial }]);
    for (let month = 1; month <= steps; month++) {
      value *= Math.exp(periodDrift + periodShock * gaussian(random));
      pathsByMonth[month].push(value);
      if (path < 16) samples[path].push({ x: month, y: value });
    }
  }
  const fan = pathsByMonth.map((values, x) => {
    values.sort((a, b) => a - b);
    return { x, low: sortedQuantile(values, .05), lower: sortedQuantile(values, .25),
      median: sortedQuantile(values, .5), upper: sortedQuantile(values, .75), high: sortedQuantile(values, .95) };
  });
  const terminals = pathsByMonth.at(-1);
  return { fan, samples, terminals, paths: size, lossProbability: terminals.filter((value) => value < initial).length / size };
}

export const FRONTIER_ASSETS = [
  { name: 'Equities', expected: .10, volatility: .22 },
  { name: 'Bonds', expected: .045, volatility: .075 },
  { name: 'Real assets', expected: .075, volatility: .15 },
];

export function efficientFrontier({ assets = FRONTIER_ASSETS, correlation = .15, cap = 1, hurdle = .025 } = {}) {
  const active = assets.length === 3 ? assets : FRONTIER_ASSETS;
  const rho = bounded(correlation, -.49, .99, .15);
  const maximum = Math.round(bounded(cap, .34, 1, 1) * 100);
  const covariance = active.map((asset, index) => active.map((other, column) =>
    bounded(asset.volatility, 0, 2, .15) * bounded(other.volatility, 0, 2, .15) * (index === column ? 1 : rho)));
  const expected = active.map((asset) => bounded(asset.expected, -1, 2, 0));
  const cloud = [];
  for (let a = 0; a <= maximum; a++) {
    for (let b = Math.max(0, 100 - a - maximum); b <= Math.min(maximum, 100 - a); b++) {
      const weights = [a / 100, b / 100, (100 - a - b) / 100];
      const y = weights.reduce((total, w, i) => total + w * expected[i], 0);
      const variance = weights.reduce((total, w, i) => total + w * weights.reduce((part, other, j) => part + other * covariance[i][j], 0), 0);
      const x = Math.sqrt(Math.max(0, variance));
      cloud.push({ x, y, weights, sharpe: x > 1e-12 ? (y - hurdle) / x : null });
    }
  }
  const ordered = [...cloud].sort((a, b) => a.x - b.x || b.y - a.y);
  let maxReturn = -Infinity;
  const edge = ordered.filter((point) => {
    if (point.y <= maxReturn + 1e-10) return false;
    maxReturn = point.y;
    return true;
  });
  const bestSharpe = edge.reduce((best, point) => (point.sharpe ?? -Infinity) > (best?.sharpe ?? -Infinity) ? point : best, null);
  return { cloud, edge, minRisk: ordered[0], bestSharpe };
}

export function linearRegression(points, fraction = .7) {
  if (points.length < 4 || points.some(({ x, y }) => !Number.isFinite(x) || !Number.isFinite(y))) return null;
  const split = Math.floor(points.length * bounded(fraction, .5, .85, .7));
  const training = points.slice(0, split);
  const holdout = points.slice(split);
  const centerX = mean(training.map(({ x }) => x));
  const centerY = mean(training.map(({ y }) => y));
  const denominator = training.reduce((sum, { x }) => sum + (x - centerX) ** 2, 0);
  if (denominator < 1e-12) return null;
  const slope = training.reduce((sum, { x, y }) => sum + (x - centerX) * (y - centerY), 0) / denominator;
  const intercept = centerY - slope * centerX;
  const residual = ({ x, y }) => y - (intercept + slope * x);
  const sse = training.reduce((sum, point) => sum + residual(point) ** 2, 0);
  const total = training.reduce((sum, { y }) => sum + (y - centerY) ** 2, 0);
  return { training, holdout, slope, intercept, r2: total > 1e-12 ? 1 - sse / total : null,
    testRmse: Math.sqrt(mean(holdout.map((point) => residual(point) ** 2))),
    residuals: points.map(({ x, y }, index) => ({ x: index + 1, y: residual({ x, y }) })) };
}

export function regressionExperiment({ seed = 42, slope = .8, noise = .65, outlier = false } = {}) {
  const random = seededRandom(seed);
  return Array.from({ length: 180 }, (_, index) => {
    const x = gaussian(random);
    return { x, y: .2 + bounded(slope, -2, 2, .8) * x + bounded(noise, .05, 3, .65) * gaussian(random) + (outlier && index === 22 ? 12 : 0) };
  });
}

export function overfitExperiment({ seed = 42, trials = 96, trainBars = 84, testBars = 84 } = {}) {
  const random = seededRandom(seed);
  const positions = Math.round(bounded(trials, 2, 512, 96));
  const training = Math.round(bounded(trainBars, 18, 252, 84));
  const testing = Math.round(bounded(testBars, 18, 252, 84));
  const ratio = (size) => {
    const values = Array.from({ length: size }, () => gaussian(random));
    return mean(values) / stdev(values) * Math.sqrt(252);
  };
  const points = Array.from({ length: positions }, (_, index) => ({ id: index + 1, x: ratio(training), y: ratio(testing) }));
  const winner = points.reduce((best, point) => point.x > best.x ? point : best);
  return { points, winner, decay: winner.x - winner.y };
}

// Sample skewness (Fisher–Pearson, population moments): 0 for symmetric data, positive for a right tail.
export function skewness(values) {
  const n = values.length;
  if (n < 3) return 0;
  const mean = values.reduce((sum, v) => sum + v, 0) / n;
  let m2 = 0;
  let m3 = 0;
  for (const v of values) { const d = v - mean; m2 += d * d; m3 += d * d * d; }
  m2 /= n;
  m3 /= n;
  return m2 > 0 ? m3 / m2 ** 1.5 : 0;
}
