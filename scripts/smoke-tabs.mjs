// Opens every tab from a cold start and checks it renders, with no script errors, no Content-Security-Policy
// violations and no failed requests. Run against a built site with Playwright installed, or set PLAYWRIGHT_PATH.
import assert from 'node:assert/strict';
import { TABS } from '../src/ui/routes.js';

const pw = await import(process.env.PLAYWRIGHT_PATH || 'playwright');
const { chromium } = pw.default ?? pw;
const browser = await chromium.launch();
const base = new URL(process.argv[2]);
const errors = [];
// One element that only exists once the tab's own code has loaded and drawn.
const LANDMARK = { overview: '.doctrine-table', pulse: '#tab-panel .doc', market: '#tab-panel h2', entry: '#tab-panel h2', value: '.panel.levers', portfolio: '.lab-doc', quant: '.quant-lab' };
try {
  for (const width of [1440, 390]) {
    const context = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: 'reduce' });
    const page = await context.newPage();
    page.setDefaultTimeout(15_000);
    page.on('pageerror', ({ message }) => errors.push(`${width}px: ${message}`));
    page.on('console', (entry) => { if (/content security policy|was preloaded .* but not used/i.test(entry.text())) errors.push(`${width}px: ${entry.text()}`); });
    // Leaving a page cancels its idle-time prefetches; those aborts are not failures.
    page.on('requestfailed', (request) => { if (new URL(request.url()).origin === base.origin && !/ERR_ABORTED|cancel/i.test(request.failure()?.errorText ?? '')) errors.push(`${width}px: failed ${request.url()}`); });
    page.on('response', (response) => { if (response.status() >= 400 && new URL(response.url()).origin === base.origin) errors.push(`${width}px: ${response.status()} ${response.url()}`); });
    // A direct link to each tab, as a reader following a shared link would arrive.
    for (const { id } of TABS) {
      const url = new URL(base);
      url.hash = `tab=${id}`;
      await page.goto('about:blank');
      await page.goto(url.href);
      await page.locator(`#tab-${id}[aria-selected="true"]`).waitFor();
      await page.locator(LANDMARK[id]).first().waitFor({ state: 'visible' });
      assert.equal(await page.locator('.view-error').count(), 0, `${id} shows an error at ${width}px`);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      assert.ok(overflow <= 1, `${id} scrolls sideways by ${overflow}px at ${width}px`);
    }
    // Then the same tabs by clicking, in one session.
    for (const { id } of TABS) {
      await page.locator(`#tab-${id}`).click();
      await page.locator(LANDMARK[id]).first().waitFor({ state: 'visible' });
    }
    await context.close();
  }
  assert.deepEqual(errors, []);
  console.log(`Verified all ${TABS.length} tabs by direct link and by click at 1440px and 390px: each renders, with no script errors, failed requests or sideways scroll.`);
} finally {
  await browser.close();
}
