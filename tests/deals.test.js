import assert from 'node:assert/strict';
import test from 'node:test';
import { parseAmountAedBn, dealKind, dealSectors, dealListings, detectDeals, dealExposure } from '../src/engine/deals.js';

test('deal sizes convert to AED billions from the usual headline forms', () => {
  assert.equal(parseAmountAedBn('Aldar sells AED 3.5 billion of villas'), 3.5);
  assert.equal(parseAmountAedBn('Emaar launches Dh2bn project'), 2);
  assert.ok(Math.abs(parseAmountAedBn('ADNOC unit raises $1.2bn in bond sale') - 4.407) < .001);
  assert.ok(Math.abs(parseAmountAedBn('Saudi fund signs SAR 5 billion loan') - 4.897) < .01);
  assert.ok(Math.abs(parseAmountAedBn('Dubai startup raises $500m') - 1.836) < .001);
  assert.equal(parseAmountAedBn('Emaar shares rise 3%'), null);
});

test('headlines are classified into deal kinds, or none', () => {
  assert.equal(dealKind('Aldar to acquire stake in Dubai developer'), 'M&A');
  assert.equal(dealKind('Talabat IPO set to list on DFM next month'), 'IPO & listing');
  assert.equal(dealKind('Emirates NBD prices $750m sukuk'), 'Financing');
  assert.equal(dealKind('RTA awards AED 1bn road contract'), 'Contract');
  assert.equal(dealKind('Emaar launches new off-plan tower in Dubai Creek'), 'Project launch');
  assert.equal(dealKind('Emaar Q3 net profit jumps 30%'), 'Results');
  assert.equal(dealKind('Rain expected across the UAE this weekend'), null);
});

test('deals map to portfolio sectors and tracked listings', () => {
  assert.deepEqual(dealSectors('Emaar launches hotel and serviced apartments tower'), ['realEstate', 'hospitality']);
  assert.deepEqual(dealSectors('Majid Al Futtaim to build new mall'), ['retail']);
  assert.deepEqual(dealSectors('DEWA awards district cooling contract'), ['urbanServices']);
  assert.deepEqual(dealListings('Emaar Properties and Emirates NBD sign financing deal'), ['emaar', 'enbd']);
  assert.deepEqual(dealListings('Salik toll revenue climbs'), ['salik']);
});

test('detectDeals keeps recent GCC deals, newest first, deduplicated', () => {
  const now = Date.parse('2026-12-01T12:00:00Z');
  const news = [
    { title: 'Emaar launches Dh2bn off-plan tower in Dubai', link: 'a', source: 'Gulf News', published: '2026-11-30T08:00:00Z' },
    { title: 'Emaar launches Dh2bn off-plan tower in Dubai', link: 'b', source: 'The National', published: '2026-11-30T09:00:00Z' },
    { title: 'US retailer buys rival for $3bn', link: 'c', source: 'Reuters', published: '2026-11-30T10:00:00Z' },
    { title: 'Aldar to acquire Abu Dhabi hotel portfolio', link: 'd', source: 'The National', published: '2026-12-01T07:00:00Z' },
    { title: 'Saudi Aramco raises $5bn bonds', link: 'e', source: 'Arabian Business', published: '2026-10-01T07:00:00Z' },
    { title: 'Weather: rain in Dubai', link: 'f', source: 'Gulf News', published: '2026-12-01T07:00:00Z' },
  ];
  const deals = detectDeals(news, { now, windowDays: 14 });
  assert.deepEqual(deals.map((d) => d.link), ['d', 'a']);
  assert.equal(deals[1].amountAedBn, 2);
  assert.deepEqual(deals[0].sectors, ['realEstate', 'hospitality'], 'Aldar is a developer buying hotels');
  assert.equal(deals[0].kind, 'M&A');
});

test('exposure explains a deal against the sectors it touches', () => {
  const sectors = [{ id: 'realEstate', name: 'Real Estate & Land', baseEv: 10.11 }, { id: 'hospitality', name: 'Hospitality', baseEv: 5.24 }, { id: 'retail', name: 'Retail', baseEv: 16.76 }];
  const rows = dealExposure({ amountAedBn: 2, sectors: ['realEstate', 'hospitality'] }, sectors);
  const total = 10.11 + 5.24 + 16.76;
  assert.deepEqual(rows.map((r) => r.id), ['realEstate', 'hospitality']);
  assert.ok(Math.abs(rows[0].portfolioShare - 10.11 / total) < 1e-9);
  assert.ok(Math.abs(rows[0].sizeVsSector - 2 / 10.11) < 1e-9);
  assert.equal(dealExposure({ amountAedBn: null, sectors: ['retail'] }, sectors)[0].sizeVsSector, null);
});

test('real headline forms: mln/bln sizes, prizes and non-project launches', () => {
  assert.ok(Math.abs(parseAmountAedBn("Kuwait's CGC submits lowest bid for $90mln causeway maintenance contract") - .3305) < .001);
  assert.ok(Math.abs(parseAmountAedBn('Siemens Energy signs $1.5bln Saudi grid deal') - 5.5088) < .001);
  assert.equal(dealKind('RAKEZ wins Best Working Capital Management – FDI – UAE 2026 award'), null);
  assert.equal(dealKind('Dubai Municipality wins multiple global, regional awards in Q3 2026'), null);
  assert.equal(dealKind('Ibtidah launches AI-assisted finance recruitment pilot for GCC employers'), null);
  assert.equal(dealKind('Qatar unveils major workplace reforms'), null);
  assert.equal(dealKind('Siemens Energy signs $1.5bln Saudi grid deal, expands Dammam factory'), 'Contract');
  assert.equal(dealKind("Kuwait's CGC submits lowest bid for $90mln causeway maintenance contract"), 'Contract');
  assert.deepEqual(dealSectors('Siemens Energy signs $1.5bln Saudi grid deal'), ['urbanServices']);
});

test('charity, speculation and events are not deals', () => {
  assert.equal(dealKind('Tadej Pogacar bike auction in Abu Dhabi to raise money in memory of Welsh rider'), null);
  assert.equal(dealKind('OpenAI Abu Dhabi listing, Trump resigning? Saxo’s 2027 ‘outrageous’ predictions'), null);
  assert.equal(dealKind('Dubai Shopping Festival unveils waterfront light show'), null);
  assert.equal(dealKind('Startup raises $20m in Dubai funding round'), 'Financing');
  assert.equal(dealKind('Dubai Holding Community Management to unveil transformed Al Ittihad Park on Eid Al Etihad'), 'Project launch');
});

test('rewordings of one story merge into one deal with a source count', () => {
  const now = Date.parse('2026-12-01T12:00:00Z');
  const news = [
    { title: 'Saudi Aramco eyes stake in Bharat Petroleum new refinery', link: 'a', source: 'Reuters', published: '2026-11-29T08:00:00Z' },
    { title: "Saudi Aramco said to eye stake in Bharat Petroleum's new refinery in India", link: 'b', source: 'Bloomberg', published: '2026-11-29T10:00:00Z' },
    { title: 'BPCL in talks to sell 20% stake in new refinery to Saudi Aramco', link: 'c', source: 'Mint', published: '2026-11-30T10:00:00Z' },
    { title: 'Aldar to acquire Abu Dhabi hotel portfolio', link: 'd', source: 'The National', published: '2026-11-30T07:00:00Z' },
  ];
  const deals = detectDeals(news, { now });
  assert.equal(deals.length, 2);
  const aramco = deals.find((d) => /aramco/i.test(d.title));
  assert.equal(aramco.reports, 3);
});

test('a refresh reports which market prices moved, and which way', async () => {
  const { changedMarkets } = await import('../src/engine/pulse.js');
  const prev = { markets: [{ id: 'emaar', series: [['2026-12-01', 13.9]] }, { id: 'dfm', series: [['2026-12-01', 6700]] }, { id: 'gold', series: [['2026-11-30', 2600]] }] };
  const next = { markets: [{ id: 'emaar', series: [['2026-12-01', 14.02]] }, { id: 'dfm', series: [['2026-12-01', 6700]] }, { id: 'gold', series: [['2026-12-01', 2590]] }, { id: 'new', series: [['2026-12-01', 1]] }] };
  assert.deepEqual(changedMarkets(prev, next), { emaar: 'up', gold: 'down' });
  assert.deepEqual(changedMarkets(prev, prev), {});
});

test('the same deal stated in two currencies counts once', () => {
  const now = Date.parse('2026-12-01T12:00:00Z');
  const news = [
    { title: 'Dubai awards Dh56.5 billion in new Al Maktoum airport contracts', link: 'a', source: 'Gulf News', published: '2026-11-30T08:00:00Z' },
    { title: 'UAE Business: Massive $15.4bn contracts awarded for Al Maktoum International Airport', link: 'b', source: 'Gulf Daily News', published: '2026-11-30T12:00:00Z' },
    { title: 'Siemens Energy signs $1.5bln Saudi grid deal', link: 'c', source: 'Reuters', published: '2026-11-30T09:00:00Z' },
  ];
  const deals = detectDeals(news, { now });
  assert.equal(deals.length, 2);
  assert.equal(deals.find((d) => /maktoum/i.test(d.title)).reports, 2);
});
