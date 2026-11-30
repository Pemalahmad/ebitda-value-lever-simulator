/** A single-period, long-only GCC allocation review. All percentages are expressed in points. */
export const GCC_MARKETS = { AE: 'United Arab Emirates', SA: 'Saudi Arabia', BH: 'Bahrain', KW: 'Kuwait', OM: 'Oman', QA: 'Qatar' };
export const STRESS_FACTORS = [
  { id: 'oil', label: 'Oil', unit: '%' },
  { id: 'demand', label: 'Local demand', unit: '%' },
  { id: 'freight', label: 'Freight cost', unit: '%' },
  { id: 'funding', label: 'Funding spread', unit: 'bps' },
  { id: 'fx', label: 'FX translation', unit: '%' },
];
export const ALLOCATION_LABELS = { hold: 'Hold', pilot: 'Pilot', full: 'Full' };
export const INVESTMENT_SCHEMA = 'value-lever/gcc-investment/1';

const EXAMPLE_SCENARIOS = [
  { id: 'recovery', label: 'Trade normalization', weight: 30, oil: 10, demand: 5, freight: -10, funding: -75, fx: 1 },
  { id: 'base', label: 'Uneven stabilization', weight: 35, oil: 0, demand: 2, freight: 0, funding: 0, fx: 0 },
  { id: 'freight', label: 'Shipping disruption', weight: 20, oil: 10, demand: -8, freight: 40, funding: 175, fx: -2 },
  { id: 'funding', label: 'Refinancing shock', weight: 10, oil: -12, demand: -6, freight: 10, funding: 275, fx: -2 },
  { id: 'combined', label: 'Demand and liquidity shock', weight: 5, oil: -25, demand: -14, freight: 35, funding: 350, fx: -6 },
];

export function exampleInvestment() {
  return {
    name: 'Illustrative GCC services allocation', asOf: '2026-11-30', basis: 'Synthetic assumptions', country: 'SA', portfolioValue: 100_000_000,
    current: { returnPct: 7, liquidPct: 64, countryPct: 25, oil: 0.25, demand: 0.85, freight: -0.08, funding: -1.8, fx: 0.2 },
    candidate: { returnPct: 13, liquidPct: 15, entryCost: 2, oil: 0.08, demand: 0.7, freight: -0.07, funding: -2, fx: 0.08 },
    pilotPct: 8, targetPct: 20, probabilityShift: 10, tailMass: 20,
    limits: { minLiquidity: 50, maxCountry: 35, maxTailLoss: 20, maxStressLoss: 30 },
    scenarios: EXAMPLE_SCENARIOS.map((scenario) => ({ ...scenario })),
  };
}

const EPSILON = 1e-9;
const total = (values) => values.reduce((sum, value) => sum + value, 0);
const dot = (values, probabilities) => total(values.map((value, index) => value * probabilities[index]));
const text = (value, max) => typeof value === 'string' ? value.trim().slice(0, max) : '';
const isDate = (value) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
  && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;

function bounded(value, minimum, maximum, label) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < minimum || value > maximum) {
    throw new Error(`${label} must be between ${minimum} and ${maximum}.`);
  }
  return value;
}

export function investmentInputs(value) {
  if (!value || typeof value.country !== 'string' || !Object.hasOwn(GCC_MARKETS, value.country)) throw new Error('Choose a GCC market.');
  const fields = (source, specs) => Object.fromEntries(specs.map(([id, min, max, label]) =>
    [id, bounded(source?.[id], min, max, label)]));
  const sensitivity = STRESS_FACTORS.map(({ id, label }) => [id, -10, 10, `${label} sensitivity`]);
  const common = [['returnPct', -100, 100, 'Base return'], ['liquidPct', 0, 100, 'Liquid share'], ...sensitivity];
  const extra = fields(value, [
    ['pilotPct', 0, 100, 'Pilot allocation'], ['targetPct', 0, 100, 'Target allocation'],
    ['probabilityShift', 0, 100, 'Probability shift'], ['tailMass', 1, 100, 'Tail probability'],
  ]);
  if (extra.pilotPct > extra.targetPct) throw new Error('Pilot allocation must fit within the target allocation.');
  const name = text(value.name, 100);
  const basis = text(value.basis, 200);
  if (!name || !basis || !isDate(value.asOf)) throw new Error('Enter a proposal name, assumptions date and source.');
  if (!Array.isArray(value.scenarios) || value.scenarios.length < 2 || value.scenarios.length > 20) throw new Error('Provide between two and 20 scenarios.');
  const scenarios = value.scenarios.map((scenario, index) => {
    const label = text(scenario?.label, 80);
    if (!label) throw new Error(`Enter a name for scenario ${index + 1}.`);
    return { id: `scenario-${index + 1}`, label, ...fields(scenario, [
      ['weight', 0, 100, 'Scenario weight'], ...STRESS_FACTORS.map(({ id, unit, label: factor }) =>
        [id, unit === 'bps' ? -1_500 : -100, unit === 'bps' ? 1_500 : 300, factor]),
    ]) };
  });
  if (Math.abs(total(scenarios.map(({ weight }) => weight)) - 100) > EPSILON) throw new Error('Scenario weights must add up to 100%.');
  return {
    name, asOf: value.asOf, basis, country: value.country, portfolioValue: bounded(value.portfolioValue, 1, 1e12, 'Portfolio value in AED'),
    current: fields(value.current, [...common, ['countryPct', 0, 100, 'Current country concentration']]),
    candidate: fields(value.candidate, [...common, ['entryCost', 0, 100, 'Entry cost']]),
    ...extra,
    limits: fields(value.limits, [
      ['minLiquidity', 0, 100, 'Minimum liquidity'], ['maxCountry', 0, 100, 'Country concentration cap'],
      ['maxTailLoss', 0, 100, 'Tail loss limit'], ['maxStressLoss', 0, 100, 'Worst stress loss limit'],
    ]),
    scenarios,
  };
}

// Move probability from the best to the worst outcomes within a total-variation budget.
export function adverseWeights(values, probabilities, budget) {
  const distribution = [...probabilities];
  const order = values.map((value, index) => ({ value, index })).sort((a, b) => a.value - b.value);
  let low = 0;
  let high = order.length - 1;
  while (budget > EPSILON && low < high && order[low].value < order[high].value) {
    const receiver = order[low].index;
    const donor = order[high].index;
    const shift = Math.min(1 - distribution[receiver], distribution[donor], budget);
    distribution[receiver] += shift;
    distribution[donor] -= shift;
    budget -= shift;
    if (distribution[receiver] >= 1 - EPSILON) low++;
    if (distribution[donor] <= EPSILON) high--;
  }
  return distribution;
}

export function weightedTailLoss(values, probabilities, tailMass) {
  let remaining = tailMass;
  let tailReturn = 0;
  const order = values.map((value, index) => ({ value, weight: probabilities[index] })).sort((a, b) => a.value - b.value);
  for (const { value, weight } of order) {
    const share = Math.min(remaining, weight);
    tailReturn += value * share;
    remaining -= share;
    if (remaining <= EPSILON) break;
  }
  return Math.max(0, -tailReturn / tailMass);
}

const factorImpact = (sleeve, scenario, { id, unit }) =>
  sleeve[id] * scenario[id] / (unit === 'bps' ? 100 : 1);

const scenarioReturn = (sleeve, scenario) => sleeve.returnPct + total(STRESS_FACTORS.map((factor) =>
  factorImpact(sleeve, scenario, factor)));

/** Contributions in percentage points for a normalized investment case and modeled allocation. */
export function investmentStressDrivers({ current, candidate, scenarios }, allocation, index) {
  const weight = allocation / 100;
  const scenario = scenarios[index];
  const blend = (existing, proposed) => (1 - weight) * existing + weight * proposed;
  return [
    { label: 'Base return', value: blend(current.returnPct, candidate.returnPct) },
    ...STRESS_FACTORS.map((factor) => ({ label: factor.label,
      value: blend(factorImpact(current, scenario, factor), factorImpact(candidate, scenario, factor)) })),
    { label: 'Entry cost', value: -(weight * candidate.entryCost) },
  ];
}

export function evaluateInvestment(raw) {
  const inputs = investmentInputs(raw);
  const { current, candidate, scenarios, limits } = inputs;
  const base = scenarios.map((scenario) => scenarioReturn(current, scenario));
  const proposal = scenarios.map((scenario) => scenarioReturn(candidate, scenario) - candidate.entryCost);
  if ([...base, ...proposal].some((value) => value < -100)) throw new Error('A scenario exceeds the full loss of a sleeve. Revise the return and exposure assumptions.');
  const sumWeights = total(scenarios.map((scenario) => scenario.weight));
  const probability = scenarios.map((scenario) => scenario.weight / sumWeights);
  const shift = inputs.probabilityShift / 100;
  const baseMean = dot(base, probability);
  const proposalMean = dot(proposal, probability);
  const baseDeviation = base.map((value) => value - baseMean);
  const proposalDeviation = proposal.map((value) => value - proposalMean);
  const scale = Math.sqrt(dot(baseDeviation.map((value) => value ** 2), probability)
    * dot(proposalDeviation.map((value) => value ** 2), probability));
  const scenarioCorrelation = scale <= EPSILON ? null : Math.max(-1, Math.min(1,
    dot(baseDeviation.map((value, index) => value * proposalDeviation[index]), probability) / scale));
  const sleeveDelta = proposal.map((value, index) => value - base[index]);
  const breakEvenReturnPct = candidate.returnPct - dot(sleeveDelta, adverseWeights(sleeveDelta, probability, shift));
  const candidates = [['hold', 0], ['pilot', inputs.pilotPct], ['full', inputs.targetPct]];
  const options = candidates.map(([id, allocation]) => {
    const amount = allocation / 100;
    const balances = base.map((value, index) => (1 - amount) * value + amount * proposal[index]);
    const delta = balances.map((value, index) => value - base[index]);
    const liquidity = (1 - amount) * current.liquidPct + amount * candidate.liquidPct;
    const concentration = (1 - amount) * current.countryPct + allocation;
    const robustDelta = dot(delta, adverseWeights(delta, probability, shift));
    const tailLoss = weightedTailLoss(balances, adverseWeights(balances, probability, shift), inputs.tailMass / 100);
    const worstLoss = Math.max(0, -Math.min(...balances));
    const breaches = [
      [liquidity < limits.minLiquidity - EPSILON, 'Liquidity floor'],
      [concentration > limits.maxCountry + EPSILON, 'Country concentration'],
      [tailLoss > limits.maxTailLoss + EPSILON, 'Stressed expected shortfall'],
      [worstLoss > limits.maxStressLoss + EPSILON, 'Worst-case loss'],
    ].filter(([fails]) => fails).map(([, label]) => label);
    return { id, allocation, expectedReturn: dot(balances, probability), robustDelta, tailLoss, worstLoss, liquidity, concentration,
      downside: dot(balances.map((value) => Number(value < 0)), probability) * 100,
      netProfitAed: inputs.portfolioValue * dot(balances, probability) / 100,
      eligible: breaches.length === 0, breaches, returns: balances };
  });
  const qualifying = options.filter((option) => option.allocation > 0 && option.eligible && option.robustDelta > EPSILON);
  qualifying.sort((a, b) => Math.abs(a.robustDelta - b.robustDelta) <= EPSILON
    ? a.allocation - b.allocation : b.robustDelta - a.robustDelta);
  return { inputs, options, scenarioCorrelation, breakEvenReturnPct, recommendation: qualifying[0]?.id ?? 'hold' };
}

export function investmentBallot(value) {
  const member = text(value?.member, 80);
  const position = value?.position;
  const role = value?.role;
  const rationale = text(value?.rationale, 1200);
  const challenge = text(value?.challenge, 900);
  const order = bounded(value?.order, 1, 99, 'Speaking order');
  if (!member || !rationale || !challenge || typeof position !== 'string' || !Object.hasOwn(ALLOCATION_LABELS, position) || !['member', 'chair'].includes(role)
    || !Number.isInteger(order)) throw new Error('Enter member, position, rationale, assumption to challenge and speaking order.');
  return { member, order, role, position, rationale, challenge };
}

export function addInvestmentBallot(input, ballots, document) {
  if (document?.schema !== INVESTMENT_SCHEMA || document?.kind !== 'assessment'
    || JSON.stringify(investmentInputs(document.inputs)) !== JSON.stringify(investmentInputs(input))) {
    throw new Error('This assessment belongs to a different proposal or set of assumptions.');
  }
  const ballot = investmentBallot(document.ballot);
  if (ballots.length >= 25) throw new Error('This review accepts up to 25 assessments.');
  if (ballots.some((entry) => entry.member.toLowerCase() === ballot.member.toLowerCase())) throw new Error('An initial assessment already exists for this member.');
  if (ballot.role === 'chair' && ballots.some((entry) => entry.role === 'chair')) throw new Error('The review already has a chair.');
  return [...ballots, ballot];
}

export function orderedAssessments(ballots) {
  return [...ballots].sort((a, b) => Number(a.role === 'chair') - Number(b.role === 'chair')
    || a.order - b.order || a.member.localeCompare(b.member));
}

export function investmentMinutes(result, ballots, { decision, rationale, conditions, followUp, challenger, revisions = {} }) {
  const choice = result.options.find((option) => option.id === decision);
  if (!choice || (choice.id !== 'hold' && (!choice.eligible || choice.robustDelta <= EPSILON || choice.allocation === 0))) {
    throw new Error('The allocation must pass the risk limits and improve on Hold under stressed probabilities.');
  }
  const assessments = orderedAssessments(ballots);
  if (assessments.filter((entry) => entry.role === 'member').length < 2 || assessments.filter((entry) => entry.role === 'chair').length !== 1) {
    throw new Error('Collect two independent member assessments and one chair assessment.');
  }
  if (!assessments.some((entry) => entry.member === challenger && entry.role === 'member')) throw new Error('Choose a member to challenge the proposal.');
  const note = text(rationale, 1600);
  const control = text(conditions, 1200);
  if (!note || !control || !isDate(followUp) || followUp < result.inputs.asOf) {
    throw new Error('Record the rationale, review or exit conditions and a follow-up date on or after the assumptions date.');
  }
  const participants = assessments.map((entry) => {
    const revision = Object.hasOwn(revisions, entry.member) ? revisions[entry.member] : null;
    const finalPosition = typeof revision?.position === 'string' && Object.hasOwn(ALLOCATION_LABELS, revision.position) ? revision.position : entry.position;
    const revisionRationale = text(revision?.rationale, 1200);
    if (finalPosition !== entry.position && !revisionRationale) throw new Error('Explain each change from an initial assessment.');
    return { ...entry, finalPosition, revisionRationale };
  });
  return {
    schema: INVESTMENT_SCHEMA, kind: 'minutes', decision, rationale: note, conditions: control, followUp, challenger,
    inputs: result.inputs, model: { recommendation: result.recommendation, options: result.options, scenarioCorrelation: result.scenarioCorrelation, breakEvenReturnPct: result.breakEvenReturnPct },
    participants, dissent: participants.filter(({ finalPosition }) => finalPosition !== decision),
  };
}
