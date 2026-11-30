// Run against a built site with Playwright installed, or set PLAYWRIGHT_PATH.
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { CASE_BACKEND_KEY, CASE_BACKEND_ORIGIN } from '../src/config/caseBackend.js';

const url = new URL(process.argv[2]);
url.hash = 'tab=cases';
const pw = await import(process.env.PLAYWRIGHT_PATH || 'playwright');
const { chromium } = pw.default ?? pw;
const browser = await chromium.launch();
const owner = await browser.newContext({ viewport: { width: 1410, height: 900 } });
const viewer = await browser.newContext({ viewport: { width: 390, height: 850 } });
const ownerPage = await owner.newPage();
const viewerPage = await viewer.newPage();
const errors = [];
for (const page of [ownerPage, viewerPage]) {
  page.setDefaultTimeout(15_000);
  page.on('pageerror', ({ message }) => errors.push(message));
  page.on('console', (entry) => {
    if (/violates the following content security policy/i.test(entry.text())) errors.push(entry.text());
  });
}

const button = (page, name) => page.getByRole('button', { name, exact: true });
const library = (page) => page.getByRole('list', { name: 'Saved portfolio cases' });
const comparison = (page) => page.getByRole('region', { name: 'Value, cash and allocation comparison' });
const rpc = async (session, action, value = null) => fetch(CASE_BACKEND_ORIGIN + '/rest/v1/rpc/portfolio_case_workspace', {
  method: 'POST',
  headers: { apikey: CASE_BACKEND_KEY, 'Content-Type': 'application/json' },
  body: JSON.stringify({ p_action: action, p_workspace: session.get('workspace'), p_token: session.get('access'), p_value: value }),
});

try {
  await ownerPage.goto(url.href);
  await ownerPage.getByLabel('Case name').fill('Shared smoke baseline');
  await button(ownerPage, 'Save case').click();
  await library(ownerPage).getByText('Shared smoke baseline', { exact: true }).waitFor();
  await button(ownerPage, 'Create committee workspace').click();
  await button(ownerPage, 'Publish Shared smoke baseline').click();
  await library(ownerPage).getByText('Published', { exact: true }).waitFor();
  await button(ownerPage, 'Show private editor link').click();
  const editorLink = await ownerPage.getByLabel('Editor link', { exact: true }).inputValue();
  const editorAccess = new URLSearchParams(new URL(editorLink).hash.slice(1));
  if (process.env.SHARED_TEST_WORKSPACE_FILE) {
    await writeFile(process.env.SHARED_TEST_WORKSPACE_FILE, editorAccess.get('workspace') + '\n', { mode: 0o600, flag: 'a' });
  }

  await button(ownerPage, 'Create view-only link').click();
  const viewLink = await ownerPage.getByLabel('Committee link', { exact: true }).inputValue();
  const viewAccess = new URLSearchParams(new URL(viewLink).hash.slice(1));
  assert.notEqual(viewAccess.get('access'), editorAccess.get('access'));
  await viewerPage.goto(viewLink);
  await comparison(viewerPage).getByRole('columnheader', { name: /Shared smoke baseline/ }).waitFor();
  assert.ok(!new URL(viewerPage.url()).hash.includes('access='));
  assert.equal(await button(viewerPage, 'Save shared case').count(), 0);
  assert.equal(await button(viewerPage, 'Delete Shared smoke baseline').count(), 0);
  assert.equal(await button(viewerPage, 'Create view-only link').count(), 0);

  await button(ownerPage, 'Live impact').click();
  await button(ownerPage, 'Toggle REIT carve-out & capital recycling in live impact').click();
  await button(ownerPage, 'Saved cases').click();
  await button(ownerPage, 'Shared cases').click();
  await ownerPage.getByLabel('Case name').fill('Shared smoke REIT');
  await button(ownerPage, 'Save shared case').click();
  await library(ownerPage).getByText('Shared smoke REIT', { exact: true }).waitFor();

  await button(viewerPage, 'Refresh shared cases').click();
  await comparison(viewerPage).getByRole('columnheader', { name: /Shared smoke REIT/ }).waitFor();
  assert.equal(await comparison(viewerPage).getByText('+AED 1.01bn', { exact: true }).count(), 2);
  await viewerPage.getByLabel('Stress allocation').selectOption('pilot');
  assert.equal(await comparison(viewerPage).getByText('17.12%', { exact: true }).count(), 2);
  await viewerPage.getByRole('checkbox', { name: 'Compare Shared smoke baseline' }).uncheck();
  assert.equal(await comparison(viewerPage).getByRole('columnheader', { name: /Shared smoke baseline/ }).count(), 0);

  const file = viewerPage.waitForEvent('download');
  await button(viewerPage, 'Export committee report').click();
  assert.match((await file).suggestedFilename(), /^portfolio-committee-.*\.html$/);
  await viewerPage.reload();
  await comparison(viewerPage).getByRole('columnheader', { name: /Shared smoke REIT/ }).waitFor();
  const fits = await viewerPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
  assert.ok(fits);

  const editorRows = await (await rpc(editorAccess, 'list')).json();
  assert.equal(editorRows.cases.length, 2);
  assert.ok([401, 403].includes((await rpc(viewAccess, 'publish', editorRows.cases[0])).status));
  assert.ok([401, 403].includes((await rpc(viewAccess, 'remove', editorRows.cases[0].id)).status));
  assert.ok([401, 403].includes((await rpc(viewAccess, 'invite', viewAccess.get('access'))).status));
  const stranger = new URLSearchParams(viewAccess);
  stranger.set('access', '0'.repeat(64));
  assert.ok([401, 403].includes((await rpc(stranger, 'list')).status));
  const direct = await fetch(CASE_BACKEND_ORIGIN + '/rest/v1/cases?select=id', {
    headers: { apikey: CASE_BACKEND_KEY, 'Accept-Profile': 'portfolio_case_private' },
  });
  assert.ok(!direct.ok);

  await button(ownerPage, 'Delete Shared smoke baseline').click();
  await button(ownerPage, 'Confirm delete').click();
  await library(ownerPage).getByText('Shared smoke baseline', { exact: true }).waitFor({ state: 'detached' });
  await button(ownerPage, 'This browser').click();
  await library(ownerPage).getByText('Shared smoke baseline', { exact: true }).waitFor();

  await button(ownerPage, 'Revoke view-only links').click();
  await button(ownerPage, 'Confirm revoke all links').click();
  await ownerPage.getByRole('status').filter({ hasText: 'All view-only links were revoked' }).waitFor();
  await button(viewerPage, 'Refresh shared cases').click();
  await viewerPage.getByRole('alert').filter({ hasText: 'invalid or has been revoked' }).waitFor();
  assert.equal(await comparison(viewerPage).count(), 0);
  assert.deepEqual(errors, []);
  console.log('Separate devices opened the same library, compared value, cash and stress, and downloaded a committee report.');
  console.log('Verified viewer write denial, private database access, link revocation and preservation of the local copy.');
} finally {
  await browser.close();
}
