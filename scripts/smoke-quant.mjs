// Run against a built site with Playwright installed, or set PLAYWRIGHT_PATH.
import assert from 'node:assert/strict';
const pw = await import(process.env.PLAYWRIGHT_PATH || 'playwright');
const { chromium } = pw.default ?? pw;
const browser = await chromium.launch();
const base = new URL(process.argv[2]);
base.hash = 'tab=quant';
const page = await browser.newPage({ viewport: { width: 1440, height: 920 }, reducedMotion: 'reduce' });
const errors = [];
page.setDefaultTimeout(15_000);
page.on('pageerror', ({ message }) => errors.push(message));
page.on('console', (entry) => {
  if (/violates the following content security policy/i.test(entry.text())) errors.push(entry.text());
});
const quant = page.locator('.quant-lab');
const button = (name) => quant.getByRole('button', { name, exact: true });
const metric = (label) => quant.locator('.quant-readout:visible > div').filter({ has: page.getByText(label, { exact: true }) }).locator('dd');
const chart = (name) => quant.getByRole('img', { name, exact: true });

try {
  await page.goto(base.href);
  await chart('Monte Carlo percentile fan').waitFor();
  const volatility = quant.getByRole('slider', { name: 'Annual volatility', exact: true });
  await volatility.press('Home');
  await quant.getByRole('slider', { name: 'Annual drift', exact: true }).press('Home');
  assert.equal(await metric('Paths below starting value').innerText(), '100%');
  await quant.getByLabel('Chart view', { exact: true }).selectOption('terminal');
  await chart('Monte Carlo terminal distribution').waitFor();

  await button('Efficient Frontier').click();
  await chart('Feasible portfolios and efficient frontier').waitFor();
  const initial = await metric('Selected return / volatility').innerText();
  await quant.getByRole('slider', { name: 'Frontier position', exact: true }).press('End');
  assert.notEqual(await metric('Selected return / volatility').innerText(), initial);
  await quant.getByRole('slider', { name: 'Maximum asset weight', exact: true }).press('Home');
  const weights = await Promise.all(['Equities', 'Bonds', 'Real assets'].map(async (name) => parseFloat(await metric(name).innerText())));
  assert.ok(weights.every((weight) => weight <= 35));
  assert.equal(weights.reduce((sum, value) => sum + value, 0), 100);

  await button('Central Limit Theorem').click();
  await chart('Histogram of standardized sample means').waitFor();
  await quant.getByRole('slider', { name: 'Observations per mean' }).press('End');
  assert.equal(await quant.getByRole('slider', { name: 'Observations per mean' }).inputValue(), '100');
  await button('Distribution Explorer').click();
  await chart('Distribution histogram').waitFor();
  await quant.getByLabel('Source distribution').selectOption('bimodal');
  await quant.getByRole('list', { name: 'Chart legend' }).getByText('Bimodal', { exact: true }).waitFor();

  await button('Regression Playground').click();
  await chart('Regression fit with training and holdout points').waitFor();
  const before = await metric('Holdout RMSE').innerText();
  await quant.getByRole('checkbox', { name: 'Add a training outlier' }).check();
  assert.notEqual(await metric('Holdout RMSE').innerText(), before);
  await quant.getByLabel('Chart view', { exact: true }).selectOption('residual');
  await chart('Regression residuals by observation').waitFor();
  await button('Overfitting Visualizer').click();
  await chart('Training versus holdout Sharpe by strategy trial').waitFor();

  await button('Strategy research').click();
  const topics = [
    'Equity Strategies', 'Intraday Strategies', 'Options Strategies', 'Strategy Families', 'Crypto Strategies', 'Signal Research',
    'Statistical Arbitrage', 'Backtest Methodology', 'Overfitting & Validation', 'Data Quality', 'Performance Evaluation',
    'Strategy Validation', 'Transaction Costs', 'Execution Algorithms', 'Position Management', 'Risk Measures', 'Performance Ratios',
  ];
  assert.equal(await quant.getByRole('navigation', { name: 'Quant research topics' }).getByRole('button').count(), topics.length);
  for (const name of topics) {
    await button(name).click();
    await quant.getByRole('heading', { name, exact: true }).waitFor();
  }

  await button('Transaction Costs').click();
  const baseline = await metric('Net return').innerText();
  await quant.getByRole('slider', { name: 'Slippage (bps)', exact: true }).press('End');
  assert.notEqual(await metric('Net return').innerText(), baseline);
  await button('Strategy Validation').click();
  assert.equal(await quant.getByRole('region', { name: 'Training and holdout metrics' }).locator('tbody tr').count(), 3);

  await button('Data Quality').click();
  const data = Array.from({ length: 90 }, (_, index) =>
    `${new Date(Date.UTC(2025, 0, index + 1)).toISOString().slice(0, 10)},${(100 + index + 3 * Math.sin(index)).toFixed(4)},${(150 + index).toFixed(4)}`);
  const file = (rows) => ({ name: 'prices.csv', mimeType: 'text/csv', buffer: Buffer.from('Date,Close,CloseB\n' + rows.join('\n')) });
  const upload = quant.getByLabel('Import price CSV');
  await upload.setInputFiles(file(data));
  await quant.getByRole('status').getByText(/Dataset ready/).waitFor();
  assert.equal(await metric('Observations').innerText(), '90');
  await button('Statistical Arbitrage').click();
  await chart('Statistical Arbitrage chart').waitFor();
  assert.equal(await quant.getByLabel('Research dataset').inputValue(), 'csv');
  await button('Data Quality').click();
  data[2] = data[1];
  await upload.setInputFiles(file(data));
  await quant.getByRole('alert').waitFor();
  assert.equal(await metric('Duplicate timestamps').innerText(), '1');

  for (const width of [320, 390, 768]) {
    await page.setViewportSize({ width, height: 850 });
    await quant.getByLabel('Research topic', { exact: true }).selectOption('options');
    await chart('Bull call spread payoff at expiration').waitFor();
    await button('Explorers').click();
    if (width <= 600) await quant.getByLabel('Explorer', { exact: true }).selectOption('frontier');
    else await button('Efficient Frontier').click();
    await chart('Feasible portfolios and efficient frontier').waitFor();
    assert.ok(await page.evaluate(() => {
      const card = document.querySelector('.impact-board');
      return document.documentElement.scrollWidth <= innerWidth && card.scrollWidth <= card.clientWidth + 1;
    }), `Quant Lab fits ${width}px`);
    await button('Strategy research').click();
  }
  assert.deepEqual(errors, []);
  console.log('Verified all six Quant Lab explorers and 17 research topics, seeded outputs, constraints, costs, local CSV checks and 320–1440px navigation.');
} finally {
  await browser.close();
}
