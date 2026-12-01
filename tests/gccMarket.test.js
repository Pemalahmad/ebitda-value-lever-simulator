import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { compareGccStrategies, decodeGccArchive, decodeGccBars, GCC_EQUITY_VENUES, parseGccPriceCsv, tradingDate } from '../src/engine/index.js';

const read = (file) => JSON.parse(readFileSync(new URL(`../public/market-history/${file}`, import.meta.url)));
const dates = Array.from({ length: 150 }, (_, index) => Date.UTC(2025, 0, index + 1))
  .filter((time) => ![5, 6].includes(new Date(time).getUTCDay()));
const closes = dates.map((time, index) => ({ time, close: 35 * 1.01 ** index }));
const window = { start: tradingDate(dates[0]), end: tradingDate(dates.at(-1)), lookback: 10, costBps: 0, slippageBps: 0 };
const csvRows = closes.map(({ time, close }) => `${tradingDate(time)},${close},${close / 2},15000`);
const csv = (rows) => ['Trading Date,Closing Price,Adj Close,Volume Traded', ...rows].join('\n');

test('bundled GCC history covers the UAE and four more markets, decodes cleanly and is recent', () => {
  const { instruments, version, updated } = read('catalog.json');
  assert.equal(version, 7);
  assert.deepEqual([...new Set(instruments.map(({ country }) => country))].sort(), ['AE', 'BH', 'KW', 'QA', 'SA']);
  assert.ok(instruments.some(({ id }) => id === 'ae-EMAAR'), 'UAE default listing is bundled');
  for (const instrument of instruments) {
    assert.match(instrument.id, /^[a-z]{2}-[A-Z0-9]{1,12}$/);
    assert.ok(GCC_EQUITY_VENUES[instrument.venue], `${instrument.id} has a known venue`);
    const bars = decodeGccArchive(read(`${instrument.id}.json`), instrument);
    assert.equal(bars.length, instrument.count);
    assert.ok(Date.parse(updated) - bars.at(-1).time < 21 * 86_400_000, `${instrument.id} reaches the catalog date`);
  }
  assert.throws(() => decodeGccArchive([], instruments[0]), /catalog/);
});

test('fetch rows are adjusted OHLCV, valid, deduped and fils-converted; a missing adjclose carries the last factor', async () => {
  const { toRows } = await import('../scripts/fetch-gcc-history.mjs');
  const t = (d) => Date.parse(`${d}T09:00:00Z`) / 1000;
  const rows = toRows({ timestamp: [t('2026-11-27'), t('2026-11-30'), t('2026-12-01')],
    indicators: { quote: [{ open: [900, 880, 10], high: [910, 890, 9], low: [870, 870, 8], close: [880, 885, 9], volume: [6, 10, 7] }],
      adjclose: [{ adjclose: [440, null, 9] }] } }, 1000);
  assert.deepEqual(rows, [['2026-11-27', 0.45, 0.455, 0.435, 0.44, 6], ['2026-11-30', 0.44, 0.445, 0.435, 0.4425, 10]]);
});

test('every bundled listing decodes to valid OHLC bars', () => {
  const { instruments } = read('catalog.json');
  for (const i of instruments) {
    const bars = decodeGccBars(read(`${i.id}.json`), i);
    assert.equal(bars.length, i.count);
    for (const b of bars) assert.ok(b.low <= Math.min(b.open, b.close) && Math.max(b.open, b.close) <= b.high && b.low > 0, i.id);
  }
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

test('fetch drops isolated one-day price spikes that snap straight back', async () => {
  const { dropSpikes } = await import('../scripts/fetch-gcc-history.mjs');
  const rows = [['2010-12-29', 4.2, 4.3, 4.1, 4.2, 1], ['2010-12-30', 4.2, 4.2, 4.1, 4.15, 1], ['2011-01-02', 41.5, 41.5, 41.5, 41.5, 0],
    ['2011-01-03', 4.16, 4.2, 4.1, 4.18, 1], ['2011-01-04', 4.18, 6.1, 4.1, 6.0, 1], ['2011-01-05', 6.0, 6.2, 5.9, 6.1, 1]];
  assert.deepEqual(dropSpikes(rows).map((r) => r[0]), ['2010-12-29', '2010-12-30', '2011-01-03', '2011-01-04', '2011-01-05']);
});

test('fetch drops a multi-day bad stretch that returns to the prior price', async () => {
  const { dropSpikes } = await import('../scripts/fetch-gcc-history.mjs');
  const rows = [['2017-08-29', .4768, .4768, .472, .475, 1], ['2017-08-30', .475, .475, .4726, .4726, 1], ['2017-08-31', .0005, .0005, .0005, .0005, 0],
    ['2017-09-03', .0005, .0005, .0005, .0005, 0], ['2017-09-04', .47, .48, .46, .471, 1]];
  assert.deepEqual(dropSpikes(rows).map((r) => r[0]), ['2017-08-29', '2017-08-30', '2017-09-04']);
});

test('fetch drops a bad first print and tames a bad intraday high or low', async () => {
  const { dropSpikes } = await import('../scripts/fetch-gcc-history.mjs');
  const rows = [['2010-01-03', 100, 100, 100, 100, 1], ['2010-01-04', 10, 10.2, 9.9, 10, 1], ['2010-01-05', 10, 10.3, 9.8, 10.1, 1],
    ['2010-01-06', 10.1, 55, 9.9, 10.2, 1], ['2010-01-07', 10.2, 10.4, 0.1, 10.3, 1]];
  const out = dropSpikes(rows);
  assert.deepEqual(out.map((r) => r[0]), ['2010-01-04', '2010-01-05', '2010-01-06', '2010-01-07']);
  assert.deepEqual(out[2].slice(1, 5), [10.1, 10.2, 9.9, 10.2], 'a high 5x the body is cut to the body');
  assert.deepEqual(out[3].slice(1, 5), [10.2, 10.4, 10.2, 10.3], 'a low near zero is cut to the body');
});
