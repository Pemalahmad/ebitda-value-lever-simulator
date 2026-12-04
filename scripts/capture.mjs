// Capture README screenshots and the demo GIF from the built app.
//   npm run build && node scripts/capture.mjs [--portfolio] [--gif]
// Needs Playwright: `npm i -D playwright` (or set PLAYWRIGHT_PATH to an existing install).
import { spawnSync } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
import { createServer } from '../server/index.js';
import { capturePortfolioCase, exampleInvestment } from '../src/engine/index.js';
import { CASE_BACKEND_ORIGIN } from '../src/config/caseBackend.js';
import packageInfo from '../package.json' with { type: 'json' };

const pw = await import(process.env.PLAYWRIGHT_PATH || 'playwright');
const { chromium } = pw.default ?? pw;
const OUT = new URL('../docs/', import.meta.url).pathname;
mkdirSync(OUT, { recursive: true });

const server = createServer();
await new Promise((ok) => server.listen(0, ok));
const url = `http://127.0.0.1:${server.address().port}/`;
const browser = await chromium.launch({ args: ['--use-angle=metal', '--force-color-profile=srgb'] });

async function saveCase(page, name) {
  await page.getByRole('button', { name: 'Saved cases', exact: true }).click();
  await page.getByLabel('Case name').fill(name);
  await page.getByRole('button', { name: 'Save case', exact: true }).click();
}

async function sampleReview(page) {
  const sample = capturePortfolioCase({ id: 'docs-review', name: 'Capital recycling', modelVersion: packageInfo.version,
    savedAt: '2026-12-01T08:00:00.000Z', bySector: {}, plays: { reit: { on: true } }, investment: exampleInvestment() });
  const decision = {
    position: 'conditional', chairName: 'Committee chair', recordedAt: '2026-12-01T09:45:00.000Z',
    rationale: 'Capital recycling improves net cash. Check the refinancing terms before committing to the pilot.',
    conditions: 'Confirm binding financing terms and re-run the shipping disruption stress.', followUpDate: '2026-12-15',
  };
  // Build the documentation preview with synthetic data and no production writes.
  const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'apikey, content-type' };
  const deadlineAt = '2026-12-01T09:00:00.000Z';
  await page.route(`${CASE_BACKEND_ORIGIN}/rest/v1/rpc/portfolio_case_workspace`, (route) => route.fulfill({
    headers, json: { role: 'editor', cases: [sample], members: [], reviews: { [sample.id]: { phase: 'decided', decision } },
      unreadNotifications: 2, notifications: [
        { id: 'notice-1', caseId: sample.id, kind: 'deadline_passed', deadlineAt, eligible: 3, submitted: 2, createdAt: deadlineAt },
        { id: 'notice-2', caseId: sample.id, kind: 'all_voted', eligible: 2, submitted: 2, createdAt: '2026-12-01T08:30:00.000Z' },
      ] },
  }));
  await page.route(`${CASE_BACKEND_ORIGIN}/rest/v1/rpc/portfolio_case_review`, (route) => route.fulfill({
    headers, json: { phase: 'decided', decision, deadlineAt, submitted: 2, votes: [
      { name: 'Investment lead', position: 'conditional', comment: 'Advance the pilot once the funding terms are confirmed.' },
      { name: 'Risk lead', position: 'hold', comment: 'Review the cash requirement under a higher funding spread.' },
    ], comments: [
      { id: 'doc-comment', author: 'Chair', postedAt: '2026-12-01T09:30:00.000Z',
        comment: 'Finance will validate the funding condition before the follow-up date.' },
    ] },
  }));
  await page.goto(url + `?capture=case-review#tab=cases&workspace=00000000-0000-4000-8000-000000000001&access=${'1'.repeat(64)}`);
  await page.getByRole('button', { name: 'Review Capital recycling', exact: true }).click();
  await page.getByRole('heading', { name: 'Final decision · Approve with conditions' }).waitFor();
}

async function shot(name, { width = 1600, height = 1000, hash = '', tab, full = false, action, selector, colorScheme = 'light' } = {}) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 2, colorScheme });
  await page.goto(url + hash);
  await page.addStyleTag({ content: '.toasts{display:none!important}' });
  await page.waitForTimeout(500);
  if (tab) await page.getByRole('tab', { name: tab }).click();
  if (action) await action(page);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(400);
  if (selector) await page.locator(selector).screenshot({ path: `${OUT}${name}.png` });
  else await page.screenshot({ path: `${OUT}${name}.png`, fullPage: full });
  await page.close();
  console.log('wrote', name);
}

await shot('screenshot-investment', { hash: '#tab=investment', selector: '#pl-investment .invest-stack > article:nth-child(2)', height: 1000 });
if (process.argv.includes('--investment')) {
  await browser.close();
  await new Promise((ok) => server.close(ok));
  process.exit();
}

const scenario = '#s=urbanServices&tab=value&utilisation=76&subShare=22&sla=1.8&dso=78&leadDays=32';
await shot('screenshot-portfolio', { hash: '#tab=portfolio&s=hospitality&occupancy=78&labourPOR=155', selector: '#pl-impact', height: 1000, action: async (page) => {
  await page.getByRole('button', { name: 'Pin case for comparison' }).click();
  for (const play of ['Platform consolidation', 'Asset-light hospitality expansion', 'REIT carve-out & capital recycling']) {
    await page.getByRole('button', { name: `Toggle ${play} in live impact` }).click();
  }
  await page.mouse.move(1, 1);
} });
await shot('screenshot-allocation-risk', { hash: '#tab=risk', selector: '#pl-impact', colorScheme: 'dark' });
await shot('screenshot-stress-matrix', { hash: '#tab=stress', selector: '#pl-impact', colorScheme: 'dark' });
await shot('screenshot-saved-cases', { hash: '#tab=cases', selector: '#pl-impact', height: 1500, action: async (page) => {
  await saveCase(page, 'Baseline');
  await page.getByRole('button', { name: 'Live impact', exact: true }).click();
  await page.getByRole('button', { name: 'Toggle REIT carve-out & capital recycling in live impact' }).click();
  await saveCase(page, 'Capital recycling');
  await page.getByRole('button', { name: 'Live impact', exact: true }).click();
  await page.getByRole('button', { name: 'Toggle REIT carve-out & capital recycling in live impact' }).click();
  await page.getByRole('button', { name: 'Toggle Bolt-on acquisition in live impact' }).click();
  await page.getByText('Portfolio exposures and decision limits', { exact: true }).click();
  await page.getByLabel('Country concentration cap (%)', { exact: true }).fill('28');
  await saveCase(page, 'Selective M&A');
} });
await shot('screenshot-case-review', { hash: '#tab=cases', selector: '#pl-case-review', height: 1000, action: sampleReview });
await shot('screenshot-review-notifications', { hash: '#tab=cases', selector: '.committee-inbox', action: async (page) => {
  await sampleReview(page);
  await page.locator('.committee-inbox summary').click();
} });
await shot('screenshot-quant-market', { hash: '#tab=quant', selector: '.quant-lab', height: 1170, colorScheme: 'dark', action: async (page) => {
  await page.addStyleTag({ content: '.top{position:static!important}' });
  await page.getByRole('button', { name: 'Market Replay', exact: true }).click();
  await page.getByRole('img', { name: 'Net strategy equity · holdout', exact: true }).waitFor();
  await page.getByLabel('Second listing for spread').selectOption('ae-EMIRATESNBD');
  await page.getByRole('row', { name: /^Market-neutral spread/ }).waitFor();
} });
await shot('screenshot-quant-breadth', { hash: '#tab=quant', selector: '.quant-lab', height: 1200, action: async (page) => {
  await page.addStyleTag({ content: '.top{position:static!important}' });
  await page.getByRole('button', { name: 'Market breadth', exact: true }).click();
  await page.getByRole('heading', { name: 'Market breadth · All GCC' }).waitFor();
  await page.locator('.quant-breadth .dotline svg').waitFor();
  await page.waitForTimeout(300);
} });
await shot('screenshot-quant-charts', { hash: '#tab=quant', selector: '.quant-lab', height: 1900, colorScheme: 'dark', action: async (page) => {
  await page.addStyleTag({ content: '.top{position:static!important}' });
  await page.getByRole('group', { name: /^EMAAR daily candles/ }).waitFor();
  await page.getByRole('region', { name: 'Signal board' }).waitFor();
  await page.waitForTimeout(300);
} });
await shot('screenshot-quant-lab', { hash: '#tab=quant', selector: '.quant-lab', height: 1040, action: async (page) => {
  await page.addStyleTag({ content: '.top{position:static!important}' });
  await page.getByRole('button', { name: 'Explorers', exact: true }).click();
  await page.getByRole('button', { name: 'Monte Carlo', exact: true }).click();
} });
await shot('screenshot-quant-research', { hash: '#tab=quant', selector: '.quant-lab', height: 1250, colorScheme: 'dark', action: async (page) => {
  await page.addStyleTag({ content: '.top{position:static!important}' });
  await page.getByRole('button', { name: 'Strategy research', exact: true }).click();
  await page.getByRole('button', { name: 'Backtest Methodology', exact: true }).click();
} });
await shot('screenshot-mobile', { width: 390, height: 844, hash: '#tab=value&s=hospitality&occupancy=79&labourPOR=152' });
if (!process.argv.includes('--portfolio')) {
  await shot('screenshot-overview', { height: 1650, action: async (page) => { await page.getByText(/EMAAR chart/).first().waitFor(); } });
  await shot('screenshot-market', { hash: '#tab=market', height: 1400 });
  await shot('screenshot-pulse', { height: 1400, tab: 'Live Market' });
  await shot('screenshot-entry', { height: 1300, tab: 'Market Entry' });
  await shot('screenshot-value', { hash: scenario, height: 1300 });
  for (const [name, id] of [['screenshot-scorecard', '#vp-scorecard'], ['screenshot-business-case', '#vp-case'], ['screenshot-memo', '#vp-memo']]) {
    await shot(name, { hash: scenario, selector: id, height: 1300 });
  }
  await shot('screenshot-variance', { hash: scenario, selector: '#vp-drivers', height: 1300 });
  await shot('screenshot-sensitivity', { hash: scenario, selector: '#vp-sens', height: 1300 });
  await shot('screenshot-tracker', { hash: scenario.replace('tab=value', 'tab=tracker'), selector: '#vp-tracker', height: 1300, action: (page) => page.addStyleTag({ content: '.top,.contents{position:static!important}' }) });
  await shot('screenshot-consolidation', { hash: '#tab=portfolio', selector: '#pl-ic', height: 1400, action: async (page) => { await page.getByRole('button', { name: 'Load typical flows' }).click(); await page.waitForTimeout(300); } });
  await shot('screenshot-newco', { hash: '#tab=portfolio', selector: '#pl-newco', height: 1500 });
  await shot('screenshot-checks', { height: 1000, action: async (page) => { await page.locator('.checks-btn').click(); await page.getByRole('tab', { name: /Missing data/ }).click(); await page.waitForTimeout(300); } });
  await shot('screenshot-dark', { hash: '#tab=market', height: 1400, action: async (page) => {
    await page.getByRole('button', { name: 'Switch to dark mode' }).click();
  } });
  await shot('screenshot-scenarios', { hash: '#tab=market', selector: '.scenario-workspace', action: async (page) => {
    const lightMode = page.getByRole('button', { name: 'Switch to light mode' });
    if (await lightMode.isVisible()) await lightMode.click();
    await page.getByRole('option', { name: /Growth/ }).click();
    await page.waitForTimeout(300);
  } });
  await shot('screenshot-import-lab', { hash: '#tab=market', selector: '.import-lab', action: async (page) => {
    const lightMode = page.getByRole('button', { name: 'Switch to light mode' });
    if (await lightMode.isVisible()) await lightMode.click();
    await page.locator('#dld-import-file').setInputFiles('tests/fixtures/dld-synthetic.csv');
    await page.getByText('Validation passed').waitFor({ state: 'visible' });
  } });
}

if (process.argv.includes('--gif')) {
  const frames = '/tmp/evls-frames';
  rmSync(frames, { recursive: true, force: true });
  mkdirSync(frames, { recursive: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, colorScheme: 'light' });
  await page.goto(url);
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  let n = 0;
  const frame = async (hold = 1) => { for (let i = 0; i < hold; i++) await page.screenshot({ path: `${frames}/f${String(n++).padStart(4, '0')}.png` }); };
  const slide = async (id, to, steps = 6) => {
    const el = page.locator(`#lv-${id}`);
    const from = Number(await el.inputValue());
    for (let i = 1; i <= steps; i++) {
      const v = from + ((to - from) * i) / steps;
      await el.evaluate((node, val) => {
        const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
        set.call(node, String(val));
        node.dispatchEvent(new Event('input', { bubbles: true }));
      }, v);
      await page.waitForTimeout(60);
      await frame();
    }
  };
  await page.getByRole('heading', { name: /Strategy overview/ }).waitFor();
  await frame(10); // Strategy overview landing
  await page.getByRole('tab', { name: 'Live Market' }).click();
  await page.waitForTimeout(400);
  await frame(4);
  for (const m of ['VIX', 'Gold']) { await page.locator('.kpi', { hasText: m }).first().click(); await page.waitForTimeout(200); await frame(4); }
  await page.getByRole('tab', { name: 'Value Plan' }).click();
  await page.getByLabel('Business').selectOption('urbanServices');
  await page.waitForTimeout(300);
  await frame(4);
  await slide('utilisation', 76, 8);
  await slide('subShare', 22, 6);
  await slide('dso', 76, 6);
  await frame(6);
  await page.getByRole('button', { name: /10% in the helpful direction/ }).first().click();
  await page.waitForTimeout(250);
  await frame(4);
  for (const id of ['vp-drivers', 'vp-scorecard', 'vp-case', 'vp-memo', 'vp-tracker']) {
    await page.evaluate((x) => { const el = document.getElementById(x); window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 120); }, id);
    await page.waitForTimeout(250);
    await frame(6);
  }
  await page.getByRole('tab', { name: 'Portfolio Lab' }).click();
  const impact = page.locator('#pl-impact');
  await impact.evaluate((section) => section.scrollIntoView({ block: 'start' }));
  await impact.getByRole('group', { name: 'Portfolio Lab views' }).waitFor();
  await frame(4);
  await impact.getByRole('button', { name: 'Pin case for comparison' }).click();
  for (const play of ['REIT carve-out & capital recycling', 'Platform consolidation']) {
    await impact.getByRole('button', { name: `Toggle ${play} in live impact` }).click();
    await page.waitForTimeout(250);
    await frame(5);
  }
  for (const view of ['Allocation risk', 'Stress matrix']) {
    await impact.getByRole('button', { name: view, exact: true }).click();
    await page.waitForTimeout(250);
    await frame(6);
  }
  await saveCase(page, 'Expansion');
  await impact.getByRole('button', { name: 'Live impact', exact: true }).click();
  await impact.getByRole('button', { name: 'Toggle REIT carve-out & capital recycling in live impact' }).click();
  await saveCase(page, 'Platform only');
  await impact.locator('.case-comparison-head').evaluate((element) => element.scrollIntoView({ block: 'center' }));
  await page.waitForTimeout(300);
  await frame(9);
  await page.locator('#investment-recommendation').evaluate((element) => element.scrollIntoView({ block: 'center' }));
  await page.waitForTimeout(300);
  await frame(8);
  await sampleReview(page);
  await page.waitForTimeout(300);
  await frame(9);
  await page.locator('.committee-inbox summary').click();
  await frame(7);
  await page.goto(url + '?capture=quant#tab=quant');
  await page.getByRole('group', { name: /^EMAAR daily candles/ }).waitFor();
  await page.getByRole('region', { name: 'Signal board' }).waitFor();
  await frame(10);
  await page.getByRole('button', { name: 'Market Replay', exact: true }).click();
  await page.getByRole('img', { name: 'Net strategy equity · holdout', exact: true }).waitFor();
  await page.getByLabel('Second listing for spread').selectOption('ae-EMIRATESNBD');
  await page.getByRole('row', { name: /^Market-neutral spread/ }).waitFor();
  await frame(10);
  await page.getByRole('button', { name: 'Explorers', exact: true }).click();
  await page.getByRole('img', { name: 'Monte Carlo percentile fan', exact: true }).waitFor();
  await frame(8);
  await page.getByRole('button', { name: 'Efficient Frontier', exact: true }).click();
  await frame(8);
  await page.getByRole('button', { name: 'Strategy research', exact: true }).click();
  await page.getByRole('button', { name: 'Backtest Methodology', exact: true }).click();
  await frame(8);
  await page.getByRole('tab', { name: 'Market Entry' }).click();
  await page.waitForTimeout(300);
  await frame(8);
  await page.close();
  const r = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', '6', '-i', `${frames}/f%04d.png`,
    '-vf', 'scale=1100:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=160:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle',
    `${OUT}demo.gif`], { stdio: 'inherit' });
  if (r.status !== 0) throw new Error('ffmpeg failed');
  console.log('wrote demo.gif from', n, 'frames');
}

await browser.close();
server.close();
