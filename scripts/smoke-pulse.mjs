// Live Market smoke test: deal flow renders and filters, and an open page picks up a newer
// live/pulse.json without a reload. Run against a built site with Playwright (or set PLAYWRIGHT_PATH).
import assert from 'node:assert/strict';
const pw = await import(process.env.PLAYWRIGHT_PATH || 'playwright');
const { chromium } = pw.default ?? pw;
const browser = await chromium.launch();
const base = new URL(process.argv[2]);
const errors = [];
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 920 }, reducedMotion: 'no-preference' });
  page.on('pageerror', ({ message }) => errors.push(message));
  page.on('console', (entry) => { if (/content security policy/i.test(entry.text())) errors.push(entry.text()); });
  // Serve the real snapshot first; later serve a newer one with Emaar's last price moved.
  const live = new URL('live/pulse.json', base).href;
  const original = await (await page.request.get(live)).json();
  const emaar = original.markets.find((m) => m.id === 'emaar');
  const moved = Math.round(emaar.series.at(-1)[1] * 1.02 * 100) / 100;
  let payload = original;
  await page.route(live + '*', (route) => route.fulfill({ contentType: 'application/json', body: JSON.stringify(payload) }));
  base.hash = 'tab=pulse';
  await page.goto(base.href);
  const flow = page.locator('.deal-flow');
  await flow.waitFor();
  const all = await flow.locator('.deal-list > li').count();
  assert.ok(all > 0, 'deals are listed');
  const kinds = flow.locator('.deal-kinds button');
  await kinds.nth(1).click();
  const filtered = await flow.locator('.deal-list > li').count();
  assert.ok(filtered > 0 && filtered <= all, 'a kind filter narrows the list');
  await kinds.first().click();
  // Alert rules: the examples are listed with their readings; adding, switching off and deleting a rule work.
  const rules = page.locator('.alert-list > li');
  const start = await rules.count();
  assert.ok(start >= 5, 'the example rules are listed');
  await page.locator('.alert-add select').first().selectOption('headline');
  await page.locator('.alert-add input').fill('Dubai');
  assert.match(await page.locator('.alert-preview').innerText(), /A headline names Dubai/);
  await page.locator('.alert-add').getByRole('button', { name: 'Add rule' }).click();
  assert.equal(await rules.count(), start + 1, 'a rule is added');
  const added = rules.filter({ hasText: 'A headline names Dubai' });
  await added.getByRole('switch').click();
  assert.match(await added.innerText(), /Off/, 'a rule can be switched off');
  await added.getByRole('button', { name: /^Delete/ }).click();
  assert.equal(await rules.count(), start, 'a rule is deleted');
  const firing = await page.locator('.alert-list > li.firing').count();
  if (firing) assert.ok(await page.locator('.alert-mark').count() > 0, 'a firing rule marks the widgets it points at');
  // Portfolio marks and the since-last-visit strip render; the daily mark is read before the new prices arrive.
  await page.locator('.visit-card').waitFor();
  await page.locator('.marks-card').getByRole('button', { name: '1 day' }).click();
  const total = () => page.locator('.marks-total').innerText();
  const before = await total();

  payload = { ...original, generatedAt: new Date(Date.parse(original.generatedAt) + 15 * 60_000).toISOString(),
    markets: original.markets.map((m) => (m.id === 'emaar' ? { ...m, series: [...m.series.slice(0, -1), [m.series.at(-1)[0], moved]] } : m)) };
  await page.getByRole('tab', { name: 'Dubai & GCC' }).click().catch(() => {});
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  const row = page.locator('tr', { has: page.locator('td:first-child', { hasText: /^Emaar Properties\b/ }) });
  await row.locator('td.tick-up').waitFor({ timeout: 10_000 });
  await page.waitForFunction((was) => document.querySelector('.marks-total')?.innerText !== was, before, { timeout: 10_000 });
  const hosp = await page.locator('.marks-table tr', { hasText: 'Hospitality' }).innerText();
  assert.notEqual(await total(), before, 'the marked portfolio moves with the new Emaar price');
  assert.match(hosp, /Emaar Properties/, 'hospitality is marked to Emaar Properties');
  assert.match(await row.innerText(), new RegExp(moved.toFixed(2).replace(/0+$/, '').replace(/\.$/, '').replace('.', '\\.')));
  await page.setViewportSize({ width: 320, height: 850 });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Live Market fits 320px');
  assert.deepEqual(errors, []);
  console.log(`Verified ${start} alert rules (${firing} firing; add, switch off, delete), ${all} deals with kind filters, and a newer live/pulse.json picked up without a reload (Emaar ${moved}, flashed up, portfolio mark moved), and the 320px fit.`);
} finally {
  await browser.close();
}
