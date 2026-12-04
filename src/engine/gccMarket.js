import { parseCsv } from './market.js';
import { priceDataQuality, strategyBacktest } from './quantResearch.js';

export const GCC_EQUITY_VENUES = {
  XSAU: { name: 'Saudi Exchange', currency: 'SAR', source: 'https://www.saudiexchange.sa/wps/portal/saudiexchange/trading/market-services/market-information-services/ereference-data' },
  XDFM: { name: 'Dubai Financial Market', currency: 'AED', source: 'https://www.dfm.ae/the-exchange/statistics-reports/historical-data' },
  XADS: { name: 'Abu Dhabi Securities Exchange', currency: 'AED', source: 'https://www.adx.ae/' },
  DSMD: { name: 'Qatar Stock Exchange', currency: 'QAR', source: 'https://www.qe.com.qa/other-data-products' },
  XKUW: { name: 'Boursa Kuwait', currency: 'KWD', source: 'https://www.boursakuwait.com.kw/' },
  XBAH: { name: 'Bahrain Bourse', currency: 'BHD', source: 'https://bahrainbourse.com/en/Products%20and%20Services/InfoServices/Pages/market-data.aspx' },
  MSX: { name: 'Muscat Stock Exchange', currency: 'OMR', source: 'https://www.msx.om/market-watch-history.aspx' },
};

// The six GCC markets bundled in public/market-history, UAE first: [code, name, extra search words].
export const GCC_COUNTRIES = [
  ['AE', 'United Arab Emirates', 'UAE'], ['SA', 'Saudi Arabia', 'KSA'], ['QA', 'Qatar', ''],
  ['KW', 'Kuwait', ''], ['BH', 'Bahrain', ''], ['OM', 'Oman', 'Muscat'],
];
export const countrySearchText = (code) => {
  const country = GCC_COUNTRIES.find(([id]) => id === code);
  return country ? `${country[1]} ${country[2]}`.trim() : '';
};

const DAY = 86_400_000;
const MIN_BARS = 60;
const number = (value) => /^(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(value) ? Number(value) : NaN;
export const tradingDate = (time) => new Date(time).toISOString().slice(0, 10);

function isoDay(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return NaN;
  const time = Date.parse(value);
  return Number.isFinite(time) && tradingDate(time) === value ? time : NaN;
}

export function parseGccPriceCsv(text, adjusted = false) {
  if (typeof text !== 'string' || text.length > 1_000_000) throw new Error('Choose a daily price CSV under 1 MB.');
  const rows = parseCsv(text);
  const columns = Object.keys(rows[0] ?? {});
  const field = (names) => columns.find((header) => names.includes(header.toLowerCase().replace(/[\s_-]+/g, '')));
  const date = field(['date', 'tradingdate']);
  const close = adjusted ? field(['adjclose', 'adjustedclose']) : field(['close', 'closingprice']);
  const volume = field(['volume', 'volumetraded', 'tradedvolume']);
  if (!date || !close) throw new Error(`The CSV needs Date and ${adjusted ? 'Adjusted Close' : 'Close'} columns.`);
  if (rows.length < MIN_BARS || rows.length > 5000) throw new Error('Provide 60 to 5,000 daily observations per file.');
  const bars = rows.map((row) => ({
    time: isoDay(row[date]),
    close: number(row[close]),
    volume: volume && row[volume] !== '' ? number(row[volume]) : null,
  })).sort((a, b) => a.time - b.time);
  const quality = priceDataQuality(bars);
  if (quality.invalid) throw new Error('Use valid YYYY-MM-DD dates, positive prices and non-negative volume.');
  if (quality.duplicates) throw new Error('Use one row per trading date. Remove duplicate dates or split the export by ticker.');
  return bars;
}

/** The bars from the last `years` calendar years before the latest bar (inclusive), or all of them for 'all'. */
export function lastYears(bars, years) {
  if (years === 'all' || !bars.length) return years === 'all' ? bars : [];
  const end = new Date(bars.at(-1).time);
  // The same calendar day `years` earlier; 29 February maps to 28 February, not 1 March.
  const year = end.getUTCFullYear() - Number(years);
  const lastOfMonth = new Date(Date.UTC(year, end.getUTCMonth() + 1, 0)).getUTCDate();
  const from = Date.UTC(year, end.getUTCMonth(), Math.min(end.getUTCDate(), lastOfMonth));
  return bars.filter(({ time }) => time >= from);
}

function checkCatalog(rows, instrument) {
  if (!Array.isArray(rows) || rows.length !== instrument.count || rows[0]?.[0] !== instrument.first
    || rows.at(-1)?.[0] !== instrument.last) throw new Error('The downloaded history does not match its catalog.');
}

// Rows are [date, close, volume] (legacy) or [date, open, high, low, close, volume] (catalog v7).
export function decodeGccArchive(rows, instrument) {
  checkCatalog(rows, instrument);
  if (rows.some((row) => row.length !== 3 && row.length !== 6)) throw new Error('The downloaded history failed its integrity checks.');
  const bars = rows.map((row) => ({ time: isoDay(row[0]), close: row.length >= 6 ? row[4] : row[1], volume: row.length >= 6 ? row[5] : row[2] }));
  const quality = priceDataQuality(bars);
  if (quality.invalid || quality.duplicates || quality.badOrder || rows.length < MIN_BARS) {
    throw new Error('The downloaded history failed its integrity checks.');
  }
  return bars;
}

// Full OHLCV bars for the Charts tool. Needs 6-column rows.
export function decodeGccBars(rows, instrument) {
  const closes = decodeGccArchive(rows, instrument);
  return rows.map((row, i) => {
    if (row.length < 6) throw new Error('This history has no open, high and low prices.');
    const [, open, high, low, close, volume] = row;
    if (!(low > 0 && low <= Math.min(open, close) && Math.max(open, close) <= high)) throw new Error('The downloaded history failed its integrity checks.');
    return { time: closes[i].time, open, high, low, close, volume };
  });
}

export function compareGccStrategies(primary, comparison, { start, end, ...settings }) {
  const first = isoDay(start);
  const last = isoDay(end);
  const inRange = ({ time }) => time >= first && time <= last;
  const window = primary.filter(inRange);
  const secondary = comparison ? new Map(comparison.map(({ time, close }) => [time, close])) : null;
  const bars = secondary ? window.filter(({ time }) => secondary.has(time))
    .map((bar) => ({ ...bar, closeB: secondary.get(bar.time) })) : window;
  const summary = {
    count: bars.length,
    omitted: window.length - bars.length,
    largestGap: priceDataQuality(bars).largestGap / DAY,
    largeMoves: bars.slice(1).filter((bar, index) => Math.abs(bar.close / bars[index].close - 1) > .2).length,
  };
  if (bars.length < MIN_BARS) return { bars, summary, comparison: [] };
  const signals = secondary ? ['market', 'trend', 'revert', 'spread'] : ['market', 'trend', 'revert'];
  const results = signals.map((signal) => ({ signal, result: strategyBacktest(bars, { ...settings, signal }) }));
  if (results.some(({ result }) => !result)) return { bars, summary, comparison: [] };

  const { trades, boundary } = results[0].result;
  const dates = [bars[trades[0].fillBar].time, ...trades.map(({ bar }) => bars[bar].time)];
  const testDates = dates.slice(boundary);
  const align = (points, times) => points.map(({ y }, index) => ({ x: times[index], y }));
  return {
    bars, summary, holdoutFirst: dates[boundary + 1], holdoutCount: trades.length - boundary,
    comparison: results.map(({ signal, result }) => ({
      signal,
      full: { ...result.net, equity: align(result.net.equity, dates), drawdowns: align(result.net.drawdowns, dates), cost: result.cost },
      holdout: { ...result.split.test, equity: align(result.split.test.equity, testDates),
        drawdowns: align(result.split.test.drawdowns, testDates),
        cost: result.trades.slice(boundary).reduce((sum, { cost }) => sum + cost, 0) },
    })),
  };
}
