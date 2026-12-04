// Builds the two studies the app reads beside the price history, from the files already in public/market-history:
//   breadth.json   market breadth per country and for the region (src/engine/marketStudy.js, marketBreadth)
//   evidence.json  pooled indicator and scoreboard-input hit rates on held-out bars (indicatorEvidence, scoreboardEvidence)
// Run after `npm run gcc-history`. Reads no network. A listing that fails its integrity checks is left out and named.
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { decodeGccArchive, decodeGccBars } from '../src/engine/gccMarket.js';
import { indicatorEvidence, marketBreadth, scoreboardEvidence } from '../src/engine/marketStudy.js';

const DIR = fileURLToPath(new URL('../public/market-history/', import.meta.url));
const round = (x, dp) => (x == null ? null : Number(x.toFixed(dp)));

export async function buildStudy({ dir = DIR } = {}) {
  const catalog = JSON.parse(await readFile(dir + 'catalog.json', 'utf8'));
  const listings = [];
  const left = [];
  for (const instrument of catalog.instruments) {
    try {
      const rows = JSON.parse(await readFile(`${dir}${instrument.id}.json`, 'utf8'));
      const bars = instrument.ohlc ? decodeGccBars(rows, instrument) : decodeGccArchive(rows, instrument);
      listings.push({ id: instrument.id, country: instrument.country, bars });
    } catch (error) { left.push(`${instrument.id}: ${error.message}`); }
  }
  if (!listings.length) throw new Error('No listing could be read.');
  const updated = catalog.updated;

  const groups = marketBreadth(listings);
  for (const g of Object.values(groups)) { g.above50 = g.above50.map((x) => round(x, 4)); g.above200 = g.above200.map((x) => round(x, 4)); }
  const breadth = { version: 1, updated, listings: listings.length, sessions: groups.GCC.dates.length,
    countries: Object.fromEntries(Object.keys(groups).map((k) => [k, listings.filter((l) => k === 'GCC' || l.country === k).length])), groups };

  const slim = (t) => ({ calls: t.calls, hits: t.hits, rate: round(t.rate, 4) });
  const pair = (r) => ({ train: slim(r.train), holdout: slim(r.holdout), ...(r.edge !== undefined ? { edge: round(r.edge, 4) } : {}) });
  const horizons = {};
  let study = null;
  for (const horizon of [5, 10, 20]) {
    study = indicatorEvidence(listings, { horizon });
    horizons[horizon] = { baseline: slim(study.baseline), best: study.best,
      indicators: study.indicators.map((x) => ({ id: x.id, ...pair(x) })), path: study.path.map((s) => ({ count: s.count, added: s.added, ...pair(s) })) };
  }
  const sb = scoreboardEvidence(listings);
  const evidence = { version: 1, updated, listings: study.listings, skipped: study.skipped, bars: study.bars, split: study.split, threshold: study.threshold, horizons,
    scoreboard: { horizon: sb.horizon, listings: sb.listings, baseline: slim(sb.baseline), momentum: pair(sb.momentum), trend: pair(sb.trend) } };
  return { breadth, evidence, left };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const started = Date.now();
  const { breadth, evidence, left } = await buildStudy();
  await writeFile(DIR + 'breadth.json', JSON.stringify(breadth));
  await writeFile(DIR + 'evidence.json', JSON.stringify(evidence));
  for (const line of left) console.warn(`left out ${line}`);
  const g = breadth.groups.GCC;
  console.log(`breadth: ${breadth.listings} listings, ${breadth.sessions} sessions to ${g.dates.at(-1)}; ${Math.round(g.above50.at(-1) * 100)}% above the 50-day, ${Math.round(g.above200.at(-1) * 100)}% above the 200-day`);
  const ten = evidence.horizons[10];
  console.log(`evidence: ${evidence.listings} listings (${evidence.skipped} without OHLC or too short), ${evidence.bars} bars; 10-bar baseline ${ten.baseline.rate}, best at ${ten.best} indicator(s) ${ten.path[ten.best - 1].holdout.rate}, all ten ${ten.path.at(-1).holdout.rate}; ${((Date.now() - started) / 1000).toFixed(1)}s`);
}
