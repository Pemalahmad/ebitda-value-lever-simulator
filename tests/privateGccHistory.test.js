import assert from 'node:assert/strict';
import test from 'node:test';
import { quantHistoryHandler } from '../supabase/functions/quant-history/handler.mjs';

const workspace = 'a83e62f1-b555-4aea-a117-661ac51f9ae0';
const credentials = { workspace, token: 'a'.repeat(64) };
const config = { SUPABASE_URL: 'https://example.supabase.co', SUPABASE_ANON_KEY: 'publishable',
  QUANT_WORKSPACE_ID: workspace, QUANT_ARGAAM_API_KEY: 'server-only-test-key' };
const request = (body, origin = 'https://pemalahmad.github.io') => new Request('https://example.supabase.co/functions/v1/quant-history', {
  method: 'POST', headers: { origin, 'Content-Type': 'application/json' }, body: JSON.stringify(body),
});
const success = (data, meta) => Response.json({ success: true, data, meta });
const handler = (fetcher, values = config) => quantHistoryHandler({
  env: (key) => values[key], fetcher, now: () => new Date('2026-12-04T15:00:00Z'),
});

test('private history rejects unauthenticated, foreign-origin and viewer requests without calling the vendor', async () => {
  const fetcher = async (url) => {
    assert.match(String(url), /supabase\.co\/rest\/v1\/rpc\/portfolio_case_workspace$/);
    return Response.json({ role: 'viewer' });
  };
  const handle = handler(fetcher);
  for (const response of [
    await handle(request({ venue: 'MSX' })),
    await handle(request({ ...credentials, venue: 'MSX' }, 'https://another.example')),
    await handle(request({ ...credentials, venue: 'MSX' })),
    await handle(request({ ...credentials, workspace: '12345678-0000-0000-0000-000000000000', venue: 'MSX' })),
  ]) {
    assert.equal(response.status, 403);
    assert.equal(response.headers.get('Cache-Control'), 'private, no-store');
    assert.deepEqual(await response.json(), { code: 'denied' });
  }
});

test('an approved editor sees unconfigured status while licensed credentials are missing', async () => {
  const handle = handler(async (url) => {
    assert.match(String(url), /supabase\.co/);
    return Response.json({ role: 'editor' });
  }, { ...config, QUANT_ARGAAM_API_KEY: undefined });
  const response = await handle(request({ ...credentials, venue: 'MSX' }));
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { code: 'unconfigured' });
});

test('private listings use the documented market ID for all seven exchanges and paginate', async () => {
  const venues = [['XDFM', 'AE'], ['XADS', 'AE'], ['XSAU', 'SA'], ['DSMD', 'QA'], ['XKUW', 'KW'], ['MSX', 'OM'], ['XBAH', 'BH']];
  const requested = [];
  const handle = handler(async (url, options) => {
    if (typeof url === 'string') {
      assert.equal(JSON.parse(options.body).p_token, credentials.token);
      return Response.json({ role: 'editor' });
    }
    assert.equal(url.origin, 'https://api.argaam.com');
    assert.equal(url.pathname, '/api/v1.1/companies');
    assert.equal(options.headers.apikey, config.QUANT_ARGAAM_API_KEY);
    assert.equal(url.searchParams.has('apikey'), false);
    const market = url.searchParams.get('marketIds');
    const page = url.searchParams.get('page');
    requested.push(`${market}/${page}`);
    if (page === '1') return success([{ Ticker: `A${market}`, CompanyNameEn: 'Example first' }], { hasNextPage: true });
    return success([{ Ticker: `B${market}`, CompanyNameEn: 'Example second' }], { hasNextPage: false });
  });
  for (const [venue, country] of venues) {
    const response = await handle(request({ ...credentials, venue }));
    const { instruments } = await response.json();
    assert.equal(response.status, 200);
    assert.equal(instruments.length, 2);
    assert.ok(instruments.every((item) => item.venue === venue && item.country === country));
  }
  assert.deepEqual(requested, venues.flatMap((_, i) => [`${i + 1}/1`, `${i + 1}/2`]));
});

test('private history uses chronological closes on one adjustment basis and fails closed for invalid data', async () => {
  const records = [{ tradingDate: '2026-12-03T00:00:00', close: 4.1, adjustedClose: 4, volume: 1000 },
    { date: '2026-12-02', close: 4, adjustedClose: 3.8 }];
  const handle = handler(async (url) => {
    if (typeof url === 'string') return Response.json({ role: 'editor' });
    assert.equal(url.pathname, '/api/v1.1/companies/BKMB/price/history');
    assert.equal(url.searchParams.get('marketId'), '6');
    assert.equal(url.searchParams.get('from'), '2022-01-01');
    assert.equal(url.searchParams.get('to'), '2026-12-04');
    return success(records);
  });
  const run = () => handle(request({ ...credentials, venue: 'MSX', symbol: 'BKMB' }));
  assert.deepEqual(await (await run()).json(), { adjustment: 'adjusted',
    rows: [['2026-12-02', 3.8, null], ['2026-12-03', 4, 1000]] });
  delete records[1].adjustedClose;
  assert.deepEqual(await (await run()).json(), { adjustment: 'reported',
    rows: [['2026-12-02', 4, null], ['2026-12-03', 4.1, 1000]] });
  records.push(records[1]);
  assert.equal((await run()).status, 502);
});
