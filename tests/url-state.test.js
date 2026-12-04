import assert from 'node:assert/strict';
import test from 'node:test';
import { buildHash, parseHash } from '../src/ui/urlState.js';
import { baseLevers, getSector } from '../src/engine/index.js';

const sector = getSector('realEstate');
const base = baseLevers(sector);
const price = sector.levers.find((l) => l.id === 'price');

test('a link opens on the overview by default and keeps only real, in-range lever values', () => {
  assert.equal(parseHash('').tab, 'overview');
  assert.equal(parseHash('#tab=value').sector, 'realEstate');
  const p = parseHash('#s=realEstate&tab=value&price=999999&bogus=5&dso=abc');
  assert.equal(p.tab, 'value');
  assert.deepEqual(p.levers, { price: price.max }, 'out-of-range values are clamped, unknown and non-numeric ones dropped');
  assert.equal(parseHash('#s=nope&tab=value').sector, 'realEstate', 'an unknown business falls back to the first');
});

test('the overview keeps a clean address only when there is nothing to remember', () => {
  assert.equal(buildHash('realEstate', base, base, 'overview'), '');
  assert.equal(buildHash('realEstate', { ...base, price: 2000 }, base, 'overview'), '#s=realEstate&price=2000');
  assert.equal(buildHash('hospitality', baseLevers(getSector('hospitality')), baseLevers(getSector('hospitality')), 'overview'), '#s=hospitality');
  assert.equal(buildHash('realEstate', { ...base, price: 2000 }, base, 'market'), '#s=realEstate&tab=market&price=2000');
});

test('what is written is read back the same', () => {
  const levers = { ...base, price: 2000 };
  const back = parseHash(buildHash('realEstate', levers, base, 'value'));
  assert.deepEqual(back, { sector: 'realEstate', tab: 'value', levers: { price: 2000 } });
});

test('the review calendar is built around today: last month, this month and next, with statuses from the date', async () => {
  const { releaseMonths } = await import('../src/ui/calendar.js');
  const { months, open } = releaseMonths(new Date(Date.UTC(2026, 11, 4)));
  assert.deepEqual(months.map((m) => m.label), ['November 2026', 'December 2026', 'January 2027']);
  assert.equal(open, 1);
  const dec = months[1];
  assert.equal(dec.days, 31);
  assert.equal(dec.start, 2, '1 December 2026 is a Tuesday');
  assert.deepEqual(dec.events.map((e) => [e.day, e.status]), [[3, 'Complete'], [10, 'Next'], [17, 'Planned'], [24, 'Planned'], [28, 'Planned']]);
  assert.ok(months[0].events.every((e) => e.status === 'Complete'));
  assert.ok(months[2].events.every((e) => e.status === 'Planned'));
  // After the last event of a month, the next one is in the following month and the calendar opens there.
  const late = releaseMonths(new Date(Date.UTC(2026, 11, 30)));
  assert.equal(late.open, 2);
  assert.equal(late.months[2].events[0].status, 'Next');
  assert.equal(releaseMonths(new Date(Date.UTC(2028, 1, 10))).months[1].days, 29, 'leap February');
});
