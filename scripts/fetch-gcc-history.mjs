// Refresh Quant Lab's GCC daily price history from Yahoo Finance's public chart endpoint.
// Writes public/market-history/<id>.json as [[YYYY-MM-DD, close, volume], ...] plus catalog.json.
// Runs in CI every 6 hours (see .github/workflows/ci.yml). A listing that fails keeps its
// previous file, so one bad request never empties the archive.
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const OUT = fileURLToPath(new URL('../public/market-history/', import.meta.url));
const SINCE = Date.UTC(2010, 0, 1) / 1000;
const MIN_ROWS = 60;

// Country -> exchange code (matches GCC_EQUITY_VENUES), Yahoo suffix, price divisor to the
// trading currency (Boursa Kuwait quotes in fils), and the listings bundled for that market.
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

async function chart(symbol) {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}`
    + `?period1=${SINCE}&period2=${Math.floor(Date.now() / 1000)}&interval=1d`;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const response = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0 (value-lever market history)' } });
    if (response.status === 429) { await sleep(5000 * (attempt + 1)); continue; }
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const result = (await response.json()).chart?.result?.[0];
    if (!result) throw new Error('empty result');
    return result;
  }
  throw new Error('rate limited');
}

async function previous(file) {
  try { return JSON.parse(await readFile(OUT + file, 'utf8')); } catch { return null; }
}

async function main() {
  await mkdir(OUT, { recursive: true });
  const instruments = [];
  const failed = [];
  for (const [country, market] of Object.entries(MARKETS)) {
    for (const [symbol, name, sector] of market.listings) {
      const id = `${country.toLowerCase()}-${symbol}`;
      let rows;
      try {
        rows = dropSpikes(toRows(await chart(symbol + market.suffix), market.divisor));
        if (rows.length < MIN_ROWS) throw new Error(`only ${rows.length} sessions`);
        await writeFile(`${OUT}${id}.json`, JSON.stringify(rows));
      } catch (error) {
        rows = await previous(`${id}.json`);
        failed.push(`${id} (${error.message}${rows ? ', kept previous file' : ''})`);
        if (!rows) continue;
      }
      instruments.push({ id, symbol, name, sector, country, venue: market.venue,
        first: rows[0][0], last: rows.at(-1)[0], count: rows.length });
      await sleep(400);
    }
  }
  if (!instruments.length) throw new Error('No GCC history could be fetched.');
  const keep = new Set(['catalog.json', ...instruments.map(({ id }) => `${id}.json`)]);
  for (const file of await readdir(OUT)) if (file.endsWith('.json') && !keep.has(file)) await rm(OUT + file);
  const catalog = {
    source: 'https://finance.yahoo.com/',
    provider: 'Yahoo Finance daily chart history',
    version: 7,
    updated: new Date().toISOString().slice(0, 10),
    adjustment: 'Adjusted for dividends, splits and bonus shares',
    instruments,
  };
  await writeFile(`${OUT}catalog.json`, `${JSON.stringify(catalog, null, 1)}\n`);
  console.log(`gcc-history: ${instruments.length} listings across ${new Set(instruments.map((i) => i.country)).size} markets, latest ${instruments.map((i) => i.last).sort().at(-1)}`);
  if (failed.length) console.log(`gcc-history: ${failed.length} issue(s): ${failed.join('; ')}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main().catch((error) => { console.error(`gcc-history: ${error.message}`); process.exit(1); });
