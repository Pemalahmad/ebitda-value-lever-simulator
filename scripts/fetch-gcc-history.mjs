// Refresh Quant Lab's GCC daily price history. Five markets come from Yahoo Finance's public chart
// endpoint as adjusted OHLCV rows [[YYYY-MM-DD, open, high, low, close, volume], ...]. Oman is not on
// Yahoo, so it comes from the Muscat Stock Exchange's own company chart data, which publishes daily
// closes only: those files are [[YYYY-MM-DD, close, volume], ...]. Writes public/market-history/<id>.json
// plus catalog.json.
// Runs in CI every 6 hours (see .github/workflows/ci.yml). A listing that fails keeps its
// previous file, so one bad request never empties the archive.
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const OUT = fileURLToPath(new URL('../public/market-history/', import.meta.url));
const SINCE = Date.UTC(2010, 0, 1) / 1000;
const MIN_ROWS = 60;
const FETCH_MS = 20_000;
const BUDGET_MS = 300_000;   // the CI step stops at 6 minutes; past this, remaining listings keep their previous file

// Country -> exchange code (matches GCC_EQUITY_VENUES), Yahoo suffix, price divisor to the
// trading currency (Boursa Kuwait quotes in fils), and the listings bundled for that market.
// `source: 'msx'` reads the Muscat Stock Exchange instead of Yahoo.
const YAHOO = { source: 'Yahoo Finance daily chart history', adjustment: 'Adjusted for dividends, splits and bonus shares', ohlc: true };
const MSX = {
  source: 'Muscat Stock Exchange company chart data',
  adjustment: 'Back-adjusted on days that move beyond the 10% daily price limit (splits, bonus and rights issues, with any same-day cash dividend); other cash dividends are not added',
  ohlc: false,
};
export const MARKETS = {
  AE: { venue: 'XDFM', suffix: '.AE', divisor: 1, listings: [
    ['EMAAR', 'Emaar Properties', 'Real Estate'], ['EMIRATESNBD', 'Emirates NBD', 'Financials'],
    ['DIB', 'Dubai Islamic Bank', 'Financials'], ['DEWA', 'Dubai Electricity and Water Authority', 'Utilities'],
    ['SALIK', 'Salik', 'Industrials'], ['DU', 'Emirates Integrated Telecommunications (du)', 'Telecommunications'],
    ['AIRARABIA', 'Air Arabia', 'Industrials'], ['ARMX', 'Aramex', 'Industrials'],
    ['EMAARDEV', 'Emaar Development', 'Real Estate'], ['PARKIN', 'Parkin', 'Industrials'],
  ] },
  SA: { venue: 'XSAU', suffix: '.SR', divisor: 1, listings: [
    ['2222', 'Saudi Aramco', 'Energy'], ['1120', 'Al Rajhi Bank', 'Financials'],
    ['1180', 'Saudi National Bank', 'Financials'], ['2010', 'SABIC', 'Materials'],
    ['7010', 'Saudi Telecom Company', 'Telecommunications'], ['1211', "Ma'aden", 'Materials'],
    ['1150', 'Alinma Bank', 'Financials'], ['1010', 'Riyad Bank', 'Financials'],
    ['2280', 'Almarai', 'Consumer Staples'], ['4013', 'Dr. Sulaiman Al Habib', 'Health Care'],
  ] },
  QA: { venue: 'DSMD', suffix: '.QA', divisor: 1, listings: [
    ['QNBK', 'Qatar National Bank', 'Financials'], ['IQCD', 'Industries Qatar', 'Industrials'],
    ['QIBK', 'Qatar Islamic Bank', 'Financials'], ['ORDS', 'Ooredoo', 'Telecommunications'],
    ['MARK', 'AlRayan Bank', 'Financials'], ['CBQK', 'Commercial Bank of Qatar', 'Financials'],
    ['QGTS', 'Qatar Gas Transport (Nakilat)', 'Energy'], ['MPHC', 'Mesaieed Petrochemical', 'Materials'],
  ] },
  KW: { venue: 'XKUW', suffix: '.KW', divisor: 1000, listings: [
    ['NBK', 'National Bank of Kuwait', 'Financials'], ['KFH', 'Kuwait Finance House', 'Financials'],
    ['ZAIN', 'Zain', 'Telecommunications'], ['BOUBYAN', 'Boubyan Bank', 'Financials'],
    ['MABANEE', 'Mabanee', 'Real Estate'], ['GBK', 'Gulf Bank', 'Financials'],
    ['HUMANSOFT', 'Humansoft', 'Consumer Discretionary'],
  ] },
  BH: { venue: 'XBAH', suffix: '.BH', divisor: 1, listings: [
    ['NBB', 'National Bank of Bahrain', 'Financials'], ['BBK', 'Bank of Bahrain and Kuwait', 'Financials'],
    ['ALBH', 'Aluminium Bahrain (Alba)', 'Materials'], ['GFH', 'GFH Financial Group', 'Financials'],
    ['BISB', 'Bahrain Islamic Bank', 'Financials'],
  ] },
  OM: { venue: 'MSX', source: 'msx', listings: [
    ['BKMB', 'Bank Muscat', 'Financials'], ['BKSB', 'Sohar International Bank', 'Financials'],
    ['NBOB', 'National Bank of Oman', 'Financials'], ['BKDB', 'Bank Dhofar', 'Financials'],
    ['OTEL', 'Oman Telecommunications (Omantel)', 'Telecommunications'], ['ORDS', 'Ooredoo Oman', 'Telecommunications'],
    ['OQGN', 'OQ Gas Networks', 'Utilities'], ['OQEP', 'OQ Exploration and Production', 'Energy'],
    ['ASCO', 'Asyad Shipping', 'Industrials'],
  ] },
};

const day = (seconds) => new Date(seconds * 1000).toISOString().slice(0, 10);
const round = (value) => Math.round(value * 10_000) / 10_000;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Adjusted OHLCV rows: each bar's prices are scaled by Yahoo's adjclose/close for that day
// (dividends, splits and bonus shares), then by `divisor`. Days with a missing adjclose keep
// factor 1. Rows that are not internally consistent OHLC are dropped.
export function toRows(result, divisor = 1) {
  const times = result?.timestamp ?? [];
  const quote = result?.indicators?.quote?.[0] ?? {};
  const adj = result?.indicators?.adjclose?.[0]?.adjclose ?? [];
  // A day without adjclose takes the last known adjustment factor (or the next one at the start),
  // so it stays on the same adjusted scale as its neighbours instead of jumping to raw prices.
  const factors = times.map((_, i) => (Number.isFinite(adj[i]) && adj[i] > 0 && quote.close?.[i] > 0 ? adj[i] / quote.close[i] : null));
  for (let i = 1; i < factors.length; i += 1) factors[i] ??= factors[i - 1];
  for (let i = factors.length - 2; i >= 0; i -= 1) factors[i] ??= factors[i + 1];
  const byDay = new Map();
  times.forEach((time, i) => {
    const raw = [quote.open?.[i], quote.high?.[i], quote.low?.[i], quote.close?.[i]];
    if (!raw.every((v) => Number.isFinite(v) && v > 0)) return;
    const factor = factors[i] ?? 1;
    const [open, high, low, close] = raw.map((v) => round(v * factor / divisor));
    if (!(low <= Math.min(open, close) && Math.max(open, close) <= high)) return;
    const volume = quote.volume?.[i];
    byDay.set(day(time), [day(time), open, high, low, close, Number.isFinite(volume) && volume >= 0 ? volume : null]);
  });
  return [...byDay.values()].sort((a, b) => (a[0] < b[0] ? -1 : 1));
}

// Bad prints in the source: a jump of more than 40% from the last good close that comes back
// within 20% of it inside 5 sessions (e.g. Qatar banks at 10x for a day, Mabanee at 0.0005 KWD
// for several days). Those rows are dropped; a move that holds is kept. Wild highs and lows are
// cut back to the candle body.
export function dropSpikes(rows, { jump = .4, back = .2, span = 5 } = {}) {
  const out = [];
  let i = 0;
  // Leading bad prints have no earlier close to compare with: drop a first row that is more
  // than 40% away from the next one when the next two agree with each other.
  while (i + 2 < rows.length && Math.abs(rows[i][4] / rows[i + 1][4] - 1) > jump && Math.abs(rows[i + 2][4] / rows[i + 1][4] - 1) < back) i += 1;
  while (i < rows.length) {
    const prev = out.at(-1)?.[4];
    const move = prev ? rows[i][4] / prev - 1 : 0;
    if (Math.abs(move) > jump) {
      let j = i + 1;
      while (j < rows.length && j <= i + span && Math.abs(rows[j][4] / prev - 1) >= back) j += 1;
      if (j < rows.length && j <= i + span) { i = j; continue; }
    }
    out.push(tameWicks(rows[i], jump));
    i += 1;
  }
  return out;
}

// A high more than 40% above the candle body, or a low more than 40% below it, is a bad tick
// (daily GCC price limits are 10-15%): cut it back to the body so it cannot stretch the chart.
function tameWicks(row, jump) {
  const [day, open, high, low, close, volume] = row;
  const top = Math.max(open, close);
  const bottom = Math.min(open, close);
  if (high <= top * (1 + jump) && low >= bottom * (1 - jump)) return row;
  return [day, open, high > top * (1 + jump) ? top : high, low < bottom * (1 - jump) ? bottom : low, close, volume];
}

// Muscat Stock Exchange company chart rows -> [[YYYY-MM-DD, close, volume], ...]. Intraday ticks
// (a time after the date) and rows without a positive close are dropped; the last row of a day wins.
// Prices must be plain decimals: "0,300" (a decimal comma), "0x10" and "1e2" are refused, not guessed.
// Volumes may carry thousands separators. Dates must be real calendar days.
const PRICE = /^\d+(\.\d+)?$/;
const COUNT = /^(\d{1,3}(,\d{3})+|\d+)(\.\d+)?$/;
const realDay = (date) => /^\d{4}-\d{2}-\d{2}$/.test(date) && new Date(`${date}T00:00:00Z`).toISOString().slice(0, 10) === date;
const safeDay = (date) => { try { return realDay(date); } catch { return false; } };
export function msxRows(data) {
  const byDay = new Map();
  for (const row of Array.isArray(data) ? data : []) {
    const date = String(row?.Date ?? '');
    if (!safeDay(date)) continue;
    const value = String(row.Value ?? '').trim();
    if (!PRICE.test(value)) continue;
    const close = Number(value);
    if (!(Number.isFinite(close) && close > 0)) continue;
    const count = String(row.Volume ?? '').trim();
    byDay.set(date, [date, round(close), COUNT.test(count) ? Number(count.replace(/,/g, '')) : null]);
  }
  return [...byDay.values()].sort((a, b) => (a[0] < b[0] ? -1 : 1));
}

// The Muscat Stock Exchange caps a session's move at 10% from the previous close, so a close-to-close
// move clearly beyond it (one price tick and half a percent of slack) is a capital change: a split,
// bonus issue or rights issue. Every earlier close is scaled by that ratio and volume by its inverse,
// so the series is continuous. Cash dividends stay in the prices as traded. Rows are [date, close, volume].
const beyondLimit = (close, prev, limit, tick) => Math.abs(close / prev - 1) > limit + tick / prev + 0.005;

// A jump on the latest session has no later session to confirm it: it may be a real capital change or one bad
// print. It is not used to rescale the history (and msxHistory holds that session back until the next one).
export function adjustCapitalChanges(rows, { limit = 0.1, tick = 0.001 } = {}) {
  const out = rows.map((row) => [...row]);
  const events = [];
  let factor = 1;
  for (let i = out.length - 1; i >= 0; i -= 1) {
    const [, close, volume] = rows[i];
    out[i] = [rows[i][0], round(close * factor), volume == null ? null : Math.round(volume / factor)];
    if (i === 0) break;
    const ratio = close / rows[i - 1][1];
    if (i < rows.length - 1 && beyondLimit(close, rows[i - 1][1], limit, tick)) {
      factor *= ratio;
      events.unshift({ day: rows[i][0], ratio: Math.round(ratio * 1e6) / 1e6 });
    }
  }
  return { rows: out, events };
}

async function msxHistory(symbol) {
  const url = `https://www.msx.om/company-chart-data.aspx?s=${encodeURIComponent(symbol)}`;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const response = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0 (value-lever market history)', referer: 'https://www.msx.om/' }, signal: AbortSignal.timeout(FETCH_MS) });
    if (response.status === 429 || response.status >= 500) { await sleep(5000 * (attempt + 1)); continue; }
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const since = day(SINCE);
    // Bad one-off prints are removed with the same spike rule as Yahoo (on a 6-column copy).
    const closes = msxRows(await response.json()).filter(([date]) => date >= since);
    let clean = dropSpikes(closes.map(([d, c, v]) => [d, c, c, c, c, v])).map(([d, , , , c, v]) => [d, c, v]);
    // Hold back a latest session that jumps beyond the daily limit until the next session confirms it.
    if (clean.length > 1 && beyondLimit(clean.at(-1)[1], clean.at(-2)[1], 0.1, 0.001)) clean = clean.slice(0, -1);
    return adjustCapitalChanges(clean).rows;
  }
  throw new Error('rate limited');
}

async function chart(symbol) {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}`
    + `?period1=${SINCE}&period2=${Math.floor(Date.now() / 1000)}&interval=1d`;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const response = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0 (value-lever market history)' }, signal: AbortSignal.timeout(FETCH_MS) });
    if (response.status === 429) { await sleep(5000 * (attempt + 1)); continue; }
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const result = (await response.json()).chart?.result?.[0];
    if (!result) throw new Error('empty result');
    // Without adjusted closes the rows would be raw prices under an "adjusted" label: keep the previous file instead.
    if (!result.indicators?.adjclose?.[0]?.adjclose?.some((v) => Number.isFinite(v) && v > 0)) throw new Error('no adjusted prices in the response');
    return result;
  }
  throw new Error('rate limited');
}

/**
 * Why a refreshed history must not replace the previous file, or null when it may: too short, much shorter than
 * before, or starting later than before (a truncated response). Rows are any row shape with the date first.
 */
export function historyProblem(rows, previousRows, { minRows = MIN_ROWS } = {}) {
  if (rows.length < minRows) return `only ${rows.length} sessions`;
  if (!previousRows?.length) return null;
  if (rows.length < previousRows.length * 0.9) return `shorter than the previous file (${rows.length} vs ${previousRows.length} sessions)`;
  if (Date.parse(rows[0][0]) - Date.parse(previousRows[0][0]) > 31 * 86_400_000) return `starts later than the previous file (${rows[0][0]} vs ${previousRows[0][0]})`;
  return null;
}

async function previous(file) {
  try { return JSON.parse(await readFile(OUT + file, 'utf8')); } catch { return null; }
}

async function main() {
  await mkdir(OUT, { recursive: true });
  const instruments = [];
  const failed = [];
  const writes = [];   // written together at the end, so files and catalog can never disagree
  const started = Date.now();
  for (const [country, market] of Object.entries(MARKETS)) {
    for (const [symbol, name, sector] of market.listings) {
      const id = `${country.toLowerCase()}-${symbol}`;
      const meta = market.source === 'msx' ? MSX : YAHOO;
      let rows;
      const before = await previous(`${id}.json`);
      try {
        if (Date.now() - started > BUDGET_MS) throw new Error('time budget used');
        rows = market.source === 'msx' ? await msxHistory(symbol)
          : dropSpikes(toRows(await chart(symbol + market.suffix), market.divisor));
        const problem = historyProblem(rows, before);
        if (problem) throw new Error(problem);
        writes.push([`${OUT}${id}.json`, JSON.stringify(rows)]);
      } catch (error) {
        rows = before;
        failed.push(`${id} (${error.message}${rows ? ', kept previous file' : ''})`);
        if (!rows) continue;
      }
      instruments.push({ id, symbol, name, sector, country, venue: market.venue,
        source: meta.source, adjustment: meta.adjustment, ohlc: meta.ohlc,
        first: rows[0][0], last: rows.at(-1)[0], count: rows.length });
      await sleep(400);
    }
  }
  if (!instruments.length) throw new Error('No GCC history could be fetched.');
  const keep = new Set(['catalog.json', ...instruments.map(({ id }) => `${id}.json`)]);
  for (const file of await readdir(OUT)) if (file.endsWith('.json') && !keep.has(file)) await rm(OUT + file);
  for (const [file, body] of writes) await writeFile(file, body);
  const catalog = {
    source: 'https://finance.yahoo.com/ and https://www.msx.om/',
    provider: 'Yahoo Finance daily chart history (UAE, Saudi Arabia, Qatar, Kuwait, Bahrain); Muscat Stock Exchange (Oman)',
    version: 8,
    updated: new Date().toISOString().slice(0, 10),
    adjustment: 'Per listing: see each instrument. Yahoo listings are dividend and split adjusted; Oman is split, bonus and rights adjusted',
    instruments,
  };
  await writeFile(`${OUT}catalog.json`, `${JSON.stringify(catalog, null, 1)}\n`);
  console.log(`gcc-history: ${instruments.length} listings across ${new Set(instruments.map((i) => i.country)).size} markets, latest ${instruments.map((i) => i.last).sort().at(-1)}`);
  if (failed.length) console.log(`gcc-history: ${failed.length} issue(s): ${failed.join('; ')}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main().catch((error) => { console.error(`gcc-history: ${error.message}`); process.exit(1); });
