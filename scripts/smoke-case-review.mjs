// Run against a built site with Playwright installed, or set PLAYWRIGHT_PATH.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { dubaiDeadlineInput } from '../src/ui/caseReview.js';
import { CASE_BACKEND_KEY, CASE_BACKEND_ORIGIN } from '../src/config/caseBackend.js';

const target = new URL(process.argv[2]);
target.hash = 'tab=cases';
const pw = await import(process.env.PLAYWRIGHT_PATH || 'playwright');
const { chromium } = pw.default ?? pw;
const browser = await chromium.launch();
const errors = [];
const pages = await Promise.all([1440, 390, 800, 390].map(async (width) => {
  const context = await browser.newContext({ viewport: { width, height: 890 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  page.setDefaultTimeout(15_000);
  page.on('pageerror', ({ message }) => errors.push(message));
  page.on('console', (entry) => {
    if (/violates the following content security policy/i.test(entry.text())) errors.push(entry.text());
  });
  return page;
}));
const [chair, member, other, viewer] = pages;
const caseName = 'Committee review smoke case';
const privateFirst = 'Private allocation comment from Member A.';
const privateSecond = 'Private liquidity comment from Member B.';
const decisionRationale = 'Review smoke rationale with a funding condition.';
const discussionNote = 'Review smoke discussion comment.';
const button = (page, name) => page.getByRole('button', { name, exact: true });
const review = (page) => page.getByRole('region', { name: 'Case committee review' });
const reviewButton = (page, name) => review(page).getByRole('button', { name, exact: true });
const linkParams = (url) => new URLSearchParams(new URL(url).hash.slice(1));
const inbox = (page) => page.getByRole('region', { name: 'Committee notifications' });
const openInbox = async (page) => {
  const section = inbox(page).locator('details');
  if (!(await section.evaluate((node) => node.open))) await section.locator('summary').click();
};
const seen = async (page, text) => review(page).getByText(text, { exact: true }).waitFor();
const rpc = async (kind, session, action, value = null) => {
  const response = await fetch(`${CASE_BACKEND_ORIGIN}/rest/v1/rpc/portfolio_case_${kind}`, {
    method: 'POST',
    headers: { apikey: CASE_BACKEND_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_action: action, p_workspace: session.get('workspace'), p_token: session.get('access'), p_value: value }),
  });
  return { status: response.status, body: await response.json() };
};
const ok = async (kind, session, action, value) => {
  const { status, body } = await rpc(kind, session, action, value);
  assert.equal(status, 200, `${action}: ${JSON.stringify(body)}`);
  return body;
};
const denied = async (kind, session, action, value) => {
  assert.ok([401, 403].includes((await rpc(kind, session, action, value)).status), `${action} must be denied`);
};

try {
  await chair.goto(target.href);
  await button(chair, 'Create committee workspace').click();
  await button(chair, 'Show private editor link').click();
  const editorAccess = linkParams(await chair.getByLabel('Editor link', { exact: true }).inputValue());
  if (process.env.SHARED_TEST_WORKSPACE_FILE) {
    await writeFile(process.env.SHARED_TEST_WORKSPACE_FILE, editorAccess.get('workspace') + '\n', { mode: 0o600, flag: 'a' });
  }
  await button(chair, 'Shared cases').click();
  await chair.getByLabel('Case name', { exact: true }).fill(caseName);
  await button(chair, 'Save shared case').click();
  await button(chair, `Review ${caseName}`).click();
  const planned = new Date(Date.now() + 3 * 60 * 60 * 1000);
  await review(chair).getByLabel('Voting deadline (Dubai time)', { exact: true }).fill(dubaiDeadlineInput(planned));
  await review(chair).getByLabel('Reminder for members without a vote', { exact: true }).selectOption('15');
  await reviewButton(chair, 'Start private voting').click();
  await seen(chair, 'Collecting private votes');

  await chair.getByText('Committee members', { exact: true }).click();
  await chair.getByRole('region', { name: 'Committee workspace' }).getByLabel('Member name', { exact: true }).fill('Member A');
  await button(chair, 'Create voting link').click();
  const firstLink = await chair.getByLabel('Member voting link', { exact: true }).inputValue();
  await chair.getByRole('region', { name: 'Committee workspace' }).getByLabel('Member name', { exact: true }).fill('Member B');
  await button(chair, 'Create voting link').click();
  await chair.getByRole('list', { name: 'Committee member links' }).getByText('Member B', { exact: true }).waitFor();
  const otherLink = await chair.getByLabel('Member voting link', { exact: true }).inputValue();
  assert.notEqual(firstLink, otherLink);
  await button(chair, 'Create view-only link').click();
  const viewerLink = await chair.getByLabel('Committee link', { exact: true }).inputValue();
  const firstAccess = linkParams(firstLink);
  const otherAccess = linkParams(otherLink);
  const viewerAccess = linkParams(viewerLink);

  await Promise.all([[member, firstLink], [other, otherLink], [viewer, viewerLink]].map(async ([page, link]) => {
    await page.goto(link);
    await button(page, `Review ${caseName}`).click();
    await seen(page, 'Collecting private votes');
    assert.ok(!new URL(page.url()).hash.includes('access='));
  }));
  await member.getByLabel('Your vote', { exact: true }).selectOption('approve');
  await member.getByLabel('Private vote comment', { exact: true }).fill('Initial draft to be replaced.');
  await reviewButton(member, 'Submit private vote').click();
  await reviewButton(member, 'Update private vote').waitFor();
  await member.getByLabel('Your vote', { exact: true }).selectOption('conditional');
  await member.getByLabel('Private vote comment', { exact: true }).fill(privateFirst);
  await reviewButton(member, 'Update private vote').click();
  await other.getByLabel('Your vote', { exact: true }).selectOption('hold');
  await other.getByLabel('Private vote comment', { exact: true }).fill(privateSecond);
  await reviewButton(other, 'Submit private vote').click();
  await reviewButton(other, 'Update private vote').waitFor();

  const list = await ok('workspace', editorAccess, 'list', null);
  const caseId = list.cases[0].id;
  assert.equal(list.reviews[caseId].phase, 'collecting');
  assert.ok(!JSON.stringify(list).includes(privateFirst));
  const sealed = await ok('review', editorAccess, 'read', { caseId });
  assert.equal(sealed.submitted, 2);
  assert.equal(sealed.votes, undefined);
  assert.equal(sealed.ownVote, undefined);
  assert.ok(sealed.deadlineAt && !sealed.votingExpired);
  assert.equal(sealed.reminderMinutes, 15);
  assert.deepEqual(list.notifications.map(({ kind }) => kind), ['all_voted']);
  assert.equal(list.unreadNotifications, 1);
  const allVoted = list.notifications[0];
  assert.equal(allVoted.submitted, 2);
  await ok('review', firstAccess, 'read_notice', { id: allVoted.id });
  assert.equal((await ok('workspace', editorAccess, 'list', null)).unreadNotifications, 1);
  await button(chair, 'Refresh shared cases').click();
  await openInbox(chair);
  await inbox(chair).getByText('Everyone has voted', { exact: true }).waitFor();
  await button(chair, 'Mark all read').click();
  await inbox(chair).getByText('1 unread', { exact: true }).waitFor({ state: 'detached' });
  const first = await ok('review', firstAccess, 'read', { caseId });
  assert.equal(first.ownVote.comment, privateFirst);
  assert.ok(!JSON.stringify(first).includes(privateSecond));
  const second = await ok('review', otherAccess, 'read', { caseId });
  assert.equal(second.ownVote.comment, privateSecond);
  assert.ok(!JSON.stringify(second).includes(privateFirst));
  await denied('review', viewerAccess, 'vote', { caseId, position: 'approve', comment: 'Invalid viewer vote' });
  await denied('review', firstAccess, 'open', { caseId });
  await denied('review', firstAccess, 'decide', { caseId });
  const premature = await rpc('review', editorAccess, 'decide', { caseId, position: 'approve' });
  assert.equal(premature.body.message, 'Open discussion before recording a final decision.');
  const beforeReveal = await fetch(CASE_BACKEND_ORIGIN + '/rest/v1/review_ballots?select=comment', {
    headers: { apikey: CASE_BACKEND_KEY, 'Accept-Profile': 'portfolio_case_private' },
  });
  assert.ok(!beforeReveal.ok);
  await reviewButton(chair, 'Refresh review').click();
  await review(chair).getByText(/2 votes submitted/).waitFor();
  assert.equal(await review(chair).getByText(privateFirst).count(), 0);

  await reviewButton(chair, 'Open discussion').click();
  await reviewButton(chair, 'Confirm open discussion').click();
  await seen(chair, privateFirst);
  await seen(chair, privateSecond);
  await reviewButton(member, 'Refresh review').click();
  await seen(member, privateSecond);
  await reviewButton(viewer, 'Refresh review').click();
  await seen(viewer, 'Discussion open');
  assert.equal(await review(viewer).getByText(privateFirst).count(), 0);
  assert.equal((await rpc('review', firstAccess, 'vote', { caseId, position: 'decline', comment: 'Late vote' })).body.message, 'Voting is closed.');

  await member.getByLabel('Discussion comment', { exact: true }).fill(discussionNote);
  await reviewButton(member, 'Post comment').click();
  await seen(member, discussionNote);
  await reviewButton(chair, 'Refresh review').click();
  await seen(chair, discussionNote);
  await review(chair).getByLabel('Final outcome', { exact: true }).selectOption('conditional');
  await review(chair).getByLabel('Chair name', { exact: true }).fill('Review smoke chair');
  await review(chair).getByLabel('Decision rationale', { exact: true }).fill(decisionRationale);
  await review(chair).getByLabel('Decision conditions', { exact: true }).fill('Confirm funding before advancing.');
  await review(chair).getByLabel('Follow-up date (optional)', { exact: true }).fill('2026-12-15');
  await reviewButton(chair, 'Record final decision').click();
  await reviewButton(chair, 'Confirm final decision').click();
  await seen(chair, 'Final decision · Approve with conditions');
  await reviewButton(viewer, 'Refresh review').click();
  await seen(viewer, decisionRationale);
  assert.equal(await review(viewer).getByText(discussionNote).count(), 0);
  const final = await ok('review', firstAccess, 'read', { caseId });
  assert.equal(final.decision.followUpDate, '2026-12-15');
  assert.equal(final.votes.length, 2);
  for (const session of [firstAccess, otherAccess]) {
    const memberList = await ok('workspace', session, 'list', null);
    assert.deepEqual(memberList.notifications.map(({ kind }) => kind), ['decision_recorded']);
    assert.ok(!JSON.stringify(memberList.notifications).includes(privateFirst));
  }
  assert.equal((await ok('workspace', viewerAccess, 'list', null)).notifications, undefined);
  await button(member, 'Refresh shared cases').click();
  await openInbox(member);
  await inbox(member).getByText('Final decision recorded', { exact: true }).waitFor();
  await inbox(member).getByRole('button', { name: 'Open review', exact: true }).click();
  await seen(member, 'Final decision · Approve with conditions');
  await inbox(member).getByText('1 unread', { exact: true }).waitFor({ state: 'detached' });
  const repeat = await rpc('review', editorAccess, 'decide', { caseId, position: 'decline' });
  assert.ok(repeat.status >= 400);
  assert.equal((await rpc('workspace', editorAccess, 'remove', caseId)).body.message, 'A case with a committee review cannot be deleted.');
  await reviewButton(member, 'Refresh review').click();
  await seen(member, 'Final decision · Approve with conditions');
  assert.equal(await reviewButton(member, 'Post comment').count(), 0);
  assert.ok((await rpc('review', firstAccess, 'comment', { caseId, comment: 'Late discussion' })).status >= 400);

  await button(viewer, 'Refresh shared cases').click();
  await viewer.getByRole('rowheader', { name: 'Final committee decision', exact: true }).waitFor();
  const download = viewer.waitForEvent('download');
  await button(viewer, 'Download comparison JSON').click();
  const exported = JSON.parse(await readFile(await (await download).path(), 'utf8'));
  assert.equal(exported.cases[0].committeeDecision.rationale, decisionRationale);
  assert.ok(!JSON.stringify(exported).includes(privateFirst));
  await viewer.reload();
  await button(viewer, `Review ${caseName}`).click();
  await seen(viewer, 'Final decision · Approve with conditions');
  assert.ok(await viewer.evaluate(() => document.documentElement.scrollWidth <= innerWidth));

  await button(chair, 'Revoke link for Member A').click();
  await button(chair, 'Confirm revoke member').click();
  await chair.getByRole('status').filter({ hasText: 'Member access revoked.' }).waitFor();
  await denied('review', firstAccess, 'read', { caseId });
  await button(chair, 'Replace link for Member A').click();
  const replacement = linkParams(await chair.getByLabel('Member voting link', { exact: true }).inputValue());
  assert.notEqual(replacement.get('access'), firstAccess.get('access'));
  const restored = await ok('review', replacement, 'read', { caseId });
  assert.equal(restored.votes.find((vote) => vote.name === 'Member A').comment, privateFirst);
  // Test scheduled delivery with member browsers closed and without running the worker manually.
  const reminderCase = { ...list.cases[0], id: crypto.randomUUID(), name: 'Committee scheduled reminder smoke case' };
  const overdueCase = { ...list.cases[0], id: crypto.randomUUID(), name: 'Committee deadline expiry smoke case' };
  for (const item of [reminderCase, overdueCase]) await ok('workspace', editorAccess, 'publish', item);
  const cutoff = Date.now() + 22_000;
  await ok('review', editorAccess, 'start', { caseId: reminderCase.id,
    deadlineAt: new Date(cutoff + 15 * 60_000).toISOString(), reminderMinutes: 15 });
  await ok('review', editorAccess, 'start', { caseId: overdueCase.id,
    deadlineAt: new Date(cutoff).toISOString(), reminderMinutes: 15 });
  await ok('review', replacement, 'vote', { caseId: reminderCase.id, position: 'approve', comment: 'Already submitted for reminder test.' });
  await ok('review', replacement, 'vote', { caseId: overdueCase.id, position: 'hold', comment: 'Sealed at deadline.' });
  assert.ok(!(await ok('workspace', otherAccess, 'list', null)).notifications.some(({ caseId: id }) => id === reminderCase.id));
  const returnUrl = new URL(member.url());
  await Promise.all(pages.map((page) => page.goto('about:blank')));

  let deadlineNotice, reminderNotice;
  const until = Date.now() + 120_000;
  while (Date.now() < until) {
    const [chairList, memberList] = await Promise.all([
      ok('workspace', editorAccess, 'list', null), ok('workspace', otherAccess, 'list', null),
    ]);
    deadlineNotice = chairList.notifications.find(({ kind, caseId: id }) => kind === 'deadline_passed' && id === overdueCase.id);
    reminderNotice = memberList.notifications.find(({ kind, caseId: id }) => kind === 'vote_reminder' && id === reminderCase.id);
    if (deadlineNotice && reminderNotice) break;
    await delay(2500);
  }
  assert.ok(deadlineNotice && reminderNotice, 'Scheduled worker delivered the deadline and reminder');
  assert.equal(deadlineNotice.submitted, 1);
  assert.equal(deadlineNotice.eligible, 2);
  assert.ok(Date.parse(reminderNotice.createdAt) >= cutoff);
  assert.ok(!(await ok('workspace', replacement, 'list', null)).notifications.some(({ caseId: id }) => id === reminderCase.id));
  assert.equal((await rpc('review', otherAccess, 'vote', { caseId: overdueCase.id, position: 'hold', comment: 'Too late' })).body.message,
    'The voting deadline has passed.');
  const overdue = await ok('review', editorAccess, 'read', { caseId: overdueCase.id });
  assert.equal(overdue.phase, 'collecting');
  assert.equal(overdue.votingExpired, true);
  assert.equal(overdue.votes, undefined);

  await chair.goto(returnUrl.href);
  await openInbox(chair);
  await inbox(chair).getByText('Voting deadline passed', { exact: true }).waitFor();
  await other.goto(otherLink);
  await openInbox(other);
  const reminderRow = inbox(other).getByRole('listitem').filter({ hasText: reminderCase.name });
  await reminderRow.getByText('Voting reminder', { exact: true }).waitFor();
  await reminderRow.getByRole('button', { name: 'Open review', exact: true }).click();
  await seen(other, `Committee review · ${reminderCase.name}`);
  assert.deepEqual(errors, []);
  console.log('Verified two sealed votes and comments, including privacy from the chair and other members before discussion.');
  console.log('Verified chair-only reveal and decision, locked voting and final record, viewer-safe exports, reload and link revocation.');
  console.log('Verified chair all-voted alert, scoped read receipts, durable final-decision alerts and offline scheduled reminders and cutoffs.');
} finally {
  await browser.close();
}
