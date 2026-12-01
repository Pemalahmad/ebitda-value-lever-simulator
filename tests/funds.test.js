import assert from 'node:assert/strict';
import test from 'node:test';
import { GCC_FUNDS, fundOf, fundAction, fundMoves, fundSummary } from '../src/engine/funds.js';
import { detectDeals } from '../src/engine/deals.js';

const at = (days, title, source = 'Reuters') => ({ title, link: `https://x/${encodeURIComponent(title)}`, source, published: new Date(Date.UTC(2026, 11, 1) - days * 864e5).toISOString() });
const NOW = Date.UTC(2026, 11, 1, 12);

test('the eight GCC funds are named, each with a home country', () => {
  assert.deepEqual(GCC_FUNDS.map((f) => f.id), ['pif', 'adia', 'mubadala', 'adq', 'qia', 'kia', 'icd', 'oia']);
  for (const f of GCC_FUNDS) assert.ok(f.full && f.country, f.id);
});

test('headlines are tied to the fund they name, including informal names', () => {
  assert.equal(fundOf('Saudi PIF seeking to sell 25% stake in Newcastle United')?.id, 'pif');
  assert.equal(fundOf('Saudi wealth fund seeks to sell minority stake in Newcastle United')?.id, 'pif');
  assert.equal(fundOf('Kuwait Investment Authority Acquires 80% Stake in xScale')?.id, 'kia');
  assert.equal(fundOf('ADQ to acquire remaining Abu Dhabi Ports shares')?.id, 'adq');
  assert.equal(fundOf('Qatar Investment Authority backs AI start-up')?.id, 'qia');
  assert.equal(fundOf('Mubadala-Linked Fund Acquires 9.3% Stake in Kepler Weber')?.id, 'mubadala');
  assert.equal(fundOf('UAE takes digital leap with first dirham-denominated sovereign bond issuance'), null, 'a government bond is not a fund move');
  assert.equal(fundOf('Saudi Fund for Development signs loan with Egypt'), null, 'a development fund is not PIF');
  assert.equal(fundOf("Qatar's sovereign wealth fund buys stake in Paris hotel")?.id, 'qia');
  assert.equal(fundOf('Kia unveils new electric SUV in Dubai'), null, 'the car maker is not the Kuwait fund');
});

test('each move gets a direction; selling wins over the "stake in" of a sale', () => {
  assert.equal(fundAction('Saudi PIF seeking to sell 25% stake in Newcastle United'), 'Sell');
  assert.equal(fundAction('ADQ to acquire remaining Abu Dhabi Ports shares'), 'Buy');
  assert.equal(fundAction('Qatar Investment Authority backs AI start-up'), 'Buy');
  assert.equal(fundAction('PIF fully allocates $11bn in green bond proceeds to fund 119 projects'), 'Raise');
  assert.equal(fundAction('Mubadala and Silver Lake form joint venture'), 'Partner');
  assert.equal(fundAction('ADIA launches new infrastructure platform'), 'Launch');
  assert.equal(fundAction('PIF governor speaks at conference'), null);
  assert.equal(fundAction('Saudi Arabia wants new investors for Newcastle United as PIF rethinks'), 'Sell', 'bringing in investors is a sale of a stake');
  assert.equal(fundAction('PIF investors day draws crowds'), null, '"investors" is not "invests"');
  assert.equal(fundAction('Saudi Public Investment Fund seeks sale of 25% stake in Newcastle United'), 'Sell');
});

test('fund moves: one record per story, with status, size, region and reports', () => {
  const news = [
    at(1, 'Saudi PIF seeking to sell 25% stake in Newcastle United, FT reports'),
    at(1, 'Saudi wealth fund seeks to sell minority stake in Newcastle United'),
    at(2, 'Saudi PIF looking to sell minority stake in Newcastle: report'),
    at(3, 'Kuwait Investment Authority Acquires 80% Stake in Europe’s xScale Data Centre Venture'),
    at(3, 'Kuwait wealth fund-backed investment firm purchases GIC’s majority stake in xScale'),
    at(4, 'PIF fully allocates $11bn in green bond proceeds to fund 119 projects'),
    at(5, 'ADQ to acquire remaining Abu Dhabi Ports shares and delist company'),
    at(5, 'Is PIF about to buy a stake in a Dubai developer?'),
    at(120, 'Mubadala buys stake in old target'),
  ];
  const moves = fundMoves(news, { now: NOW, windowDays: 90 });
  assert.equal(moves.length, 4, 'Newcastle ×3 and xScale ×2 merge; questions and old items are left out');
  const newcastle = moves.find((m) => /Newcastle/.test(m.title));
  assert.equal(newcastle.reports, 3);
  assert.equal(newcastle.action, 'Sell');
  assert.equal(newcastle.status, 'Reported');
  assert.equal(newcastle.region, 'Abroad');
  const xscale = moves.find((m) => /xScale/.test(m.title));
  assert.equal(xscale.reports, 2);
  assert.equal(xscale.region, 'Abroad');
  const bond = moves.find((m) => m.action === 'Raise');
  assert.ok(Math.abs(bond.amountAedBn - 40.3975) < 1e-6);
  const ports = moves.find((m) => m.fund.id === 'adq');
  assert.equal(ports.status, 'Announced');
  assert.equal(ports.region, 'GCC');
  assert.ok(ports.sectors.includes('urbanServices'), 'ports touch the urban-services sector');
  assert.deepEqual(moves.map((m) => m.title)[0], bond.title, 'biggest stated size first');
});

test('fund summary: moves, buys, sells and stated size per fund, busiest first', () => {
  const moves = fundMoves([
    at(1, 'PIF acquires stake in Dubai developer for $1bn'),
    at(2, 'PIF sells stake in US games maker'),
    at(3, 'Mubadala invests in Brazil logistics firm'),
  ], { now: NOW, windowDays: 30 });
  const s = fundSummary(moves);
  assert.equal(s[0].id, 'pif');
  assert.equal(s[0].count, 2);
  assert.equal(s[0].buys, 1);
  assert.equal(s[0].sells, 1);
  assert.ok(Math.abs(s[0].disclosedAedBn - 3.6725) < 1e-9);
  assert.equal(s.find((f) => f.id === 'adia').count, 0, 'every fund is listed, even with no moves');
  assert.equal(moves.find((m) => /Dubai developer/.test(m.title)).region, 'GCC');
  assert.equal(fundMoves([at(1, 'KIA unit: Kuwait Investment Authority acquires stake in data centres')], { now: NOW }).at(0).region, 'Not stated',
    'the fund\'s own country does not make the target GCC');
});

test('deal flow merges the same story told twice with a shared name', () => {
  const deals = detectDeals([
    at(1, 'Saudi PIF seeking to sell 25% stake in Newcastle United, FT reports'),
    at(1, 'Saudi wealth fund seeks to sell minority stake in Newcastle United'),
    at(2, 'Saudi PIF looking to sell minority stake in Newcastle: report'),
    at(3, 'Kuwait Investment Authority Acquires 80% Stake in Europe’s xScale Data Centre Venture'),
    at(3, 'Kuwait wealth fund-backed investment firm purchases GIC’s majority stake in xScale'),
    at(1, 'Aldar acquires stake in Dubai school operator'),
    at(1, 'Emaar acquires stake in Abu Dhabi hotel group'),
  ], { now: NOW });
  assert.equal(deals.length, 4);
  assert.equal(deals.find((d) => /Newcastle/.test(d.title)).reports, 3);
});

test('two headlines that both start with the same name are one story', () => {
  const moves = fundMoves([
    at(6, "Newcastle owners PIF 'start process to sell part of club' as £5billion plan hatched"),
    at(6, 'Newcastle owner PIF looking to sell up to 25 per cent of club through new shares - The Athletic'),
    at(5, 'PIF To Sell 25% Stake In Newcastle United To Fund Infrastructure Projects'),
    at(5, 'PIF sells stake in Riyadh hotel group'),
  ], { now: NOW });
  assert.equal(moves.length, 2, 'the Newcastle reports merge; the hotel sale stays separate');
  assert.equal(moves.find((m) => /Newcastle/.test(m.title)).reports, 3);
});
