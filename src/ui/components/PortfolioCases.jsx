import React, { useEffect, useState } from 'react';
import { version } from '../../../package.json';
import { ALLOCATION_LABELS, GCC_MARKETS, capturePortfolioCase, comparePortfolioCases, fmt } from '../../engine/index.js';
import { loadPortfolioCases, observePortfolioCases, removePortfolioCase, savePortfolioCase } from '../caseStorage.js';
import { caseCommitteeReport, caseComparisonJson, caseComparisonRows, casePercent } from '../caseReport.js';
import { Pill } from './Dots.jsx';

function download(filename, type, content) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function ComparisonTable({ label, comparison, rows, withContext = false }) {
  return <div className="case-table-scroll" role="region" aria-label={label} tabIndex={0}>
    <table className="case-table">
      <thead><tr><th scope="col">Measure</th>{comparison.columns.map(({ item }) => <th key={item.id} scope="col">
        {item.name}{withContext && <small>{GCC_MARKETS[item.assumptions.investment.country]} · {item.assumptions.investment.asOf}</small>}
      </th>)}</tr></thead>
      <tbody>{rows.map(({ label, values }, index) => <tr key={index}><th scope="row">{label}</th>
        {values.map((value, column) => <td key={comparison.columns[column].item.id}>{value}</td>)}
      </tr>)}</tbody>
    </table>
  </div>;
}

export function PortfolioCases({ draft, portfolio, review, canLoad, onLoad }) {
  const [cases, setCases] = useState(loadPortfolioCases);
  const [name, setName] = useState('');
  const [excluded, setExcluded] = useState([]);
  const [baseline, setBaseline] = useState(null);
  const [allocation, setAllocation] = useState('preferred');
  const [message, setMessage] = useState(null);
  const [pendingDelete, setPendingDelete] = useState(null);
  useEffect(() => observePortfolioCases(setCases), []);

  const selected = cases.filter(({ id }) => !excluded.includes(id));
  const comparison = comparePortfolioCases(selected, baseline, allocation);
  const report = (type) => {
    const exportedAt = new Date().toISOString();
    const filename = `portfolio-committee-${exportedAt.slice(0, 10)}`;
    if (type === 'html') download(`${filename}.html`, 'text/html;charset=utf-8', caseCommitteeReport(comparison, exportedAt));
    else download(`${filename}.json`, 'application/json', JSON.stringify(caseComparisonJson(comparison, exportedAt), null, 2) + '\n');
  };
  const save = (event) => {
    event.preventDefault();
    try {
      const item = capturePortfolioCase({ ...draft, id: crypto.randomUUID(), name, savedAt: new Date().toISOString(), modelVersion: version });
      try { savePortfolioCase(item); }
      catch { throw new Error('The browser could not save this case. Check available site storage and try again.'); }
      setCases(loadPortfolioCases());
      setName('');
      setMessage({ text: `Saved ${item.name}.` });
    } catch (error) {
      setMessage({ text: error.message, error: true });
    }
  };
  const remove = (item) => {
    try {
      removePortfolioCase(item.id);
      setCases(loadPortfolioCases());
      setExcluded((current) => current.filter((id) => id !== item.id));
      if (baseline === item.id) setBaseline(null);
      setPendingDelete(null);
      setMessage({ text: `Deleted ${item.name}.` });
    } catch {
      setMessage({ text: 'The browser could not delete this case.', error: true });
    }
  };
  const load = (item) => {
    try {
      onLoad(item);
      setMessage({ text: `Loaded ${item.name} into the working case.` });
    } catch (error) {
      setMessage({ text: error.message, error: true });
    }
  };

  return <div className="case-workspace">
    <div className="case-capture">
      <div>
        <h3>Save the working case</h3>
        <p>{fmt.money(portfolio.total)} portfolio value · {fmt.money(portfolio.cash, { sign: true })} net cash from plays
          {review.result && ` · ${ALLOCATION_LABELS[review.result.recommendation]} model preference`}</p>
      </div>
      <form onSubmit={save}>
        <label>Case name<input value={name} maxLength={80} required onChange={(event) => setName(event.target.value)} placeholder="e.g. Capital recycling" /></label>
        <button type="submit" className="btn primary" disabled={!review.result || !name.trim()}>Save case</button>
      </form>
      {!review.result && <p className="neg">{review.error} <button className="lab-text-button" type="button"
        onClick={() => document.getElementById('pl-investment')?.scrollIntoView({ block: 'start' })}>Open GCC proposal</button></p>}
      {message && <p role={message.error ? 'alert' : 'status'} className={message.error ? 'neg' : ''}>{message.text}</p>}
    </div>

    <div className="case-library">
      <header><h3>Saved cases</h3><span>{selected.length} of {cases.length} selected · Stored in this browser</span></header>
      {!cases.length ? <p>Save your first case, change the assumptions, then save another to compare.</p> : <>
        {!canLoad && <p className="muted">The current proposal is locked to collected assessments. You can still compare and export saved cases.</p>}
        <ul aria-label="Saved portfolio cases">{cases.map((item) => <li key={item.id}>
          <label className="case-library-choice">
            <input type="checkbox" checked={!excluded.includes(item.id)} aria-label={`Compare ${item.name}`}
              onChange={(event) => {
                const checked = event.target.checked;
                setExcluded((current) => checked ? current.filter((id) => id !== item.id) : [...current, item.id]);
              }} />
            <span><strong>{item.name}</strong><small>Saved {item.savedAt.slice(0, 10)} · Model v{item.modelVersion}</small></span>
          </label>
          <div className="case-library-actions">
            {comparison.baselineId === item.id && <Pill>Baseline</Pill>}
            <button type="button" className="ghost sm" disabled={!canLoad} aria-label={`Load ${item.name} into the Lab`} onClick={() => load(item)}>Load into Lab</button>
            {pendingDelete === item.id ? <>
              <button type="button" className="ghost sm neg" onClick={() => remove(item)}>Confirm delete</button>
              <button type="button" className="ghost sm" onClick={() => setPendingDelete(null)}>Cancel</button>
            </> : <button type="button" className="ghost sm" aria-label={`Delete ${item.name}`} onClick={() => setPendingDelete(item.id)}>Delete</button>}
          </div>
        </li>)}</ul>
      </>}
    </div>

    {selected.length ? <div className="case-comparison">
      <header className="case-comparison-head"><div><h3>Case comparison</h3><p>One-year allocation stress uses the GCC proposal saved with each case.</p></div>
        <div className="case-comparison-controls">
          <label>Baseline case<select value={comparison.baselineId} onChange={(event) => setBaseline(event.target.value)}>
            {selected.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
          </select></label>
          <label>Stress allocation<select value={allocation} onChange={(event) => setAllocation(event.target.value)}>
            <option value="preferred">Model preference</option>
            {Object.entries(ALLOCATION_LABELS).map(([id, label]) => <option key={id} value={id}>{label} in every case</option>)}
          </select></label>
        </div>
      </header>
      <ComparisonTable label="Value, cash and allocation comparison" comparison={comparison} rows={caseComparisonRows(comparison)} withContext />
      <details className="case-scenarios">
        <summary>Scenario returns</summary>
        {comparison.sharedScenarios
          ? <ComparisonTable label="Returns by shared scenario" comparison={comparison} rows={comparison.sharedScenarios.map(({ label, weight, returns }) => ({
            label: `${label} · ${weight}%`, values: returns.map(casePercent),
          }))} />
          : <><p className="muted">Scenario weights, names or shocks differ between the selected cases. Review each case’s results below.</p>
            <div className="case-scenario-grid">{comparison.columns.map(({ item, option, scenarios }) => <div key={item.id}>
              <h4>{item.name} · {ALLOCATION_LABELS[option.id]}</h4>
              <dl className="lab-metric-list">{scenarios.map(({ id, label, weight, returnPct }) => <div key={id}>
                <dt>{label} · {weight}% weight</dt><dd>{casePercent(returnPct)}</dd>
              </div>)}</dl>
            </div>)}</div></>}
      </details>
      <div className="case-export">
        <button type="button" className="btn primary" onClick={() => report('html')}>Export committee report</button>
        <button type="button" className="ghost" onClick={() => report('json')}>Download comparison JSON</button>
        <span>Report includes selected cases, their assumptions and scenario results.</span>
      </div>
    </div> : cases.length > 0 && <p className="case-empty">Select saved cases to compare and export them.</p>}
  </div>;
}
