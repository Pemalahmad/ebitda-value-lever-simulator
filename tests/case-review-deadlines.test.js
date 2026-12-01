import test from 'node:test';
import assert from 'node:assert/strict';
import { dubaiDeadlineInput, votingDeadlineIso, votingDeadlineLabel } from '../src/ui/caseReview.js';

test('Dubai voting deadlines round-trip to UTC across a day boundary', () => {
  const utc = '2026-12-01T22:30:00.000Z';
  assert.equal(dubaiDeadlineInput(utc), '2026-12-02T02:30');
  assert.equal(votingDeadlineIso('2026-12-02T02:30'), utc);
  assert.match(votingDeadlineLabel(utc), /2 Dec 2026, 02:30 GST/);
});

test('voting deadlines reject invalid days, hours, and ambiguous timezone input', () => {
  for (const value of ['', '2026-02-30T17:00', '2026-12-01T24:00', '2026-12-01T17:00Z']) {
    assert.equal(votingDeadlineIso(value), null);
  }
});
