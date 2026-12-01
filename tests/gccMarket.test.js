import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { compareGccStrategies, decodeGccArchive, GCC_EQUITY_VENUES, parseGccPriceCsv, tradingDate } from '../src/engine/index.js';

const read = (file) => JSON.parse(readFileSync(new URL(`../public/market-history/${file}`, import.meta.url)));
const dates = Array.from({ length: 150 }, (_, index) => Date.UTC(2025, 0, index + 1))
  .filter((time) => ![5, 6].includes(new Date(time).getUTCDay()));
const closes = dates.map((time, index) => ({ time, close: 35 * 1.01 ** index }));
const window = { start: tradingDate(dates[0]), end: tradingDate(dates.at(-1)), lookback: 10, costBps: 0, slippageBps: 0 };
const csvRows = closes.map(({ time, close }) => `${tradingDate(time)},${close},${close / 2},15000`);
const csv = (rows) => ['Trading Date,Closing Price,Adj Close,Volume Traded', ...rows].join('\n');

test('all bundled listings match their manifest and retain independent historical reference closes', () => {
  const { instruments, version } = read('catalog.json');
  assert.equal(version, 5);
  assert.equal(instruments.length, 18);
  for (const instrument of instruments) {
    const bars = decodeGccArchive(read(`sa-${instrument.symbol}.json`), instrument);
    assert.equal(bars.length, instrument.count);
    assert.equal(tradingDate(bars.at(-1).time), '2020-04-23');
  }
  assert.deepEqual(read('sa-2222.json').at(-1), ['2020-04-23', 30, 4681528]);
  assert.deepEqual(read('sa-1120.json').at(-1), ['2020-04-23', 52.6, 5644248]);
  assert.throws(() => decodeGccArchive([], instruments[0]), /catalog/);
});

test('GCC daily price imports use the selected column, validate dates and sort newest-first CSVs', () => {
  const bars = parseGccPriceCsv(csv([...csvRows].reverse()), true);
  assert.deepEqual(bars[0], { time: dates[0], close: 17.5, volume: 15000 });
  assert.equal(bars.at(-1).time, dates.at(-1));
  assert.equal(parseGccPriceCsv(csv(csvRows))[0].close, 35);
  assert.throws(() => parseGccPriceCsv(csv([csvRows[0], ...csvRows])), /duplicate dates/);
  assert.throws(() => parseGccPriceCsv(csv(['2025-02-30,1,1,5000', ...csvRows])), /valid YYYY-MM-DD/);
  assert.throws(() => parseGccPriceCsv(csv(['2025-02-28,=HYPERLINK("invalid"),1,5000', ...csvRows])), /positive prices/);
  assert.throws(() => parseGccPriceCsv(csv(csvRows.slice(0, 59))), /60 to 5,000/);
  assert.equal(new Set(Object.values(GCC_EQUITY_VENUES).map(({ currency }) => currency)).size, 6);
});

test('strategy comparisons rebase each holdout to 100 and apply common dates and modeled costs', () => {
  const { comparison, holdoutFirst, holdoutCount, bars } = compareGccStrategies(closes, null, window);
  const [benchmark, momentum] = comparison;
  const base = bars[bars.length - 1 - holdoutCount];
  const realized = bars.at(-1).close / base.close - 1;
  assert.equal(comparison.length, 3);
  assert.equal(holdoutFirst, bars[bars.length - holdoutCount].time);
  assert.deepEqual(benchmark.holdout.equity[0], { x: base.time, y: 100 });
  assert.equal(benchmark.holdout.equity.at(-1).x, dates.at(-1));
  assert.equal(momentum.holdout.equity.length, holdoutCount + 1);
  assert.ok(Math.abs(benchmark.holdout.totalReturn - realized) < 1e-12);
  const withFees = compareGccStrategies(closes, null, { ...window, costBps: 8, slippageBps: 5 }).comparison[0];
  assert.equal(withFees.full.cost, .0013);
  assert.equal(withFees.holdout.cost, 0);
  assert.ok(withFees.full.totalReturn < benchmark.full.totalReturn);
});

test('spread backtests intersect real trading sessions and handle a short or disjoint window', () => {
  const second = closes.filter((_, index) => index % 13 !== 0).map((bar, index) => ({
    time: bar.time, close: 20 + Math.sin(index) + index / 15,
  }));
  const result = compareGccStrategies(closes, second, window);
  assert.equal(result.comparison.at(-1).signal, 'spread');
  assert.equal(result.summary.omitted, closes.length - second.length);
  assert.deepEqual(result.bars.map(({ time }) => time), second.map(({ time }) => time));
  assert.ok(result.comparison.every(({ holdout }) => holdout.equity.length === result.holdoutCount + 1));
  assert.deepEqual(compareGccStrategies(closes, second.slice(0, 59), window).comparison, []);
  assert.deepEqual(compareGccStrategies(closes, null, { ...window, end: '2024-01-01' }).bars, []);
});
