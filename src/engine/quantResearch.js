import { gaussian, mean, seededRandom } from './quant.js';
import { parseCsv } from './market.js';

export const DATASETS = {
  equity: { name: 'Equity · daily', barsPerYear: 252 },
  intraday: { name: 'Equity · 30-minute bars', barsPerYear: 252 * 13 },
  crypto: { name: 'Crypto · daily', barsPerYear: 365 },
  pair: { name: 'Equity pair · daily', barsPerYear: 252 },
};

export const SIGNALS = {
  market: 'Buy and hold', trend: 'Long / flat momentum', revert: 'Long / flat mean reversion', spread: 'Market-neutral spread',
};

// Topics about one kind of data open on it: equities on real GCC prices; intraday, crypto and pair
// topics on synthetic series, because the bundled GCC history is daily and one listing at a time.
const TOPIC_PRESETS = { equity: ['gcc', 'trend'], intraday: ['intraday', 'revert'], crypto: ['crypto', 'trend'], arbitrage: ['pair', 'spread'] };

/** Settings for a research topic. An imported CSV stays selected unless the topic needs a second series it lacks. */
export function topicPreset(topic, settings, { csvPair = false } = {}) {
  const preset = TOPIC_PRESETS[topic];
  if (!preset) return settings;
  const [dataset, signal] = preset;
  if (settings.dataset === 'csv' && (signal !== 'spread' || csvPair)) return { ...settings, signal };
  return { ...settings, dataset, signal };
}

const clamp = (value, min, max, fallback) => Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;

export function syntheticBars(dataset = 'equity', seed = 42) {
  const random = seededRandom(seed);
  const scale = dataset === 'intraday' ? .0034 : dataset === 'crypto' ? .031 : .0115;
  const interval = dataset === 'intraday' ? 30 * 60 * 1000 : 86400 * 1000;
  const start = Date.UTC(2024, 0, 2, 14, 30);
  let market = 100;
  let spread = 0;
  return Array.from({ length: 480 }, (_, index) => {
    const regime = index < 145 ? .0009 : index < 285 ? -.0004 : .0006;
    market *= Math.exp((dataset === 'intraday' ? regime / 5 : regime) + scale * gaussian(random));
    spread = .89 * spread + scale * .58 * gaussian(random);
    const elapsed = dataset === 'intraday'
      ? Math.floor(index / 13) * 86400 * 1000 + (index % 13) * interval : index * interval;
    return { time: start + elapsed, close: market * Math.exp(spread / 2),
      closeB: market * Math.exp(-spread / 2), volume: Math.round(18000 + random() * 82000) };
  });
}

export function priceDataQuality(bars) {
  const stamps = new Set();
  let duplicates = 0;
  let badOrder = 0;
  let invalid = 0;
  const gaps = [];
  bars.forEach((bar, index) => {
    if (!Number.isFinite(bar.time) || !Number.isFinite(bar.close) || bar.close <= 0
      || (bar.closeB != null && (!Number.isFinite(bar.closeB) || bar.closeB <= 0))
      || (bar.volume != null && (!Number.isFinite(bar.volume) || bar.volume < 0))) invalid++;
    if (Number.isFinite(bar.time) && stamps.has(bar.time)) duplicates++;
    stamps.add(bar.time);
    if (index && bar.time < bars[index - 1].time) badOrder++;
    if (index && bar.time > bars[index - 1].time) gaps.push(bar.time - bars[index - 1].time);
  });
  const sorted = gaps.sort((a, b) => a - b);
  const typicalGap = sorted.length ? sorted[Math.floor((sorted.length - 1) / 2)] : 0;
  return { count: bars.length, duplicates, badOrder, invalid, typicalGap, largestGap: sorted.at(-1) ?? 0,
    largeGaps: sorted.filter((gap) => gap > 1.5 * typicalGap).length };
}

export function parsePriceSeries(text) {
  if (typeof text !== 'string' || text.length > 1_000_000) throw new Error('Choose a price CSV under 1 MB.');
  const records = parseCsv(text);
  if (!records.length || !Object.hasOwn(records[0], 'Date') || !Object.hasOwn(records[0], 'Close')) throw new Error('The CSV needs Date and Close columns.');
  if (records.length < 60 || records.length > 5000) throw new Error('Provide 60 to 5,000 price observations.');
  const number = (value) => /^(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(value ?? '') ? Number(value) : NaN;
  const bars = records.map((row) => {
    const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(row.Date);
    const timestamp = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/.test(row.Date);
    const calendar = row.Date.slice(0, 10);
    const calendarTime = Date.parse(calendar);
    const validDay = Number.isFinite(calendarTime) && new Date(calendarTime).toISOString().slice(0, 10) === calendar;
    return { time: validDay && (dateOnly || timestamp) ? Date.parse(row.Date) : NaN, close: number(row.Close),
      closeB: Object.hasOwn(row, 'CloseB') ? number(row.CloseB) : null,
      volume: Object.hasOwn(row, 'Volume') ? number(row.Volume) : null };
  });
  const quality = priceDataQuality(bars);
  return { bars, quality, valid: quality.invalid === 0 && quality.duplicates === 0 && quality.badOrder === 0 };
}

export function performance(returns, barsPerYear = 252, riskFree = 0) {
  const start = 100;
  const periods = Math.max(1, barsPerYear);
  let value = start;
  let peak = start;
  let maxDrawdown = 0;
  let loss = false;
  const realized = [];
  const equity = [{ x: 0, y: start }];
  const drawdowns = [{ x: 0, y: 0 }];
  returns.forEach((raw, index) => {
    const change = loss ? 0 : Math.max(-1, raw);
    realized.push(change);
    value *= 1 + change;
    loss ||= value === 0;
    peak = Math.max(peak, value);
    const drawdown = peak > 0 ? 1 - value / peak : 0;
    maxDrawdown = Math.max(maxDrawdown, drawdown);
    equity.push({ x: index + 1, y: value });
    drawdowns.push({ x: index + 1, y: -drawdown });
  });
  const rate = Math.expm1(Math.log1p(Math.max(-.99, riskFree)) / periods);
  const excess = realized.map((change) => change - rate);
  const average = mean(excess);
  const variance = realized.length > 1 ? excess.reduce((sum, x) => sum + (x - average) ** 2, 0) / (realized.length - 1) : 0;
  const downside = Math.sqrt(mean(excess.map((x) => Math.min(0, x) ** 2)));
  // Historical lower tail. Use a fractional observation when 5% is between order statistics.
  const sorted = [...realized].sort((a, b) => a - b);
  const mass = sorted.length * .05;
  const whole = Math.floor(mass);
  const tail = sorted.slice(0, whole).reduce((sum, x) => sum + x, 0) + (mass % 1) * (sorted[whole] ?? 0);
  const annualReturn = !realized.length ? 0 : value === 0 ? -1 : Math.expm1(Math.log(value / start) * periods / realized.length);
  return { equity, drawdowns, totalReturn: value / start - 1, annualReturn, volatility: Math.sqrt(variance * periods), maxDrawdown,
    sharpe: variance > 1e-20 ? average * Math.sqrt(periods / variance) : null,
    sortino: downside > 1e-10 ? average * Math.sqrt(periods) / downside : null,
    calmar: maxDrawdown > 1e-10 && Number.isFinite(annualReturn) ? annualReturn / maxDrawdown : null,
    var95: sorted.length ? Math.max(0, -sorted[Math.ceil(mass) - 1]) : 0,
    es95: mass > 0 ? Math.max(0, -tail / mass) : 0,
    positiveShare: realized.length ? realized.filter((x) => x > 0).length / realized.length : 0 };
}

export function strategyBacktest(bars, { signal = 'trend', lookback = 20, grossLimit = 1, costBps = 8,
  slippageBps = 5, split = .65, barsPerYear = 252, riskFree = 0, intraday = false } = {}) {
  const window = Math.round(clamp(lookback, 2, 60, 20));
  const gross = clamp(grossLimit, 0, 1, 1);
  const unitCost = (clamp(costBps, 0, 1000, 8) + clamp(slippageBps, 0, 1000, 5)) / 10000;
  const pair = signal === 'spread';
  if (bars.length < window + 5 || !bars.every(({ close, closeB }) => Number.isFinite(close) && close > 0
    && (!pair || Number.isFinite(closeB) && closeB > 0))) return null;
  const basis = bars.map(({ close, closeB }) => pair ? Math.log(close / closeB) : close);
  const trades = [];
  let previous = 0;
  for (let i = window + 2; i < bars.length; i++) {
    // Decision uses observations through i-2. Fill is modeled at i-1, and earns the i-1 → i return.
    const signalIndex = i - 2;
    const observed = basis.slice(signalIndex - window + 1, signalIndex + 1);
    const latest = observed.at(-1);
    let exposure = gross;
    if (signal === 'trend') exposure = latest > basis[signalIndex - window] ? gross : 0;
    if (signal === 'revert' || pair) {
      const average = mean(observed);
      const deviation = Math.sqrt(mean(observed.map((value) => (value - average) ** 2)));
      const z = deviation > 1e-12 ? (latest - average) / deviation : 0;
      exposure = z <= -1 ? gross : pair && z >= 1 ? -gross : 0;
    }
    const overnight = intraday && Math.floor(bars[i].time / 86400000) !== Math.floor(bars[i - 1].time / 86400000);
    if (overnight) exposure = 0;
    const a = overnight ? 0 : bars[i].close / bars[i - 1].close - 1;
    const b = !overnight && pair ? bars[i].closeB / bars[i - 1].closeB - 1 : 0;
    const grossReturn = pair ? exposure * .5 * (a - b) : exposure * a;
    const turnover = Math.abs(exposure - previous);
    const cost = turnover * unitCost;
    trades.push({ bar: i, signalBar: signalIndex, fillBar: i - 1, exposure, turnover, cost, grossReturn, netReturn: grossReturn - cost, benchmark: a });
    previous = exposure;
  }
  if (trades.some((trade) => !Number.isFinite(trade.netReturn) || !Number.isFinite(trade.benchmark))) return null;
  const period = (slice, key = 'netReturn') => performance(slice.map((trade) => trade[key]), barsPerYear, riskFree);
  const boundary = Math.floor(trades.length * clamp(split, .5, .85, .65));
  const chunk = (trades.length - boundary) / 3;
  const validation = Array.from({ length: 3 }, (_, index) => {
    const from = boundary + Math.floor(index * chunk);
    const to = index === 2 ? trades.length : boundary + Math.floor((index + 1) * chunk);
    return { from: from + 1, to, ...period(trades.slice(from, to)) };
  });
  return { trades, boundary, split: { train: period(trades.slice(0, boundary)), test: period(trades.slice(boundary)) },
    net: period(trades), gross: period(trades, 'grossReturn'), benchmark: period(trades, 'benchmark'), validation,
    turnover: trades.reduce((sum, trade) => sum + trade.turnover, 0),
    cost: trades.reduce((sum, trade) => sum + trade.cost, 0) };
}

export function callSpread({ strike = 100, width = 15, premium = 5 } = {}) {
  const lower = clamp(strike, 60, 140, 100);
  const gap = clamp(width, 5, 50, 15);
  const debit = clamp(premium, 1, gap, 5);
  const payoff = (settlement) => Math.max(0, settlement - lower) - Math.max(0, settlement - lower - gap) - debit;
  const prices = Array.from(new Set([...Array.from({ length: 91 }, (_, i) => 45 + i * 2), lower, lower + gap])).sort((a, b) => a - b);
  return { points: prices.map((x) => ({ x, y: payoff(x) })), lower, upper: lower + gap,
    maxProfit: gap - debit, maxLoss: debit, breakEven: lower + debit, debit };
}

export function executionComparison({ quantity = 30000, impact = 18, seed = 42 } = {}) {
  const order = clamp(quantity, 100, 500000, 30000);
  const impactBps = clamp(impact, 0, 150, 18);
  const random = seededRandom(seed);
  let price = 100;
  const windows = Array.from({ length: 10 }, (_, x) => {
    price += gaussian(random) * .18 + .035;
    const volume = 12000 + Math.round(40000 * Math.abs(x - 4.5) / 4.5 + random() * 10000);
    return { x: x + 1, price, volume };
  });
  const totalVolume = windows.reduce((sum, bar) => sum + bar.volume, 0);
  const arrival = windows[0].price;
  const plans = [
    ['Immediate', (bar, index) => index === 0 ? order : 0],
    ['TWAP', () => order / windows.length],
    ['VWAP', (bar) => order * bar.volume / totalVolume],
  ].map(([name, allocation]) => {
    const fills = windows.map((bar, index) => {
      const size = allocation(bar, index);
      return { x: bar.x, y: size, price: bar.price * (1 + impactBps / 10000 * Math.sqrt(size / bar.volume)) };
    });
    const average = fills.reduce((sum, fill) => sum + fill.y * fill.price, 0) / order;
    return { name, fills, average, shortfallBps: (average / arrival - 1) * 10000 };
  });
  return { arrival, plans };
}
