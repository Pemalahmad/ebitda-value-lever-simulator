import React, { useEffect, useState } from 'react';
import { compareDecisionBriefVersions, EVIDENCE_FIELDS } from '../../engine/decisionBriefComparison.js';
import { readDecisionBrief } from '../decisionBriefStorage.js';
import { caseBriefRequest } from '../sharedCaseClient.js';

const formatDelta = new Intl.NumberFormat(undefined, { signDisplay: 'always', maximumFractionDigits: 6 });
const versionLabel = (version) => `Version ${version.version} · ${version.savedAt.slice(0, 10)}`;

function CompareTable({ label, versions, children }) {
  return <table className="brief-compare-table">
    <caption>{label}</caption>
    <thead><tr><th scope="col">Item</th>{versions.map((version, index) => <th scope="col" key={index}>{versionLabel(version)}</th>)}</tr></thead>
    <tbody>{children}</tbody>
  </table>;
}

function Change({ status }) {
  return <small className="brief-change-label">{status}</small>;
}

function EvidenceCell({ row, changed }) {
  if (!row) return <span className="muted">Absent</span>;
  const values = {
    label: row.label, value: row.complete ? String(row.value) : 'Withheld pending source', unit: row.unit,
    period: row.period, source: row.source, location: row.location, type: row.type, hypothesis: row.hypothesis,
    complete: row.complete ? 'Reference present' : 'Evidence needed',
  };
  return <dl>{Object.entries(values).filter(([key, value]) => value || changed.includes(key)).map(([key, value]) => <div key={key}>
    <dt>{EVIDENCE_FIELDS[key]}</dt>
    <dd>{changed.includes(key) ? <mark>{value || 'Open'}</mark> : value}</dd>
  </div>)}</dl>;
}

export function DecisionBriefComparison({ item, session, versions }) {
  const [left, setLeft] = useState(versions[1].version);
  const [right, setRight] = useState(versions[0].version);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [includeUnchanged, setIncludeUnchanged] = useState(false);
  const [retry, setRetry] = useState(0);
  const pair = `${left}:${right}`;
  const active = result?.pair === pair ? result : null;
  const comparison = active && compareDecisionBriefVersions(active.versions[0].brief, active.versions[1].brief,
    { ...item.stress, inputs: item.assumptions.investment }, item.name);
  useEffect(() => {
    if (left === right) return undefined;
    const controller = new AbortController();
    const fetchVersion = (version) => caseBriefRequest(session, 'open', { id: item.id, version }, controller.signal)
      .then((payload) => {
        if (payload.version !== version) throw new Error('Could not load this version.');
        return { ...payload, brief: readDecisionBrief(payload.brief) };
      });
    Promise.all([fetchVersion(left), fetchVersion(right)]).then(([before, after]) => {
      if (controller.signal.aborted) return;
      setResult({ pair, versions: [before, after] });
    }).catch((failure) => { if (!controller.signal.aborted) setError(failure.message); });
    return () => controller.abort();
  }, [session, item.id, pair, left, right, retry]);

  function pick(setVersion, value) {
    setError('');
    setVersion(Number(value));
  }

  const visibleEvidence = comparison?.evidence.filter((row) => includeUnchanged || row.status !== 'Unchanged') ?? [];
  return <section className="brief-version-comparison" aria-label="Compare Decision Brief versions">
    <div className="brief-compare-controls">
      <label>Left version<select value={left} onChange={(event) => pick(setLeft, event.target.value)}>
        {versions.map((version) => <option value={version.version} key={version.version}>{versionLabel(version)}</option>)}
      </select></label>
      <label>Right version<select value={right} onChange={(event) => pick(setRight, event.target.value)}>
        {versions.map((version) => <option value={version.version} key={version.version}>{versionLabel(version)}</option>)}
      </select></label>
    </div>
    {left === right ? <p role="status">Choose two different versions.</p> : error ? <div>
      <p role="alert" className="neg">{error}</p>
      <button className="ghost" type="button" onClick={() => { setError(''); setRetry((count) => count + 1); }}>Retry comparison</button>
    </div> : !active ? <p role="status">Loading versions…</p> : <>
      <CompareTable label="Recommendation" versions={active.versions}>
        {comparison.recommendation.map((row) => <tr key={row.label} data-change={row.status}>
          <th scope="row">{row.label}<Change status={row.status} /></th>
          <td>{row.before || 'Open'}</td><td>{row.after || 'Open'}</td>
        </tr>)}
      </CompareTable>
      <details>
        <summary>Saved case model figures · {comparison.model.filter((row) => row.status !== 'Unchanged').length} changed</summary>
        <p>The case model is saved with the case. A brief revision can change the written recommendation or evidence.</p>
        <CompareTable label="Model figures" versions={active.versions}>
          {comparison.model.map((row) => <tr key={row.key} data-change={row.status}>
            <th scope="row">{row.label}<Change status={row.status} /></th>
            {[row.before, row.after].map((figure, index) => <td key={index}>{figure
              ? <>{figure.value.toFixed(2)} {figure.unit}<small>{figure.source} · {figure.period}</small></> : 'Absent'}</td>)}
          </tr>)}
        </CompareTable>
      </details>
      <label className="brief-show-unchanged"><input type="checkbox" checked={includeUnchanged}
        onChange={(event) => setIncludeUnchanged(event.target.checked)} /> Include unchanged evidence</label>
      {visibleEvidence.length > 0 ? <CompareTable label="Evidence figures and sources" versions={active.versions}>
        {visibleEvidence.map((row) => <tr key={row.id} data-change={row.status}>
          <th scope="row">{row.after?.label || row.before?.label || 'Unnamed evidence'}<Change status={row.status} />
            {row.delta !== null && <small>{formatDelta.format(row.delta)} {row.after.unit}</small>}</th>
          <td><EvidenceCell row={row.before} changed={row.changed} /></td>
          <td><EvidenceCell row={row.after} changed={row.changed} /></td>
        </tr>)}
      </CompareTable> : <p>{comparison.evidence.length ? 'No evidence figures or sources changed.' : 'There is no evidence in either version.'}</p>}
    </>}
  </section>;
}
