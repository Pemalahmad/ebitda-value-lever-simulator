// Deal detector: turns news headlines into GCC deal records (kind, size in AED, sectors, listings)
// and explains each deal against the portfolio sectors it touches. Rules are plain keyword
// patterns so every classification can be read and checked; nothing here forecasts prices.

// Pegged or near-pegged rates to AED.
const TO_AED = { aed: 1, dh: 1, dhs: 1, usd: 3.6725, $: 3.6725, sar: .9793, qar: 1.0089, kwd: 11.95, bhd: 9.74, omr: 9.54 };

// "$1.2bn", "AED 3.5 billion", "Dh2bn", "SAR 5 billion", "$500m" → AED billions, or null.
export function parseAmountAedBn(title) {
  const m = String(title).match(/(\$|\b(?:aed|dhs?|usd|sar|qar|kwd|bhd|omr))\s?(\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:[.,]\d+)?)\s?(bln|bn|billion|b\b|mln|mn|million|m\b)/i);
  if (!m) return null;
  const rate = TO_AED[m[1].toLowerCase()];
  // "1,200" is twelve hundred (a comma before groups of three digits); "12,5" is a decimal comma.
  const value = Number(/^\d{1,3}(,\d{3})+/.test(m[2]) ? m[2].replace(/,/g, '') : m[2].replace(',', '.'));
  const scale = /^(bln|bn|billion|b)$/i.test(m[3]) ? 1 : .001;
  return Number((value * scale * rate).toFixed(4));
}

const KINDS = [
  ['M&A', /\b(acquir\w*|acquisition|buys|bought|merger|merges?|takeover|takes over|stake in|sells? (?:its )?stake)\b/i],
  ['IPO & listing', /\b(ipo|listing|to list|lists on|debut|float(?:ation)?)\b/i],
  ['Financing', /\b(bonds?|sukuk|loans?|financing|refinanc\w*|raises? (?:\$|aed|sar|usd|dh|\d)|funding|credit facility|capital increase)/i],
  ['Contract', /\b(contracts?|deal worth|\w+ deal\b|agreement|mou|tender|concession)\b/i],
  ['Project launch', /\b(launch(?:es|ed)?|unveils?|breaks ground|groundbreaking|off-plan|master-?plan(?:ned)?|new (?:tower|community|project|hotel|mall))\b/i],
  ['Results', /\b(net profit|profit|revenue|earnings|net income|q[1-4] results|quarterly results|dividend)\b/i],
];

const NOT_DEAL = /\?|\b(predictions?|auction|charity|in memory|festival|light show|fireworks|concert)\b/i;
const PROJECT = /\b(projects?|towers?|community|communities|development|hotels?|resorts?|malls?|district|villas|apartments|homes|park|island|master-?plan\w*|off-plan|plots?)\b/i;
// Up to eight words between "wins" and "award". A bounded count, because an unbounded choice of overlapping
// alternatives here took exponential time on a headline that repeats a word.
const PRIZE = /\b(wins? (?:\w+ ){0,8}awards?|awards? (?:for|ceremony|night)|named best|ranked)\b/i;

export function dealKind(title) {
  if (PRIZE.test(title) || NOT_DEAL.test(title)) return null;
  const kind = KINDS.find(([, re]) => re.test(title))?.[0] ?? null;
  if (kind === 'Project launch' && !(dealSectors(title).length && PROJECT.test(title))) return null;
  return kind;
}

const SECTOR_WORDS = [
  ['realEstate', /\b(propert(?:y|ies)|real estate|developer|villas?|apartments?|towers?|off-plan|land|plots?|homes|residential|emaar|aldar|damac|nakheel|sobha|meraas)\b/i],
  ['hospitality', /\b(hotels?|resorts?|hospitality|tourism|tourists?|rooms|serviced)\b/i],
  ['leisure', /\b(theme park|entertainment|cinemas?|leisure|attractions?|museum|stadium)\b/i],
  ['retail', /\b(malls?|retail(?:er)?|shopping|stores?|majid al futtaim|e-?commerce)\b/i],
  ['community', /\b(community management|facilities management|service charges?|owners'? association)\b/i],
  ['urbanServices', /\b(utilit(?:y|ies)|district cooling|waste|dewa|salik|tolls?|transport|metro|roads?|infrastructure|rta|water|power plant|electricity|grid|causeway|bridges?|ports?|airports?)\b/i],
];

export function dealSectors(title) {
  return SECTOR_WORDS.filter(([, re]) => re.test(title)).map(([id]) => id);
}

const LISTINGS = [
  ['emaar-dev', /\bemaar development\b/i],
  ['emaar', /\bemaar(?! development)\b/i],
  ['enbd', /\b(emirates nbd|enbd)\b/i],
  ['dewa', /\b(dewa|dubai electricity)\b/i],
  ['salik', /\bsalik\b/i],
];

export function dealListings(title) {
  return LISTINGS.filter(([, re]) => re.test(title)).map(([id]) => id);
}

export const GCC = /\b(uae|dubai|abu dhabi|sharjah|emirat\w*|saudi|riyadh|jeddah|neom|qatar|doha|kuwait|bahrain|manama|oman|muscat|gulf|gcc|dfm|adx|tadawul|adnoc|aramco|mubadala|adia|pif|aldar|emaar|damac|nakheel|dewa|salik|majid al futtaim|talabat|etisalat|e&|du\b)/i;
const STOP = new Set(['the', 'and', 'for', 'with', 'from', 'said', 'says', 'into', 'over', 'new', 'its', 'has', 'have', 'will', 'talks', 'sell', 'eyes', 'eye']);
export const words = (t) => new Set(t.toLowerCase().replace(/['’]s\b/g, '').split(/[^a-z0-9]+/).filter((w) => w.length > 2 && !STOP.has(w)));
// Two headlines are the same story when most of the shorter one's words appear in the other.
const overlap = (a, b) => { let shared = 0; for (const w of a) if (b.has(w)) shared += 1; return shared / Math.max(1, Math.min(a.size, b.size)); };
export const sameStory = (a, b) => overlap(a, b) >= .6;

// Distinctive names in a headline (Newcastle, xScale, GIC): capitalised words that are not place, fund or
// publisher names. In Title Case headlines only mixed-case or all-caps words count, since every word is capitalised.
const COMMON = new Set(['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday', 'january', 'february', 'march', 'april', 'june', 'july',
  'august', 'september', 'october', 'november', 'december', 'saudi', 'arabia', 'uae', 'dubai', 'abu', 'dhabi', 'sharjah', 'qatar', 'doha', 'kuwait', 'bahrain', 'oman', 'riyadh', 'jeddah',
  'gulf', 'gcc', 'emirates', 'emirati', 'middle', 'east', 'pif', 'adia', 'adq', 'qia', 'kia', 'icd', 'mubadala', 'fund', 'funds', 'authority', 'investment',
  'group', 'holding', 'holdings', 'company', 'bank', 'capital', 'partners', 'global', 'international', 'national', 'us', 'uk', 'ft', 'reuters', 'bloomberg',
  'united', 'arab', 'ceo', 'ipo', 'aed', 'usd', 'sar', 'dh', 'the', 'new', 'state', 'public', 'sovereign', 'wealth']);
export function keyNames(title) {
  const tokens = String(title).replace(/['’]s\b/g, '').split(/[^A-Za-z0-9]+/).filter(Boolean);
  const caps = tokens.filter((t) => /^[A-Z]/.test(t));
  const titleCase = tokens.length && caps.length / tokens.length >= .7;
  return new Set(tokens.slice(1).filter((t) => /[A-Za-z]/.test(t) && t.length > 2 && !COMMON.has(t.toLowerCase())
    && (titleCase ? (/[a-z][A-Z]/.test(t) || (t === t.toUpperCase() && /[A-Z]{2}/.test(t))) : /[A-Z]/.test(t))).map((t) => t.toLowerCase()));
}
// Same story told differently: a shared distinctive name and a fair share of words in common.
export const sameNamedStory = (a, b, namesA, namesB) => overlap(a, b) >= .4 && [...namesA].some((n) => namesB.has(n));

// Recent GCC deals from a news list, newest first, one record per headline wording.
export function detectDeals(news, { now = Date.now(), windowDays = 14 } = {}) {
  const out = [];
  const sorted = [...news].sort((a, b) => Date.parse(a.published) - Date.parse(b.published));
  for (const item of sorted) {
    const age = now - Date.parse(item.published);
    if (!(age >= 0 && age <= windowDays * 86_400_000)) continue;
    const kind = dealKind(item.title);
    if (!kind || !GCC.test(item.title)) continue;
    const w = words(item.title);
    const names = keyNames(item.title);
    const amount = parseAmountAedBn(item.title);
    // Same story: most words shared, or the same kind of deal at the same AED size (e.g. Dh56.5bn and $15.4bn).
    const sameSize = (d) => d.kind === kind && amount != null && d.amountAedBn != null && Math.abs(amount / d.amountAedBn - 1) <= .03;
    const twin = out.find((d) => Math.abs(Date.parse(d.published) - Date.parse(item.published)) <= 4 * 86_400_000 && (sameStory(d.words, w) || sameSize(d) || (d.kind === kind && sameNamedStory(d.words, w, d.names, names))));
    if (twin) { twin.reports += 1; twin.amountAedBn ??= parseAmountAedBn(item.title); continue; }
    out.push({ ...item, kind, amountAedBn: amount, sectors: dealSectors(item.title), listings: dealListings(item.title), reports: 1, words: w, names });
  }
  return out.map(({ words: _w, names: _n, ...deal }) => deal).sort((a, b) => Date.parse(b.published) - Date.parse(a.published));
}

// How big a deal is against the modelled value of each sector it touches, and how much of the
// portfolio those sectors carry. `sectors` are portfolio rows: { id, name, baseEv }.
export function dealExposure(deal, sectors) {
  const total = sectors.reduce((sum, s) => sum + s.baseEv, 0);
  return deal.sectors.map((id) => sectors.find((s) => s.id === id)).filter(Boolean).map((s) => ({
    id: s.id, name: s.name, ev: s.baseEv, portfolioShare: total ? s.baseEv / total : 0,
    sizeVsSector: deal.amountAedBn != null && s.baseEv ? deal.amountAedBn / s.baseEv : null,
  }));
}
