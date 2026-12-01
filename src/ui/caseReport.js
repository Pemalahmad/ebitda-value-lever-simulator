import {
  ALLOCATION_LABELS, GCC_MARKETS, PORTFOLIO_COMPARISON_SCHEMA, STRESS_FACTORS, fmt,
} from '../engine/index.js';
import { REVIEW_POSITIONS } from './caseReview.js';

const decimal = new Intl.NumberFormat('en', { maximumFractionDigits: 2, minimumFractionDigits: 2 });
const aed = new Intl.NumberFormat('en', { style: 'currency', currency: 'AED', maximumFractionDigits: 0 });
export const casePercent = (value) => decimal.format(value) + '%';
const points = (value) => (value > 0 ? '+' : '') + decimal.format(value) + ' pp';
const signed = (amount) => fmt.money(amount, { sign: true });

export function caseComparisonRows({ baselineId, columns }, decisions = {}) {
  const row = (label, value) => ({ label, values: columns.map(value) });
  return [
    row('Portfolio value (AED)', ({ item }) => fmt.money(item.portfolio.total)),
    row('Value vs baseline (AED)', ({ item, evDelta }) => item.id === baselineId ? 'Baseline' : signed(evDelta)),
    row('Value from plays (AED)', ({ item }) => signed(item.portfolio.playValue)),
    row('Net cash from plays (AED)', ({ item }) => signed(item.portfolio.cash)),
    row('Cash vs baseline (AED)', ({ item, cashDelta }) => item.id === baselineId ? 'Baseline' : signed(cashDelta)),
    row('Stress allocation', ({ option }) => `${ALLOCATION_LABELS[option.id]} · ${option.allocation}%`),
    row('Model preference', ({ item }) => ALLOCATION_LABELS[item.stress.recommendation]),
    row('Expected return', ({ option }) => casePercent(option.expectedReturn)),
    row('Expected allocation P/L (AED)', ({ option }) => aed.format(option.netProfitAed)),
    row('Stressed vs Hold', ({ option }) => points(option.robustDelta)),
    row('Stressed expected shortfall', ({ option }) => casePercent(option.tailLoss)),
    row('Worst scenario loss', ({ option }) => casePercent(option.worstLoss)),
    row('Liquidity', ({ option }) => casePercent(option.liquidity)),
    row('Country concentration', ({ option }) => casePercent(option.concentration)),
    row('Risk limits', ({ option }) => option.eligible ? 'Within limits' : option.breaches.join(' · ')),
    ...(columns.some(({ item }) => Object.hasOwn(decisions, item.id))
      ? [row('Final committee decision', ({ item }) => REVIEW_POSITIONS[decisions[item.id]?.position] ?? 'Pending')] : []),
  ];
}

export function caseComparisonJson(comparison, exportedAt, decisions = {}) {
  const { baselineId, allocation, columns, sharedScenarios } = comparison;
  return {
    schema: PORTFOLIO_COMPARISON_SCHEMA, kind: 'committee-comparison', exportedAt, baselineId, allocation, sharedScenarios,
    cases: columns.map(({ item, option, evDelta, cashDelta }) => ({
      ...item, displayedAllocation: option.id, deltaToBaselineAedMillions: { value: evDelta, cash: cashDelta },
      ...(Object.hasOwn(decisions, item.id) ? { committeeDecision: decisions[item.id] } : {}),
    })),
  };
}

const escape = (value) => String(value).replace(/[&<>]/g, (symbol) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[symbol]);

function table(headers, rows) {
  return `<table><thead><tr>${headers.map((cell) => `<th scope="col">${escape(cell)}</th>`).join('')}</tr></thead><tbody>
    ${rows.map(([label, ...cells]) => `<tr><th scope="row">${escape(label)}</th>${cells.map((cell) => `<td>${escape(cell)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
}

export function caseCommitteeReport(comparison, exportedAt, decisions = {}) {
  const { columns, baselineId, allocation, sharedScenarios } = comparison;
  const rows = caseComparisonRows(comparison, decisions);
  const baseline = columns.find(({ item }) => item.id === baselineId);
  const allocationLabel = ALLOCATION_LABELS[allocation] ?? 'Each case’s model preference';
  const summaries = [];
  // Keep the exported table printable even when many cases are selected.
  for (let start = 0; start < columns.length; start += 3) {
    const end = start + 3;
    const names = columns.slice(start, end).map(({ item }) => item.name);
    summaries.push(`<section><h2>Comparison · cases ${start + 1}–${Math.min(end, columns.length)}</h2>
      ${table(['Measure', ...names], rows.map(({ label, values }) => [label, ...values.slice(start, end)]))}
      ${sharedScenarios ? `<h3>Returns by shared scenario</h3>${table(['Scenario · weight', ...names], sharedScenarios
        .map(({ label, weight, returns }) => [`${label} · ${weight}%`, ...returns.slice(start, end).map(casePercent)]))}` : ''}</section>`);
  }
  const details = columns.map(({ item, option, scenarios }) => {
    const input = item.assumptions.investment;
    const limits = input.limits;
    const decision = Object.hasOwn(decisions, item.id) ? decisions[item.id] : null;
    return `<section><h2>${escape(item.name)}</h2>
      <p>${escape(input.name)} · ${escape(GCC_MARKETS[input.country])} · ${escape(aed.format(input.portfolioValue))}<br>
      Assumptions dated ${escape(input.asOf)} · ${escape(input.basis)}<br>Saved ${escape(item.savedAt)} · Model v${escape(item.modelVersion)}</p>
      <p>Allocation ${escape(ALLOCATION_LABELS[option.id])} · ${escape(option.allocation)}%. Tail probability ${escape(input.tailMass)}%. Probability shift budget ${escape(input.probabilityShift)} pp.</p>
      <p>Limits · Liquidity floor ${escape(casePercent(limits.minLiquidity))}. Country cap ${escape(casePercent(limits.maxCountry))}.
      Shortfall cap ${escape(casePercent(limits.maxTailLoss))}. Worst loss cap ${escape(casePercent(limits.maxStressLoss))}.</p>
      ${decision ? `<h3>Final committee decision · ${escape(REVIEW_POSITIONS[decision.position])}</h3>
        <p>Recorded by ${escape(decision.chairName)} · ${escape(decision.recordedAt)}<br>Rationale · ${escape(decision.rationale)}
        ${decision.conditions ? `<br>Conditions · ${escape(decision.conditions)}` : ''}
        ${decision.followUpDate ? `<br>Follow-up date · ${escape(decision.followUpDate)}` : ''}</p>` : ''}
      ${table(['Scenario', 'Weight', ...STRESS_FACTORS.map(({ label, unit }) => `${label} (${unit})`), 'Return'],
        scenarios.map((scenario) => [scenario.label, casePercent(scenario.weight), ...STRESS_FACTORS.map(({ id }) => scenario[id]), casePercent(scenario.returnPct)]))}</section>`;
  });
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>Portfolio Lab · Committee case comparison</title><style>
  body{max-width:1050px;margin:2.5rem auto;padding:0 1.5rem;font:15px/1.5 system-ui,sans-serif;color:#17171c;background:#fff}
  h1,h2,h3{line-height:1.2}h1{margin:0 0 1rem}h2{margin:1.6rem 0 .65rem}h3{margin:1.2rem 0 .6rem}
  table{width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums}
  th,td{padding:.4rem .6rem;border-bottom:1px solid #d0d0d8;text-align:left;overflow-wrap:anywhere}
  thead th{background:#f0f0f0;border-bottom:2px solid #105bff}tbody th{font-weight:600}p{max-width:78ch}
  @media print{@page{size:landscape;margin:14mm}body{margin:0;padding:0;font-size:10pt}.print-hint{display:none}tr{break-inside:avoid}h2,h3{break-after:avoid}}
</style></head><body><header><h1>Committee case comparison</h1>
<p>Portfolio Lab · ${escape(exportedAt)}<br>Baseline · ${escape(baseline?.item.name ?? 'None')}<br>Stress view · ${escape(allocationLabel)}</p>
<p>Portfolio value and cash come from the operating models and portfolio plays. Allocation return and loss use each case’s one-year GCC proposal.</p>
<p class="print-hint">Use your browser’s Print command to print this report or save a PDF.</p>
${sharedScenarios ? '' : '<p>Stress scenario inputs differ. See the individual cases for each set of assumptions and results.</p>'}
</header><main>${summaries.join('')}<h2>Scenario assumptions and results</h2>${details.join('')}</main></body></html>`;
}
