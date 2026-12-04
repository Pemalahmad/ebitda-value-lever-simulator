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

test('bundled GCC history covers all six GCC markets, decodes cleanly and is recent', () => {
  const { instruments, version, updated } = read('catalog.json');
  assert.equal(version, 8);
  assert.deepEqual([...new Set(instruments.map(({ country }) => country))].sort(), ['AE', 'BH', 'KW', 'OM', 'QA', 'SA']);
  assert.ok(instruments.some(({ id }) => id === 'ae-EMAAR'), 'UAE default listing is bundled');
  let recent = 0;
  for (const instrument of instruments) {
    assert.match(instrument.id, /^[a-z]{2}-[A-Z0-9]{1,12}$/);
    assert.ok(GCC_EQUITY_VENUES[instrument.venue], `${instrument.id} has a known venue`);
    assert.equal(typeof instrument.ohlc, 'boolean', `${instrument.id} says whether it has OHLC`);
    assert.ok(instrument.source && instrument.adjustment, `${instrument.id} names its source and adjustment`);
    const bars = decodeGccArchive(read(`${instrument.id}.json`), instrument);
    assert.equal(bars.length, instrument.count);
    if (Date.parse(updated) - bars.at(-1).time < 21 * 86_400_000) recent += 1;
  }
  // One suspended or renamed listing keeps its last good file and must not block every deploy; most must be current.
  assert.ok(recent >= instruments.length * 0.9, `${recent} of ${instruments.length} listings reach the catalog date`);
  const oman = instruments.filter(({ country }) => country === 'OM');
  assert.ok(oman.length >= 5 && oman.every(({ venue, ohlc }) => venue === 'MSX' && ohlc === false), 'Oman is close-only, from the Muscat Stock Exchange');
  assert.throws(() => decodeGccArchive([], instruments[0]), /catalog/);
});

test('Muscat Stock Exchange history keeps daily closes only, sorted, one row per day', async () => {
  const { msxRows } = await import('../scripts/fetch-gcc-history.mjs');
  const rows = msxRows([
    { Date: 'header' },
    { Date: '2026-12-02', Value: '0.410', Volume: '1,000' },
    { Date: '2026-12-01', Value: '0.400', Volume: '500' },
    { Date: '2026-12-02', Value: '0.411', Volume: '1200' },
    { Date: '2026-12-03', Value: '', Volume: '10' },
    { Date: '2026-12-03 14:55:14', Value: 0.418, Volume: 250 },
    { Date: '2026-12-04', Value: '0.420', Volume: '-5' },
  ]);
  assert.deepEqual(rows, [['2026-12-01', 0.4, 500], ['2026-12-02', 0.411, 1200], ['2026-12-04', 0.42, null]]);
});

test('capital changes beyond the daily price limit are back-adjusted; trading moves inside it are kept', async () => {
  const { adjustCapitalChanges } = await import('../scripts/fetch-gcc-history.mjs');
  const rows = [['2006-03-14', 10, 100], ['2006-03-16', 10.5, 100], ['2006-03-21', 1.05, 1000], ['2006-03-22', 1.0, 900], ['2006-03-23', 0.95, 800]];
  const { rows: out, events } = adjustCapitalChanges(rows, { limit: 0.1 });
  assert.deepEqual(events, [{ day: '2006-03-21', ratio: 0.1 }]);
  assert.deepEqual(out, [['2006-03-14', 1, 1000], ['2006-03-16', 1.05, 1000], ['2006-03-21', 1.05, 1000], ['2006-03-22', 1, 900], ['2006-03-23', 0.95, 800]]);
  const limitMove = [['2026-01-01', 1, 10], ['2026-01-04', 0.9, 10], ['2026-01-05', 0.81, 10]];
  assert.deepEqual(adjustCapitalChanges(limitMove, { limit: 0.1 }).events, [], 'a 10% limit-down day is a market move');
});

test('fetch rows are adjusted OHLCV, valid, deduped and fils-converted; a missing adjclose carries the last factor', async () => {
  const { toRows } = await import('../scripts/fetch-gcc-history.mjs');
  const t = (d) => Date.parse(`${d}T09:00:00Z`) / 1000;
  const rows = toRows({ timestamp: [t('2026-11-27'), t('2026-11-30'), t('2026-12-01')],
    indicators: { quote: [{ open: [900, 880, 10], high: [910, 890, 9], low: [870, 870, 8], close: [880, 885, 9], volume: [6, 10, 7] }],
      adjclose: [{ adjclose: [440, null, 9] }] } }, 1000);
  assert.deepEqual(rows, [['2026-11-27', 0.45, 0.455, 0.435, 0.44, 6], ['2026-11-30', 0.44, 0.445, 0.435, 0.4425, 10]]);
});

test('every bundled OHLC listing decodes to valid OHLC bars', () => {
  const { instruments } = read('catalog.json');
  for (const i of instruments.filter(({ ohlc }) => ohlc)) {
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

test('research windows keep the last N years of a listing, or everything', async () => {
  const { lastYears } = await import('../src/engine/index.js');
  const bars = Array.from({ length: 11 }, (_, i) => ({ time: Date.UTC(2016 + i, 5, 1), close: 1 + i }));
  assert.deepEqual(lastYears(bars, 3).map(({ close }) => close), [8, 9, 10, 11]);
  assert.equal(lastYears(bars, 'all'), bars);
  assert.deepEqual(lastYears([], 5), []);
});

test('research topics pick a dataset that fits them: real GCC prices for equities, synthetic for intraday, crypto and pairs', async () => {
  const { topicPreset } = await import('../src/engine/index.js');
  const gcc = { dataset: 'gcc', signal: 'trend', lookback: 20 };
  assert.deepEqual(topicPreset('equity', { ...gcc, dataset: 'pair', signal: 'spread' }), { dataset: 'gcc', signal: 'trend', lookback: 20 });
  assert.deepEqual(topicPreset('arbitrage', gcc), { dataset: 'pair', signal: 'spread', lookback: 20 }, 'a spread needs two series');
  assert.equal(topicPreset('intraday', gcc).dataset, 'intraday');
  assert.equal(topicPreset('crypto', gcc).dataset, 'crypto');
  assert.equal(topicPreset('costs', gcc), gcc, 'topics without a preset keep the current data');
  // An imported CSV stays selected, except that a spread without a second column falls back to a pair.
  const csv = { dataset: 'csv', signal: 'trend', lookback: 20 };
  assert.equal(topicPreset('intraday', csv).dataset, 'csv');
  assert.deepEqual(topicPreset('arbitrage', csv, { csvPair: true }), { dataset: 'csv', signal: 'spread', lookback: 20 });
  assert.equal(topicPreset('arbitrage', csv, { csvPair: false }).dataset, 'pair');
  // Leaving a spread for real single-listing data never keeps the spread signal.
  assert.equal(topicPreset('equity', { dataset: 'gcc', signal: 'spread', lookback: 20 }).signal, 'trend');
});

test('an unconfirmed jump on the latest session is not treated as a capital change', async () => {
  const { adjustCapitalChanges } = await import('../scripts/fetch-gcc-history.mjs');
  const rows = [...Array.from({ length: 5 }, (_, i) => [`2026-01-0${i + 1}`, 0.3, 100]), ['2026-01-06', 3, 100]];
  const { rows: out, events } = adjustCapitalChanges(rows);
  assert.deepEqual(events, []);
  assert.equal(out[0][1], 0.3, 'earlier history keeps its scale until a later session confirms the new level');
  // The same jump followed by a session at the new level is confirmed and adjusted.
  assert.equal(adjustCapitalChanges([...rows, ['2026-01-07', 3.05, 100]]).events.length, 1);
});

test('Muscat rows reject values and dates that are not plain numbers and real days', async () => {
  const { msxRows } = await import('../scripts/fetch-gcc-history.mjs');
  const rows = msxRows([
    { Date: '2026-12-01', Value: '0.400', Volume: '1,500' }, { Date: '2026-12-02', Value: '0,300', Volume: '10' },
    { Date: '2026-12-03', Value: '0x10', Volume: '10' }, { Date: '9999-99-99', Value: '0.5', Volume: '10' },
    { Date: '2026-12-04', Value: '1e2', Volume: '10' }, { Date: '2026-12-07', Value: '0.410', Volume: 'abc' },
  ]);
  assert.deepEqual(rows, [['2026-12-01', 0.4, 1500], ['2026-12-07', 0.41, null]]);
});

test('a refreshed history is rejected when it is unadjusted, shorter than before or starts later', async () => {
  const { historyProblem } = await import('../scripts/fetch-gcc-history.mjs');
  const make = (n, first = '2020-01-01') => Array.from({ length: n }, (_, i) => [new Date(Date.parse(first) + i * 864e5).toISOString().slice(0, 10), 1, 1, 1, 1, 1]);
  const previous = make(1000);
  assert.equal(historyProblem(make(1001), previous), null);
  assert.equal(historyProblem(make(1001), null), null, 'a new listing has nothing to compare with');
  assert.match(historyProblem(make(200), previous), /shorter/);
  assert.match(historyProblem(make(1000, '2021-06-01'), previous), /starts later/);
  assert.match(historyProblem(make(40), null), /only 40 sessions/);
});
