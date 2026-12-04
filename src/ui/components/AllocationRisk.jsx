import React from 'react';
import { ALLOCATION_LABELS, GCC_MARKETS, investmentStressDrivers } from '../../engine/index.js';
import { Segmented, Pill } from './Dots.jsx';

const percent = new Intl.NumberFormat('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const aed = new Intl.NumberFormat('en', { style: 'currency', currency: 'AED', maximumFractionDigits: 0 });
const axisNumber = new Intl.NumberFormat('en', { maximumFractionDigits: 2 });
const pct = (value) => percent.format(value) + '%';
const pp = (value) => `${value > 0 ? '+' : ''}${percent.format(value)} pp`;
const tone = (value) => value < 0 ? 'neg' : value > 0 ? 'pos' : '';
const measures = [['returns', 'Return'], ['delta', 'vs Hold']];

function domain(values, minimum = -Infinity) {
  const low = Math.min(...values);
  const high = Math.max(...values);
  const span = Math.max(0.25, high - low);
  const rawStep = span / 3;
  const magnitude = 10 ** Math.floor(Math.log10(rawStep));
  const step = Math.ceil(rawStep / magnitude) * magnitude;
  const from = Math.max(minimum, Math.floor((low - step * 0.25) / step) * step);
  const to = Math.ceil((high + step * 0.25) / step) * step;
  return { from, to, position: (value) => (value - from) / (to - from) * 100 };
}

function RiskMap({ result, option, select }) {
  const { options, inputs } = result;
  const limit = inputs.limits.maxTailLoss;
  const dataX = options.map(({ tailLoss }) => tailLoss);
  // Keep close allocations legible when the limit is far outside the plotted values.
  const plotted = domain(dataX, 0);
  const x = limit >= plotted.from - (plotted.to - plotted.from) * 0.9 && limit <= plotted.to + (plotted.to - plotted.from) * 0.9
    ? domain([...dataX, limit], 0) : plotted;
  const y = domain(options.map(({ expectedReturn }) => expectedReturn));
  const ticks = [0, 25, 50, 75, 100];
  const point = (entry) => [x.position(entry.tailLoss), 100 - y.position(entry.expectedReturn)];
  const [activeX, activeY] = point(option);
  const outside = limit < x.from || limit > x.to;
  const cutoff = x.position(limit);

  return <div className="lab-main-chart">
    <div className="lab-chart-head"><h3>Risk and return</h3><span className="lab-label">{inputs.tailMass}% tail probability</span></div>
    <div className="lab-risk-chart">
      <span className="lab-axis-caption">Expected return (%)</span>
      <div className="lab-scatter-frame">
        <div className="lab-y-ticks" aria-hidden="true">{[...ticks].reverse().map((tick) =>
          <span key={tick}>{axisNumber.format(y.from + tick * (y.to - y.from) / 100)}</span>)}</div>
        <div className="lab-scatter">
          <div className="lab-scatter-field">
            {cutoff < 100 && <span className="lab-limit-field" aria-hidden="true" style={{ '--at': `${Math.max(0, cutoff)}%` }} />}
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
              <polyline points={`0,${activeY} ${activeX},${activeY} ${activeX},100`} className="lab-point-guide" vectorEffect="non-scaling-stroke" />
              <polyline points={options.map(point).join(' ')} vectorEffect="non-scaling-stroke" />
            </svg>
            {options.map((entry) => {
              const [px, py] = point(entry);
              return <button key={entry.id} type="button" className="lab-risk-point" data-option={entry.id}
                data-breach={!entry.eligible} style={{ '--x': `${px}%`, '--y': `${py}%` }} aria-pressed={entry.id === option.id}
                aria-label={`Plot ${ALLOCATION_LABELS[entry.id]}, expected return ${pct(entry.expectedReturn)}, stressed expected shortfall ${pct(entry.tailLoss)}`}
                onClick={() => select(entry.id)}><i /></button>;
            })}
          </div>
        </div>
        <div className="lab-x-ticks" aria-hidden="true">{ticks.map((tick) =>
          <span key={tick}>{axisNumber.format(x.from + tick * (x.to - x.from) / 100)}</span>)}</div>
      </div>
      <span className="lab-axis-caption lab-risk-x-label">Stressed expected shortfall (%) →</span>
      <div className="lab-risk-legend" role="group" aria-label="Select allocation to inspect">
        {options.map((entry) => <button key={entry.id} type="button" className="ghost" data-option={entry.id}
          aria-pressed={option.id === entry.id} onClick={() => select(entry.id)}><i />{ALLOCATION_LABELS[entry.id]} · {entry.allocation}%</button>)}
      </div>
      <p className="lab-axis-caption">Shortfall limit {pct(limit)}{outside ? ' · outside chart range' : ' · shaded area exceeds limit'}.
        {' '}See all four limits in the allocation detail.</p>
    </div>
  </div>;
}

function OptionDetail({ result, option }) {
  const { limits } = result.inputs;
  const checks = [
    ['Stressed expected shortfall', option.tailLoss, limits.maxTailLoss, limits.maxTailLoss - option.tailLoss, 'cap'],
    ['Worst stress loss', option.worstLoss, limits.maxStressLoss, limits.maxStressLoss - option.worstLoss, 'cap'],
    ['Country concentration', option.concentration, limits.maxCountry, limits.maxCountry - option.concentration, 'cap'],
    ['Liquidity', option.liquidity, limits.minLiquidity, option.liquidity - limits.minLiquidity, 'floor'],
  ];
  return <aside className="lab-inspector" aria-label="Selected allocation">
    <div className="lab-inspector-head"><span className="lab-label">Allocation detail</span>
      <Pill tone={option.eligible ? 'pos' : 'neg'}>{option.eligible ? 'Within limits' : 'Limit breach'}</Pill></div>
    <h4>{ALLOCATION_LABELS[option.id]} · {option.allocation}%</h4>
    <dl className="lab-metric-list">
      <div><dt>Expected return</dt><dd>{pct(option.expectedReturn)}</dd></div>
      <div><dt>Expected P/L</dt><dd>{aed.format(option.netProfitAed)}</dd></div>
      <div><dt>Stressed gain vs Hold</dt><dd className={tone(option.robustDelta)}>{pp(option.robustDelta)}</dd></div>
    </dl>
    <dl className="lab-metric-list lab-guardrails">
      {checks.map(([label, actual, limit, gap, type]) => <div key={label}>
        <dt>{label}<small>{pct(actual)} · {pct(limit)} {type}</small></dt>
        <dd className={gap < -1e-9 ? 'neg' : ''}>{gap < -1e-9 ? 'Breach' : 'Headroom'}<small>{pp(gap)}</small></dd>
      </div>)}
    </dl>
    <button type="button" className="ghost" onClick={() => document.getElementById('pl-investment')?.scrollIntoView({ block: 'start' })}>Open proposal and committee</button>
  </aside>;
}

function StressMatrix({ result, option, scenario, select, measure, setMeasure }) {
  const { options, inputs } = result;
  const hold = options[0];
  const value = (entry, index) => entry.returns[index] - (measure === 'delta' ? hold.returns[index] : 0);
  const max = Math.max(0.0001, ...options.flatMap((entry) => inputs.scenarios.map((_, index) => Math.abs(value(entry, index)))));
  const sorted = inputs.scenarios.map((item, index) => ({ ...item, index })).sort((a, b) => option.returns[a.index] - option.returns[b.index]);
  return <div className="lab-main-chart">
    <div className="lab-chart-head"><h3>Scenario returns</h3><Segmented value={measure} onChange={setMeasure} options={measures} label="Stress matrix measure" /></div>
    <div className="lab-stress-panel">
      <div className="lab-matrix-scroll" tabIndex={0} role="region" aria-label="Scenario comparison matrix">
        <table className="lab-stress-matrix">
          <thead><tr><th scope="col">Scenario <small>Weight</small></th>{options.map((entry) => <th key={entry.id} scope="col"
            data-current={entry.id === option.id}>{ALLOCATION_LABELS[entry.id]}<small>{entry.allocation}%</small></th>)}</tr></thead>
          <tbody>{sorted.map(({ id, label, weight, index }) => <tr key={id}>
            <th scope="row">{label}<small>{weight}%</small></th>
            {options.map((entry) => {
              const outcome = value(entry, index);
              const display = measure === 'delta' ? pp(outcome) : pct(outcome);
              return <td key={entry.id}><button type="button" className={`lab-stress-cell ${tone(outcome)}`}
                aria-label={`${label}, ${ALLOCATION_LABELS[entry.id]}, ${display}`}
                aria-pressed={id === scenario.id && entry.id === option.id}
                style={{ '--intensity': `${7 + 23 * Math.abs(outcome) / max}%` }} onClick={() => select(entry.id, id)}>{display}</button></td>;
            })}
          </tr>)}</tbody>
        </table>
      </div>
      <p className="lab-axis-caption">Worst {ALLOCATION_LABELS[option.id]} outcomes first · deeper colour means a larger move from zero.</p>
    </div>
  </div>;
}

function ScenarioDetail({ result, option, scenario, index }) {
  const outcome = option.returns[index];
  const drivers = investmentStressDrivers(result.inputs, option.allocation, index);
  const max = Math.max(0.01, ...drivers.map(({ value }) => Math.abs(value)));
  return <aside className="lab-inspector" aria-label="Selected stress scenario">
    <div className="lab-inspector-head"><span className="lab-label">{ALLOCATION_LABELS[option.id]} · {option.allocation}% allocation</span>
      <span className="muted">{scenario.weight}% weight</span></div>
    <h4>{scenario.label}</h4>
    <dl className="lab-metric-list">
      <div><dt>Scenario return</dt><dd className={tone(outcome)}>{pct(outcome)}</dd></div>
      <div><dt>Scenario P/L</dt><dd>{aed.format(result.inputs.portfolioValue * outcome / 100)}</dd></div>
      <div><dt>Change vs Hold</dt><dd>{pp(outcome - result.options[0].returns[index])}</dd></div>
    </dl>
    <h5>Contribution to return</h5>
    <ul className="lab-attribution">{drivers.map(({ label, value }) => <li key={label} className={tone(value)}>
      <span>{label}</span><span className="lab-driver-track" aria-hidden="true"><i style={{ '--length': `${Math.abs(value) / max * 48}%` }} /></span><b>{pp(value)}</b>
    </li>)}</ul>
  </aside>;
}

export function AllocationRisk({ view, result, error, allocation, setAllocation, scenario, setScenario, measure, setMeasure }) {
  if (!result) return <div className="lab-invalid"><p role="alert">{error}</p><button type="button" className="ghost"
    onClick={() => document.getElementById('pl-investment')?.scrollIntoView({ block: 'start' })}>Edit in GCC investment review</button></div>;
  const option = result.options.find(({ id }) => id === allocation) ?? result.options.find(({ id }) => id === result.recommendation);
  const scenarios = result.inputs.scenarios;
  const index = scenarios.findIndex(({ id }) => id === scenario);
  const selectedIndex = index < 0 ? option.returns.indexOf(Math.min(...option.returns)) : index;
  const selected = scenarios[selectedIndex];
  return <>
    <div className="lab-allocation-summary">
      <div><span className="lab-label">Proposal</span><h3>{result.inputs.name}</h3><p>{GCC_MARKETS[result.inputs.country]} · {aed.format(result.inputs.portfolioValue)} · {result.inputs.basis}</p></div>
      <div><span className="lab-label">Model preference</span><strong>{ALLOCATION_LABELS[result.recommendation]}</strong></div>
      <button type="button" className="ghost" onClick={() => document.getElementById('pl-investment')?.scrollIntoView({ block: 'start' })}>Proposal assumptions</button>
    </div>
    <div className="lab-grid">
      {view === 'risk' ? <>
        <RiskMap result={result} option={option} select={setAllocation} />
        <OptionDetail result={result} option={option} />
      </> : <>
        <StressMatrix result={result} option={option} scenario={selected} measure={measure} setMeasure={setMeasure}
          select={(id, scenarioId) => { setAllocation(id); setScenario(scenarioId); }} />
        <ScenarioDetail result={result} option={option} scenario={selected} index={selectedIndex} />
      </>}
    </div>
  </>;
}
