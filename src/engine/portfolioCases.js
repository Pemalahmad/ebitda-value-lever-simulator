import { SECTORS } from './sectors/index.js';
import { compare, sanitize } from './model.js';
import { PLAYS, runPlay } from './plays.js';
import { ALLOCATION_LABELS, STRESS_FACTORS, evaluateInvestment, investmentInputs } from './investment.js';

export const PORTFOLIO_CASE_SCHEMA = 'value-lever/portfolio-case/1';
export const PORTFOLIO_COMPARISON_SCHEMA = 'value-lever/portfolio-comparison/1';

const sum = (numbers) => numbers.reduce((total, number) => total + number, 0);
const choiceIds = Object.keys(ALLOCATION_LABELS);
const riskMetrics = ['allocation', 'expectedReturn', 'netProfitAed', 'robustDelta', 'tailLoss', 'worstLoss', 'liquidity', 'concentration', 'downside'];
const valueMetrics = ['baseEv', 'operating', 'playValue', 'cash', 'total'];
const record = (value) => value && typeof value === 'object' && !Array.isArray(value);

export function portfolioSotp(bySector, plays) {
  const rows = SECTORS.map((sector) => {
    const comparison = compare(sector, bySector[sector.id] ?? {});
    return { id: sector.id, name: sector.name, baseEv: comparison.base.ev, ev: comparison.scn.ev, uplift: comparison.valueCreated };
  });
  const playRows = PLAYS.map((play) => ({ play, result: runPlay(play, plays[play.id]?.params), enabled: !!plays[play.id]?.on }));
  const activePlays = playRows.filter((row) => row.enabled);
  const baseEv = sum(rows.map((row) => row.baseEv));
  const operating = sum(rows.map((row) => row.uplift));
  const playValue = sum(activePlays.map(({ result }) => result.value));
  const cash = sum(activePlays.map(({ result }) => result.cash));
  return { rows, playRows, activePlays, baseEv, operating, playValue, cash, total: baseEv + operating + playValue };
}

function caseSettings(bySector, plays) {
  if (!record(bySector) || !record(plays)) throw new Error('The operating case assumptions are invalid.');
  return {
    bySector: Object.fromEntries(SECTORS.map((sector) => [sector.id, sanitize(sector, bySector[sector.id] ?? {})])),
    plays: Object.fromEntries(PLAYS.map((play) => [play.id, {
      on: plays[play.id]?.on === true, params: runPlay(play, plays[play.id]?.params ?? {}).params,
    }])),
  };
}

const metrics = (value, fields) => {
  if (!record(value) || !fields.every((field) => Number.isFinite(value[field]))) throw new Error('The saved results are incomplete.');
  return Object.fromEntries(fields.map((field) => [field, value[field]]));
};

function caseIdentity({ id, name, savedAt, modelVersion }) {
  if (typeof id !== 'string' || !/^[a-zA-Z0-9-]{1,80}$/.test(id)) throw new Error('The case ID is invalid.');
  const title = typeof name === 'string' ? name.trim() : '';
  if (!title || title.length > 80) throw new Error('Enter a case name of 1 to 80 characters.');
  if (typeof savedAt !== 'string' || !Number.isFinite(Date.parse(savedAt)) || new Date(savedAt).toISOString() !== savedAt) throw new Error('The saved time is invalid.');
  if (typeof modelVersion !== 'string' || !/^\d+\.\d+\.\d+$/.test(modelVersion)) throw new Error('The model version is invalid.');
  return { id, name: title, savedAt, modelVersion };
}

export function capturePortfolioCase({ bySector, plays, investment, ...identity }) {
  const info = caseIdentity(identity);
  const assumptions = caseSettings(bySector, plays);
  const portfolio = metrics(portfolioSotp(assumptions.bySector, assumptions.plays), valueMetrics);
  const { inputs, ...stress } = evaluateInvestment(investment);
  return { schema: PORTFOLIO_CASE_SCHEMA, ...info, assumptions: { ...assumptions, investment: inputs }, portfolio, stress };
}

/** Restore the frozen result recorded when the case ran, even after models are updated. */
export function readPortfolioCase(saved) {
  if (saved?.schema !== PORTFOLIO_CASE_SCHEMA || !record(saved.assumptions)) throw new Error('Unrecognized portfolio case.');
  const identity = caseIdentity(saved);
  const { bySector, plays, investment } = saved.assumptions;
  if (!record(bySector) || !record(plays)) throw new Error('The operating case assumptions are invalid.');
  // Keep original assumptions for the archive. Apply current ranges only when loading a working case.
  const result = saved.stress;
  const inputs = investmentInputs(investment);
  if (!result || !choiceIds.includes(result.recommendation) || !Array.isArray(result.options) || result.options.length !== choiceIds.length
    || !(result.scenarioCorrelation === null || Number.isFinite(result.scenarioCorrelation)) || !Number.isFinite(result.breakEvenReturnPct)) {
    throw new Error('The saved investment results are incomplete.');
  }
  const options = choiceIds.map((id) => {
    const option = result.options.find((item) => item?.id === id);
    const numbers = metrics(option, riskMetrics);
    if (!Array.isArray(option.returns) || option.returns.length !== inputs.scenarios.length || !option.returns.every(Number.isFinite)
      || typeof option.eligible !== 'boolean' || !Array.isArray(option.breaches) || !option.breaches.every((item) => typeof item === 'string')) {
      throw new Error('The saved scenario results are incomplete.');
    }
    return { id, ...numbers, eligible: option.eligible, breaches: option.breaches, returns: option.returns };
  });
  return {
    schema: PORTFOLIO_CASE_SCHEMA, ...identity, assumptions: { bySector, plays, investment: inputs },
    portfolio: metrics(saved.portfolio, valueMetrics),
    stress: { recommendation: result.recommendation, options, scenarioCorrelation: result.scenarioCorrelation, breakEvenReturnPct: result.breakEvenReturnPct },
  };
}

export function portfolioCaseSettings(saved) {
  const { bySector, plays, investment } = saved.assumptions;
  return { ...caseSettings(bySector, plays), investment: evaluateInvestment(investment).inputs };
}

const scenarioKey = (scenario) => JSON.stringify([scenario.label, scenario.weight, ...STRESS_FACTORS.map(({ id }) => scenario[id])]);

export function comparePortfolioCases(cases, baselineId, allocation = 'preferred') {
  const base = cases.find((item) => item.id === baselineId) ?? cases[0];
  if (!base) return { baselineId: null, allocation, columns: [], sharedScenarios: null };
  const columns = cases.map((item) => {
    const option = item.stress.options.find(({ id }) => id === allocation)
      ?? item.stress.options.find(({ id }) => id === item.stress.recommendation);
    const scenarios = item.assumptions.investment.scenarios.map((scenario, index) => ({ ...scenario, returnPct: option.returns[index] }));
    return { item, option, scenarios, evDelta: item.portfolio.total - base.portfolio.total, cashDelta: item.portfolio.cash - base.portfolio.cash };
  });

  const baseScenarios = base.assumptions.investment.scenarios;
  const keys = baseScenarios.map(scenarioKey).sort();
  const comparable = columns.every(({ scenarios }) => {
    const candidate = scenarios.map(scenarioKey).sort();
    return candidate.length === keys.length && keys.every((key, index) => key === candidate[index]);
  });
  const sharedScenarios = comparable ? baseScenarios.map((scenario) => ({
    label: scenario.label, weight: scenario.weight,
    returns: columns.map((column) => column.scenarios.find((row) => scenarioKey(row) === scenarioKey(scenario)).returnPct),
  })) : null;
  return { baselineId: base.id, allocation, columns, sharedScenarios };
}
