// GCC fund moves: what the region's sovereign and state investors are buying, selling, raising and starting,
// read from headlines with plain rules you can check. Sizes are only those stated in the headline, converted to AED;
// nothing is estimated. Not investment advice.
import { GCC, dealListings, dealSectors, keyNames, parseAmountAedBn, sameNamedStory, sameStory, words } from './deals.js';

const DAY = 864e5;
// "Saudi wealth fund", "Qatar's sovereign wealth fund"; not "Saudi Fund for Development".
const WEALTH = "(?:['’]s)? (?:sovereign (?:wealth )?|wealth |state (?:wealth )?)fund";
export const GCC_FUNDS = [
  { id: 'pif', name: 'PIF', full: 'Public Investment Fund', country: 'Saudi Arabia', re: new RegExp(`\\b(pif|public investment fund|saudi(?: arabia)?${WEALTH})`, 'i') },
  { id: 'adia', name: 'ADIA', full: 'Abu Dhabi Investment Authority', country: 'UAE', re: /\b(adia|abu dhabi investment authority)\b/i },
  { id: 'mubadala', name: 'Mubadala', full: 'Mubadala Investment Company', country: 'UAE', re: /\bmubadala\b/i },
  { id: 'adq', name: 'ADQ', full: 'ADQ (Abu Dhabi Developmental Holding)', country: 'UAE', re: /\badq\b/i },
  { id: 'qia', name: 'QIA', full: 'Qatar Investment Authority', country: 'Qatar', re: new RegExp(`\\b(qia|qatar investment authority|qatar${WEALTH})`, 'i') },
  { id: 'kia', name: 'KIA', full: 'Kuwait Investment Authority', country: 'Kuwait', re: new RegExp(`\\b(kuwait investment authority|kuwait(?:i)?${WEALTH})`, 'i') },
  { id: 'icd', name: 'ICD', full: 'Investment Corporation of Dubai', country: 'UAE', re: /\binvestment corporation of dubai\b/i },
  { id: 'oia', name: 'OIA', full: 'Oman Investment Authority', country: 'Oman', re: /\boman investment authority\b/i },
];

export const fundOf = (title) => GCC_FUNDS.find((f) => f.re.test(title)) ?? null;

// Order matters: a sale of a "stake in" something is a sale, and a bond is a raise even if it "funds" projects.
const ACTIONS = [
  // Selling bonds or sukuk is borrowing, and raising a stake is buying: both are tested before the plain verbs.
  ['Raise', /\b(bonds?|sukuk|notes? (?:sale|offering))\b/i],
  ['Buy', /\b(raises?|raising|lifts?|increases?) (?:its |a |their )?stake\b/i],
  ['Sell', /\b(sells?|selling|sold|to sell|exits?|exiting|divest\w*|offload\w*|trims?|cuts? (?:its )?stake|sale of|(?:new|outside|minority) investors)\b/i],
  ['Raise', /\b(bonds?|sukuk|raises?|raising|loans?|borrow\w*|green bond|notes? (?:sale|offering))\b/i],
  ['Buy', /\b(acquir\w*|buys?|buying|bought|purchas\w*|takeover|takes? (?:a )?stake|stake in|invests?|investing|investment in|backs?|backing|leads? .*round|commit\w*|injects?)\b/i],
  ['Partner', /\b(partner\w*|joint venture|jv|mou|alliance|teams? up|co-invest\w*)\b/i],
  ['Launch', /\b(launch\w*|sets? up|establish\w*|unveils?|new (?:fund|platform|company|vehicle))\b/i],
];
export const fundAction = (title) => ACTIONS.find(([, re]) => re.test(title))?.[0] ?? null;

// Capitalised words in any position, minus places, fund names and everyday headline words, so a story that
// starts with its subject ("Newcastle owners PIF...") still carries that name. Only used within one fund and direction.
const GENERIC = new Set(['to', 'in', 'of', 'the', 'for', 'and', 'on', 'with', 'at', 'by', 'as', 'from', 'its', 'up', 'sell', 'sells', 'selling', 'sale',
  'stake', 'stakes', 'buy', 'buys', 'acquire', 'acquires', 'acquisition', 'invest', 'invests', 'investor', 'investors', 'fund', 'funds', 'deal', 'deals',
  'share', 'shares', 'new', 'report', 'reports', 'says', 'said', 'plan', 'plans', 'process', 'part', 'unit', 'firm', 'firms', 'company', 'venture',
  'data', 'centre', 'centres', 'center', 'centers', 'infrastructure', 'project', 'projects', 'bond', 'bonds', 'green', 'proceeds', 'full', 'majority',
  'minority', 'remaining', 'launches', 'owner', 'owners', 'start', 'takes', 'per', 'cent', 'percent', 'billion', 'million', 'group', 'holding', 'expands',
  'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday', 'january', 'february', 'march', 'april', 'june', 'july', 'august',
  'september', 'october', 'november', 'december']);
// Capitalised words as candidate names. In a Title Case headline every word is capitalised, so capitals say
// nothing about which words are names: such a headline contributes none.
const capNames = (title) => {
  const tokens = String(title).replace(/['’]s\b/g, '').split(/[^A-Za-z0-9]+/).filter((t) => t.length > 3);
  if (tokens.length >= 4 && tokens.filter((t) => /^[A-Z]/.test(t)).length / tokens.length >= 0.7) return new Set();
  return new Set(tokens.filter((t) => /^[A-Z]/.test(t) && !GENERIC.has(t.toLowerCase()) && !COMMON_PLACES.test(t)).map((t) => t.toLowerCase()));
};
const COMMON_PLACES = /^(saudi|arabia|uae|dubai|abu|dhabi|qatar|doha|kuwait|bahrain|oman|riyadh|jeddah|gulf|emirates|united|arab|mubadala|adia|kuwaiti|qatari|emirati|athletic|reuters|bloomberg|times)$/i;

const TALK = /\b(seeks?|seeking|looking to|considers?|considering|weighs?|weighing|in talks|plans? to|eyes|eyeing|explor\w*|reports?|reported|sources say|said to)\b/i;
const US = /\bUS\b/;   // case-sensitive: the pronoun "us" is not a country
const ABROAD = /\b(u\.s\.|usa|america\w*|uk|britain|british|england|europe\w*|germany|german|france|french|italy|italian|spain|spanish|brazil\w*|india\w*|china|chinese|japan\w*|korea\w*|africa\w*|egypt\w*|turkey|turkish|pakistan\w*|indonesia\w*|singapore|australia\w*|canada|canadian|mexico|latin america|asia\w*|london|paris|new york|newcastle|manchester|silicon valley)\b/i;

/** Fund moves in the window, one record per story, biggest stated size first. */
export function fundMoves(news, { now = Date.now(), windowDays = 90 } = {}) {
  const out = [];
  const sorted = [...news].sort((a, b) => Date.parse(a.published) - Date.parse(b.published));
  for (const item of sorted) {
    const age = now - Date.parse(item.published);
    if (!(age >= 0 && age <= windowDays * DAY) || item.title.includes('?')) continue;
    const fund = fundOf(item.title);
    const action = fund && fundAction(item.title);
    if (!action) continue;
    const w = words(item.title), names = new Set([...keyNames(item.title), ...capNames(item.title)]), amount = parseAmountAedBn(item.title);
    const abroad = ABROAD.test(item.title) || US.test(item.title);
    // Where the target is: a foreign place named → Abroad; a GCC place named (other than in the fund's own name) → GCC.
    const home = GCC.test(item.title.replace(fund.re, ''));
    const twin = out.find((m) => m.fund.id === fund.id && Math.abs(Date.parse(m.published) - Date.parse(item.published)) <= 7 * DAY
      && (sameStory(m.words, w) || sameNamedStory(m.words, w, m.names, names)
        // Same fund, same direction, and a distinctive name from one headline appears in the other (Newcastle, xScale).
        || (m.action === action && ([...m.names].some((n) => w.has(n)) || [...names].some((n) => m.seen.has(n))))
        || (m.action === action && amount != null && m.amountAedBn != null && Math.abs(amount / m.amountAedBn - 1) <= .03)));
    if (twin) {
      twin.reports += 1;
      twin.amountAedBn ??= amount;
      // Pool words and names across reports for the name check only; the word-overlap test keeps the first wording.
      for (const x of w) twin.seen.add(x);
      for (const x of names) twin.names.add(x);
      if (abroad) twin.region = 'Abroad';
      else if (home && twin.region === 'Not stated') twin.region = 'GCC';
      // Conservative: one report calling it a plan or a report keeps the whole story at "Reported".
      if (TALK.test(item.title)) twin.status = 'Reported';
      continue;
    }
    out.push({ ...item, fund, action, status: TALK.test(item.title) ? 'Reported' : 'Announced', amountAedBn: amount,
      region: abroad ? 'Abroad' : home ? 'GCC' : 'Not stated',
      sectors: dealSectors(item.title), listings: dealListings(item.title), reports: 1, words: w, seen: new Set(w), names });
  }
  return out.map(({ words: _w, seen: _s, names: _n, ...m }) => m).sort((a, b) =>
    (b.amountAedBn ?? -1) - (a.amountAedBn ?? -1) || b.reports - a.reports || Date.parse(b.published) - Date.parse(a.published));
}

/** Per fund: number of moves, buys, sells and the sum of stated sizes. Every fund listed, busiest first. */
export function fundSummary(moves) {
  return GCC_FUNDS.map((f) => {
    const mine = moves.filter((m) => m.fund.id === f.id);
    return { id: f.id, name: f.name, full: f.full, country: f.country, count: mine.length,
      buys: mine.filter((m) => m.action === 'Buy').length, sells: mine.filter((m) => m.action === 'Sell').length,
      disclosedAedBn: mine.reduce((sum, m) => sum + (m.amountAedBn ?? 0), 0), sized: mine.filter((m) => m.amountAedBn != null).length };
  }).sort((a, b) => b.count - a.count || b.disclosedAedBn - a.disclosedAedBn);
}
