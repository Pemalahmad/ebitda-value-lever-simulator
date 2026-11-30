import test from 'node:test';
import assert from 'node:assert/strict';
import { parseWorkspaceLink, workspaceLink, newWorkspaceToken } from '../src/ui/sharedCaseClient.js';

const workspace = 'a73461f9-8dc5-4cf9-abe7-123412341234';
const token = '37'.repeat(32);

test('a full workspace capability round trips and stays in the URL fragment', () => {
  const original = globalThis.window;
  globalThis.window = { location: new URL('https://example.test/app/?q=test#tab=portfolio') };
  try {
    const link = new URL(workspaceLink({ workspace, token }));
    assert.equal(link.origin + link.pathname + link.search, 'https://example.test/app/');
    assert.deepEqual(parseWorkspaceLink(link.hash.slice(1)), { workspace, token });
  } finally { globalThis.window = original; }
});

test('workspace links reject incomplete or malformed capabilities', () => {
  assert.equal(parseWorkspaceLink('tab=cases'), null);
  assert.equal(parseWorkspaceLink(`workspace=${workspace}&access=${token.slice(1)}`), null);
  assert.equal(parseWorkspaceLink(`workspace=missing&access=${token}`), null);
  assert.equal(parseWorkspaceLink(`workspace=${workspace}&access=${'z'.repeat(64)}`), null);
  assert.match(newWorkspaceToken(), /^[a-f0-9]{64}$/);
});
