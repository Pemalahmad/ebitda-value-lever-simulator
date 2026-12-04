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
  // Quant Lab opens on Charts & signals; the replay checks start from Market Replay.
  await quant.getByRole('region', { name: 'Signal board' }).waitFor();
  // Market breadth: five figures, a chart per figure, every market, and the regime rules.
  await button('Market breadth').click();
  const breadth = quant.locator('.quant-breadth');
  await breadth.getByRole('heading', { name: 'Market breadth · All GCC' }).waitFor();
  assert.equal(await breadth.locator('.kpi').count(), 5);
  assert.match(await breadth.locator('.kpi').first().innerText(), /Above 50-day average\s+\d+%/);
  for (const view of [2, 3, 4]) { await breadth.locator('.kpi').nth(view - 1).click(); await breadth.locator('.dotline svg').waitFor(); }
  await breadth.locator('.kpi').nth(4).click();
  assert.equal(await breadth.locator('.dot-row').count(), 7, 'the region and six markets');
  await breadth.locator('.dot-row', { hasText: 'Qatar' }).click();
  await breadth.getByRole('heading', { name: 'Market breadth · Qatar' }).waitFor();
  assert.equal(await breadth.locator('.breadth-rules tr').count(), 5);
  assert.equal(await breadth.locator('.breadth-rules tr.on').count(), 1, 'one regime applies');
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1), 'Market breadth fits the viewport');
  await button('Market Replay').click();
  const replay = quant.getByRole('region', { name: 'GCC market replay' });
  const strategyTable = replay.getByRole('region', { name: 'Strategy comparison' });
  const equity = chart('Net strategy equity · holdout');
  await equity.waitFor();
  // The UAE (Emaar on the Dubai Financial Market) opens by default with live-refreshed history.
  await replay.getByRole('heading', { name: 'EMAAR', exact: true }).waitFor();
  const sourceResponse = await page.request.get(new URL('market-history/ae-EMAAR.json', base).href);
  assert.equal(sourceResponse.status(), 200);
  const sourceRows = await sourceResponse.json();
  const [lastDay, , , , lastClose] = sourceRows.at(-1);
  const fmt = new Intl.NumberFormat('en', { maximumFractionDigits: 4 }).format;
  const dayText = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(Date.parse(lastDay));
  assert.match(await replay.locator('.replay-close').innerText(), new RegExp(`${fmt(lastClose).replace('.', '\\.')}\\s+AED`));
  assert.match(await replay.locator('.replay-tape').innerText(), new RegExp(new Intl.NumberFormat('en').format(sourceRows.length)));
  const holdoutStart = 22 + Math.floor((sourceRows.length - 22) * .65) - 1;
  const expected = new Intl.NumberFormat('en', { maximumFractionDigits: 2 }).format(
    (lastClose / sourceRows[holdoutStart][4] - 1) * 100);
  assert.equal(await strategyTable.getByRole('row', { name: /^Buy and hold/ }).getByRole('cell').first().innerText(), `${expected}%`);
  assert.equal(await strategyTable.locator('tbody tr').count(), 3);
  const cursor = replay.getByRole('slider', { name: /^Inspect session/ });
  await cursor.press('Home');
  assert.notEqual(await cursor.getAttribute('aria-valuetext'), dayText);
  const marketTrace = replay.getByRole('button', { name: /^Buy and hold/ });
  assert.match(await marketTrace.innerText(), /100/);
  await marketTrace.click();
  assert.equal(await strategyTable.locator('tbody tr').count(), 2);
  await marketTrace.click();
  await cursor.press('End');
  assert.equal(await cursor.getAttribute('aria-valuetext'), dayText);

  await replay.getByLabel('Second listing for spread').selectOption('ae-EMIRATESNBD');
  await strategyTable.getByRole('row', { name: /^Market-neutral spread/ }).waitFor();
  assert.match(await replay.locator('.replay-tape').innerText(), /Aligned sessions/);
  await replay.getByRole('button', { name: 'Full window' }).click();
  await chart('Net strategy equity · full window').waitFor();
  const trend = strategyTable.getByRole('row', { name: /^Long \/ flat momentum/ }).getByRole('cell').first();
  const trendBefore = await trend.innerText();
  await replay.getByRole('slider', { name: 'Fees per turnover' }).press('End');
  assert.notEqual(await trend.innerText(), trendBefore);
  await replay.getByRole('button', { name: 'Drawdown' }).click();
  await chart('Strategy drawdown · full window').waitFor();
  await replay.getByRole('button', { name: 'Closing price' }).click();
  await chart('Historical closing prices').waitFor();
  for (const [country, currency] of [['SA', 'SAR'], ['QA', 'QAR'], ['KW', 'KWD'], ['BH', 'BHD'], ['AE', 'AED']]) {
    await replay.getByLabel('Market', { exact: true }).selectOption(country);
    await replay.locator('.replay-close').getByText(currency).waitFor();
  }
  await replay.getByRole('button', { name: 'Net equity' }).click();
  await replay.getByLabel('From', { exact: true }).fill(new Date(Date.parse(lastDay) - 30 * 86_400_000).toISOString().slice(0, 10));
  await replay.getByRole('status').getByText(/at least 60 matching sessions/).waitFor();
  await replay.getByRole('button', { name: 'Reset dates' }).click();
  await chart('Net strategy equity · full window').waitFor();

  await page.setViewportSize({ width: 320, height: 850 });
  assert.ok(await page.evaluate(() => {
    const lab = document.querySelector('.quant-lab');
    return document.documentElement.scrollWidth <= innerWidth && lab.scrollWidth <= lab.clientWidth + 1;
  }), 'Market Replay fits a 320px viewport');
  await page.setViewportSize({ width: 1440, height: 920 });
  await replay.getByRole('button', { name: 'Import a CSV' }).click();
  assert.equal(await replay.getByLabel('GCC exchange').locator('option').count(), 7);
  await replay.getByLabel('GCC exchange').selectOption('XSAU');
  const tradingRows = sourceRows.slice(-180).reverse().map(([day, , , , close, volume]) => [day, close, volume].join(','));
  const venueCsv = (rows) => ({
    name: '1120-history.csv', mimeType: 'text/csv', buffer: Buffer.from('Date,Close,Volume\n' + rows.join('\n')),
  });
  await replay.getByLabel('Primary daily price CSV').setInputFiles(venueCsv(tradingRows));
  await chart('Net strategy equity · full window').waitFor();
  assert.match(await replay.locator('.replay-close').innerText(), new RegExp(`${fmt(lastClose).replace('.', '\\.')}\\s+SAR`));
  await replay.getByLabel('Primary daily price CSV').setInputFiles(venueCsv([tradingRows[0], ...tradingRows]));
  await replay.getByRole('alert').getByText(/duplicate dates/).waitFor();
  assert.equal(await strategyTable.count(), 0);

  await button('Charts & signals').click();
  // Charts & signals shows Emaar daily bars with every overlay family, the signal board and the setup backtests.
  const charts = quant.locator('.quant-charts');
  const candles = charts.getByRole('group', { name: /^EMAAR daily candles on Dubai Financial Market/ });
  // Screen readers reach the level and liquidity summary inside the chart.
  assert.ok(await candles.getByRole('listitem').count() > 0, 'chart summary is exposed');
  await candles.waitFor();
  const setups = charts.getByRole('region', { name: 'Setup backtests' });
  assert.equal(await setups.locator('tbody tr').count(), 3);
  // Signal board: ten indicators in five families, a composite call, and the indicator-count study.
  const board = charts.getByRole('region', { name: 'Signal board' });
  assert.equal(await board.getByRole('checkbox').count(), 10);
  assert.equal(await board.locator('.signal-family').count(), 5);
  assert.match(await board.getByRole('group', { name: 'Composite signal' }).innerText(), /(Strong buy|Buy|Neutral|Sell|Strong sell)/);
  assert.equal(await board.locator('.signal-study:not(.signal-pooled) tbody tr').count(), 10);
  assert.match(await board.locator('.signal-study:not(.signal-pooled) .signal-verdict').innerText(), /holdout hit rate peaks at \d+ indicator/);
  // The same scoring pooled over every listing with full bars.
  const pooled = board.locator('.signal-pooled');
  await pooled.getByRole('heading', { name: /^Across \d+ listings$/ }).waitFor();
  assert.equal(await pooled.locator('tbody tr').count(), 10);
  assert.match(await pooled.getByRole('group', { name: 'Pooled evidence' }).innerText(), /Always-buy baseline\s+\d+(\.\d+)?%/);
  assert.match(await pooled.locator('.signal-verdict').innerText(), /against always buying/);
  const summary = await board.getByRole('group', { name: 'Composite signal' }).innerText();
  await board.getByRole('checkbox', { name: 'Use RSI 14 in the composite' }).uncheck();
  await board.getByText('9 of 10 indicators in the composite').waitFor();
  await board.getByRole('button', { name: /^Use the best holdout set/ }).click();
  await board.getByRole('button', { name: 'Use all 10' }).click();
  await board.getByText('10 of 10 indicators in the composite').waitFor();
  assert.equal(await board.getByRole('group', { name: 'Composite signal' }).innerText(), summary, 'restoring all ten restores the composite');
  await board.getByRole('button', { name: '20 bars', exact: true }).click();
  await board.getByText(/bars · each call scored 20 bars later · holdout from/).waitFor();
  await pooled.getByText(/each call scored 20 bars later on the last/).waitFor();
  await board.getByRole('button', { name: '10 bars', exact: true }).click();
  for (const name of ['Bollinger bands 20, 2', 'Supertrend 10, 3', 'Composite buy / sell flips']) await charts.getByRole('checkbox', { name, exact: true }).check();
  assert.ok(await charts.locator('.quant-levels li').count() > 0, 'level reader lists levels');
  const pane = charts.getByLabel('Lower indicator pane');
  await pane.selectOption('none');
  assert.equal(await charts.getByRole('separator').count(), 0);
  for (const [id, title] of [['macd', 'MACD 12/26/9'], ['stoch', 'Stochastic 14, 3'], ['adx', 'ADX 14 · +DI · −DI'], ['obv', 'On-balance volume · 20 EMA'], ['rsi', 'RSI 14']]) {
    await pane.selectOption(id);
    await charts.getByRole('separator', { name: `Resize ${title} pane` }).waitFor();
  }
  const splitter = charts.getByRole('separator', { name: 'Resize RSI 14 pane' });
  // The indicator pane resizes from the keyboard too.
  const share = Number(await splitter.getAttribute('aria-valuenow'));
  await splitter.focus();
  await splitter.press('ArrowUp');
  assert.ok(Number(await splitter.getAttribute('aria-valuenow')) > share, 'ArrowUp grows the indicator pane');
  const span = async () => Number(await candles.getAttribute('data-span'));
  const spanBefore = await span();
  await candles.focus();
  await candles.press('+');
  assert.ok(await span() < spanBefore, '+ zooms in');
  await candles.press('Home');
  const pinned = await setups.locator('td').allInnerTexts();
  await charts.getByRole('slider', { name: 'Fees per turnover' }).press('End');
  assert.notDeepEqual(await setups.locator('td').allInnerTexts(), pinned);
  await charts.getByRole('button', { name: '1W', exact: true }).click();
  await charts.getByRole('group', { name: /^EMAAR weekly candles/ }).waitFor();
  await charts.getByRole('button', { name: '1D', exact: true }).click();
  // A plain wheel over an unfocused chart scrolls the page instead of zooming.
  const idle = await page.evaluate(() => {
    const el = document.querySelector('.chart-canvas');
    el.blur();
    const box = el.getBoundingClientRect();
    const before = el.dataset.span;
    const event = new WheelEvent('wheel', { deltaY: 100, clientX: box.left + 50, clientY: box.top + 50, bubbles: true, cancelable: true });
    el.dispatchEvent(event);
    return { same: el.dataset.span === before, scrolled: !event.defaultPrevented };
  });
  assert.deepEqual(idle, { same: true, scrolled: true }, `unfocused wheel: ${JSON.stringify(idle)}`);
  // Main-thread cost of 20 wheel zooms and a full-width drag pan on 4,000+ daily bars.
  const busy = await page.evaluate(async () => {
    const el = document.querySelector('.chart-canvas');
    el.focus();
    const box = el.getBoundingClientRect();
    const frame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const t0 = performance.now();
    for (let k = 0; k < 20; k += 1) el.dispatchEvent(new WheelEvent('wheel', { deltaY: 100, clientX: box.left + box.width / 2, clientY: box.top + 100, bubbles: true, cancelable: true }));
    await frame();
    const opts = (x) => ({ pointerId: 1, clientX: x, clientY: box.top + 100, bubbles: true });
    el.dispatchEvent(new PointerEvent('pointerdown', opts(box.right - 80)));
    for (let x = box.right - 80; x > box.left; x -= 40) el.dispatchEvent(new PointerEvent('pointermove', opts(x)));
    el.dispatchEvent(new PointerEvent('pointerup', opts(box.left)));
    await frame();
    return { ms: performance.now() - t0, span: Number(el.dataset.span), bars: el.dataset.bars };
  });
  assert.ok(busy.ms < 1000, `zoom + pan took ${Math.round(busy.ms)} ms`);
  // Each of the 20 quick wheel steps counts (120 bars × 1.12^20 ≈ 1,160 bars), not just the first.
  assert.ok(busy.span > 1000, `20 wheel zooms reached ${busy.span} bars`);
  // Rapid market switching unmounts the chart mid-draw; it must never touch a detached element.
  for (let k = 0; k < 15; k += 1) await charts.getByLabel('Market', { exact: true }).selectOption(['SA', 'QA', 'KW', 'BH', 'AE'][k % 5]);
  await page.waitForTimeout(400);
  assert.deepEqual(errors, [], `page errors after rapid switching: ${JSON.stringify(errors)}`);
  for (const [country, currency] of [['SA', 'SAR'], ['QA', 'QAR'], ['KW', 'KWD'], ['BH', 'BHD'], ['AE', 'AED']]) {
    await charts.getByLabel('Market', { exact: true }).selectOption(country);
    await charts.getByRole('group', { name: new RegExp(` ${currency} on `) }).waitFor();
  }
  // Listing picker: search across every market from Charts.
  const picker = charts.getByRole('combobox', { name: 'Listing' });
  await picker.click();
  await picker.fill('rajhi');
  await charts.getByRole('option', { name: /1120/ }).waitFor();
  await picker.press('Enter');
  await charts.getByRole('group', { name: /^1120 daily candles on Saudi Exchange/ }).waitFor();
  assert.equal(await charts.getByLabel('Market', { exact: true }).inputValue(), 'SA');
  // Command palette: ⌘K / Ctrl+K from anywhere jumps straight to a listing chart.
  await page.keyboard.press('Control+K');
  const palette = page.getByRole('dialog', { name: 'Search the workspace' });
  await palette.getByRole('combobox').fill('kuwait national bank');
  await palette.getByRole('option').first().getByText('NBK · National Bank of Kuwait').waitFor();
  await page.keyboard.press('Enter');
  await charts.getByRole('group', { name: /^NBK daily candles on Boursa Kuwait/ }).waitFor();
  assert.equal(await palette.count(), 0);
  await charts.getByLabel('Market', { exact: true }).selectOption('AE');
  await candles.waitFor();

  await page.setViewportSize({ width: 320, height: 850 });
  await candles.waitFor();
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Charts fits a 320px viewport');
  await page.setViewportSize({ width: 1440, height: 920 });

  await button('Explorers').click();
  await button('Monte Carlo').click();
  await chart('Monte Carlo percentile fan').waitFor();
  const volatility = quant.getByRole('slider', { name: 'Annual volatility', exact: true });
  await volatility.press('Home');
  await quant.getByRole('slider', { name: 'Annual drift', exact: true }).press('Home');
  assert.equal(await metric('Paths below starting value').innerText(), '100%');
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
  await quant.locator('.study-caption').getByText(/^Bimodal, standardized/).waitFor();

  await button('Regression Playground').click();
  await chart('Regression fit with training and holdout points').waitFor();
  const before = await metric('Holdout RMSE').innerText();
  await quant.getByRole('checkbox', { name: 'Add a training outlier' }).check();
  assert.notEqual(await metric('Holdout RMSE').innerText(), before);
  await quant.getByLabel('Chart view', { exact: true }).selectOption('residual');
  await chart('Regression residuals by observation').waitFor();
  await button('Overfitting Visualizer').click();
  await chart('Training versus holdout Sharpe by strategy trial').waitFor();

  // The palette opens a research topic from anywhere.
  await page.keyboard.press('Control+K');
  await page.getByRole('dialog', { name: 'Search the workspace' }).getByRole('combobox').fill('execution algo');
  await page.keyboard.press('Enter');
  await quant.getByRole('heading', { name: 'Execution Algorithms', exact: true }).waitFor();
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
  // Drag and drop: a non-CSV file is refused before parsing, a CSV loads like a picked file.
  const drop = (name, type, text) => quant.locator('.file-drop').filter({ has: page.getByLabel('Import price CSV') }).evaluate((zone, [n, t, body]) => {
    const transfer = new DataTransfer();
    transfer.items.add(new File([body], n, { type: t }));
    for (const kind of ['dragenter', 'dragover', 'drop']) zone.dispatchEvent(new DragEvent(kind, { dataTransfer: transfer, bubbles: true, cancelable: true }));
  }, [name, type, text]);
  await drop('notes.pdf', 'application/pdf', '%PDF');
  await quant.getByRole('alert').getByText(/Drop a \.csv file/).waitFor();
  await drop('prices.csv', 'text/csv', 'Date,Close,CloseB\n' + data.join('\n'));
  await quant.getByRole('status').getByText(/Dataset ready/).waitFor();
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
  // GCC fund moves: every fund is listed, moves render, and a fund filter narrows the list.
  await page.setViewportSize({ width: 1440, height: 920 });
  await button('GCC fund moves').click();
  const funds = quant.locator('.fund-moves');
  await funds.waitFor();
  assert.equal(await funds.locator('.fund-tile').count(), 8, 'all eight GCC funds listed');
  const moves = await funds.locator('.fund-list > li').count();
  assert.ok(moves > 0, 'fund moves listed');
  const busiest = funds.locator('.fund-tile:not([disabled])').first();
  await busiest.click();
  const narrowed = await funds.locator('.fund-list > li').count();
  assert.ok(narrowed > 0 && narrowed <= moves, 'a fund filter narrows the list');
  await busiest.click();
  assert.deepEqual(errors, [], `page errors: ${JSON.stringify(errors)}`);
  console.log('Verified GCC fund moves (8 funds, filter), historical closes and holdout return, pair alignment, costs, chart views, GCC CSV inputs, Charts & signals (ten indicators, five panes, signal board, indicator-count study and pooled evidence), market breadth for six markets, overlays, zoom, timeframes, five markets and setup backtests, the listing picker, the ⌘K palette, CSV drag and drop, all six explorers and 17 research topics, and 320–1440px navigation.');
} finally {
  await browser.close();
}
