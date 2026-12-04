import assert from 'node:assert/strict';
import test from 'node:test';
import { matchScore, rankItems, buildCommands } from '../src/ui/search.js';
import { requestNavigation, takeNavigation } from '../src/ui/navigation.js';

const catalog = { instruments: [
  { id: 'ae-EMAAR', symbol: 'EMAAR', name: 'Emaar Properties', sector: 'Real estate', country: 'AE', venue: 'XDFM' },
  { id: 'kw-NBK', symbol: 'NBK', name: 'National Bank of Kuwait', sector: 'Banks', country: 'KW', venue: 'XKUW' },
  { id: 'sa-1120', symbol: '1120', name: 'Al Rajhi Bank', sector: 'Banks', country: 'SA', venue: 'XSAU' },
  { id: 'om-BKMB', symbol: 'BKMB', name: 'Bank Muscat', sector: 'Financials', country: 'OM', venue: 'MSX', ohlc: false },
] };

test('every query word must match the start of a word or appear inside one', () => {
  assert.ok(matchScore('National Bank of Kuwait', 'kuwait bank') > 0);
  assert.equal(matchScore('National Bank of Kuwait', 'kuwait oil'), null);
  assert.ok(matchScore('Emaar Properties', 'prop') > matchScore('Emaar Properties', 'rop'), 'word starts rank above inner matches');
  assert.ok(matchScore('Monte Carlo', '') === 0, 'an empty query matches everything');
});

test('matching ignores case and Arabic-style diacritics in Latin names', () => {
  assert.ok(matchScore('Société Générale', 'societe') > 0);
  assert.ok(matchScore('EMAAR', 'emaar') > 0);
});

test('ranking puts exact symbol matches first and keeps ties in input order', () => {
  const items = [{ text: 'NBK National Bank of Kuwait' }, { text: 'Al Rajhi Bank' }, { text: 'Banks sector' }];
  assert.deepEqual(rankItems(items, 'bank', { text: (x) => x.text }).map((x) => x.text), ['NBK National Bank of Kuwait', 'Al Rajhi Bank', 'Banks sector']);
  assert.deepEqual(rankItems(items, 'nbk', { text: (x) => x.text }).map((x) => x.text), ['NBK National Bank of Kuwait']);
  assert.equal(rankItems(items, '', { text: (x) => x.text, limit: 2 }).length, 2);
});

test('the command index covers tabs, lab views, quant workspaces, explorers, research topics and listings', () => {
  const commands = buildCommands({ catalog });
  const groups = new Set(commands.map((c) => c.group));
  assert.deepEqual([...groups], ['Go to', 'Portfolio Lab', 'Quant Lab', 'Explorers', 'Strategy research', 'GCC listings']);
  assert.equal(commands.filter((c) => c.group === 'Strategy research').length, 17);
  assert.equal(commands.filter((c) => c.group === 'GCC listings').length, 4);
  const nbk = commands.find((c) => c.id === 'listing:kw-NBK');
  assert.deepEqual(nbk.target, { tab: 'quant', workspace: 'charts', listing: 'kw-NBK' });
  // Charts & signals is the first Quant Lab workspace, and Charts is no longer an explorer.
  assert.equal(commands.find((c) => c.group === 'Quant Lab').id, 'quant:charts');
  assert.ok(!commands.some((c) => c.id === 'explorer:charts'));
  assert.match(nbk.hint, /Boursa Kuwait/);
  assert.equal(rankItems(commands, 'rajhi', { text: (c) => c.text })[0].id, 'listing:sa-1120');
  // A close-only listing (Oman) has no candles, so it opens in Market Replay instead of Charts.
  const bkmb = commands.find((c) => c.id === 'listing:om-BKMB');
  assert.deepEqual(bkmb.target, { tab: 'quant', workspace: 'replay', replayListing: 'om-BKMB' });
  assert.match(bkmb.hint, /Muscat Stock Exchange · backtest/);
  assert.equal(rankItems(commands, 'oman', { text: (c) => c.text })[0].id, 'listing:om-BKMB');
  assert.equal(rankItems(commands, 'monte', { text: (c) => c.text })[0].id, 'explorer:monte');
  assert.ok(commands.every((c) => c.label && c.text && c.target), 'every command has a label, search text and target');
  // The app opens on the Overview, and the Quant Lab is a tab of its own, not a Portfolio Lab view.
  assert.deepEqual(commands.filter((c) => c.group === 'Go to').map((c) => c.id),
    ['tab:overview', 'tab:pulse', 'tab:market', 'tab:entry', 'tab:value', 'tab:portfolio', 'tab:quant']);
  assert.ok(!commands.some((c) => c.id === 'lab:quant'));
  assert.equal(rankItems(commands, 'strategy overview', { text: (c) => c.text })[0].id, 'tab:overview');
});

test('without a catalog the index still lists every non-listing command', () => {
  assert.equal(buildCommands({}).filter((c) => c.group === 'GCC listings').length, 0);
  assert.ok(buildCommands({}).length > 30);
});

test('a navigation request is taken once per field, by whoever handles it', () => {
  requestNavigation({ tab: 'portfolio', lab: 'quant', workspace: 'explore', tool: 'charts', listing: 'kw-NBK' });
  assert.deepEqual(takeNavigation(['tab', 'lab']), { tab: 'portfolio', lab: 'quant' });
  assert.deepEqual(takeNavigation(['tab', 'lab']), {}, 'already taken');
  assert.deepEqual(takeNavigation(['workspace', 'tool', 'topic']), { workspace: 'explore', tool: 'charts' });
  assert.deepEqual(takeNavigation(['listing']), { listing: 'kw-NBK' });
  requestNavigation({ tab: 'pulse' });
  assert.deepEqual(takeNavigation(['listing']), {}, 'a new request clears unconsumed fields of the old one');
});
