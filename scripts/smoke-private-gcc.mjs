// Run against a built or deployed app. --fixture exercises prices with synthetic provider responses.
import assert from 'node:assert/strict';
import { CASE_BACKEND_KEY, CASE_BACKEND_ORIGIN } from '../src/config/caseBackend.js';

const pw = await import(process.env.PLAYWRIGHT_PATH || 'playwright');
const browser = await (pw.default ?? pw).chromium.launch();
const base = new URL(process.argv[2]);
base.hash = 'tab=quant';
const fixture = process.argv.includes('--fixture');
const session = { workspace: '12345678-1000-4000-8000-123456789012', token: '1'.repeat(64) };
const venueCases = [['XDFM', 'AED'], ['XADS', 'AED'], ['XSAU', 'SAR'], ['DSMD', 'QAR'],
  ['XKUW', 'KWD'], ['MSX', 'OMR'], ['XBAH', 'BHD']];
const endpoint = `${CASE_BACKEND_ORIGIN}/functions/v1/quant-history`;
const page = await browser.newPage({ viewport: { width: 1440, height: 920 }, reducedMotion: 'reduce' });
page.setDefaultTimeout(15_000);
const errors = [];
page.on('pageerror', ({ message }) => errors.push(message));
const replay = page.getByRole('region', { name: 'GCC market replay' });
const source = replay.getByRole('button', { name: 'Private GCC feed' });
const expectPrice = (symbol) => replay.getByRole('heading', { name: symbol, exact: true }).waitFor();

try {
  await page.goto(base.href);
  await page.locator('.quant-lab').getByRole('button', { name: 'Market Replay', exact: true }).click();
  await source.click();
  await replay.getByRole('alert').getByText(/Connect your committee workspace editor link/).waitFor();
  assert.equal(await replay.getByLabel('Licensed exchange').locator('option').count(), 7);
  assert.equal(await replay.getByRole('region', { name: 'Strategy comparison' }).count(), 0);
  const denied = await page.request.post(endpoint, {
    headers: { origin: 'https://pemalahmad.github.io', apikey: CASE_BACKEND_KEY },
    data: { venue: 'MSX' },
  });
  assert.equal(denied.status(), 403);
  assert.equal(denied.headers()['cache-control'], 'private, no-store');

  if (fixture) {
    const statuses = [];
    const headers = { 'Access-Control-Allow-Origin': base.origin };
    await page.addInitScript((session) => localStorage.setItem('evls.committee-workspace.1', JSON.stringify(session)), session);
    await page.route(endpoint, async (route) => {
      const { workspace, token, venue, symbol } = route.request().postDataJSON();
      assert.equal(workspace, session.workspace);
      assert.equal(token, session.token);
      assert.ok(venueCases.some(([id]) => id === venue));
      statuses.push([venue, symbol]);
      if (!symbol) return route.fulfill({ headers, json: { instruments: ['ALPHA', 'BETA'].map((id) => ({
        id, name: `Fixture ${id}`, symbol: id, venue,
      })) } });
      const rows = Array.from({ length: 104 }, (_, i) => [
        new Date(Date.UTC(2025, 0, i + 1)).toISOString().slice(0, 10), (symbol === 'ALPHA' ? 25 : 40) + .2 * i, 10000,
      ]);
      return route.fulfill({ headers, json: { rows, adjustment: 'adjusted' } });
    });
    await page.reload();
    await page.locator('.quant-lab').getByRole('button', { name: 'Market Replay', exact: true }).click();
    await source.click();
    for (const [venue, currency] of venueCases) {
      await replay.getByLabel('Licensed exchange').selectOption(venue);
      await expectPrice('ALPHA');
      await replay.locator('.replay-close').getByText(currency, { exact: true }).waitFor();
      await replay.getByRole('img', { name: 'Net strategy equity · holdout', exact: true }).waitFor();
    }
    assert.ok(venueCases.every(([venue]) => statuses.some(([seen, symbol]) => seen === venue && symbol === 'ALPHA')));
    await replay.getByLabel('Second listing for spread').selectOption('BETA');
    await replay.getByRole('row', { name: /^Market-neutral spread/ }).waitFor();
    const before = statuses.length;
    await replay.getByRole('button', { name: 'Refresh prices' }).click();
    await replay.getByRole('row', { name: /^Market-neutral spread/ }).waitFor();
    assert.ok(statuses.length > before);
  }
  assert.deepEqual(errors, []);
  console.log(fixture ? 'Verified all seven exchange routes, private price backtests, pair alignment and refresh with fixture prices.'
    : 'Verified the live private feed denies anonymous access and does not render a price series.');
} finally {
  await browser.close();
}
