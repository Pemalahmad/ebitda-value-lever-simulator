import React, { useEffect, useState } from 'react';
import { decisionOfficeData } from '../../engine/decisionOfficeData.js';
import { readDecisionBrief } from '../decisionBriefStorage.js';
import { caseBriefRequest } from '../sharedCaseClient.js';
import { downloadBriefFile } from '../sharedBrief.js';
import { DecisionBriefComparison } from './DecisionBriefComparison.jsx';
import { Card, CardHead } from './Dots.jsx';

export function SharedDecisionBrief({ item, session, close, requestedVersion, latestVersion, chooseVersion, revise, loadDraft }) {
  const [snapshot, setSnapshot] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [revisionNote, setRevisionNote] = useState('');
  const [status, setStatus] = useState('');
  const [comparing, setComparing] = useState(false);
  const version = requestedVersion ?? latestVersion;
  const visible = snapshot?.version === version ? snapshot : null;
  useEffect(() => {
    const controller = new AbortController();
    caseBriefRequest(session, 'open', { id: item.id, version }, controller.signal).then((response) => {
      if (!controller.signal.aborted) setSnapshot({ ...response, brief: readDecisionBrief(response.brief) });
    }).catch((failure) => { if (!controller.signal.aborted) setError(failure.message); });
    return () => controller.abort();
  }, [session, item.id, version, latestVersion]);

  async function exportFile(kind) {
    setBusy(kind);
    setError('');
    try {
      const { file } = await caseBriefRequest(session, kind, { id: item.id, version });
      downloadBriefFile(kind, file, version);
    } catch (failure) { setError(failure.message); }
    finally { setBusy(''); }
  }

  async function publishRevision(event) {
    event.preventDefault();
    setBusy('revision');
    setError('');
    setStatus('');
    try {
      const published = await revise(version, revisionNote);
      setRevisionNote('');
      setStatus(`Version ${published} published. Committee members were notified in their inbox.`);
    } catch (failure) { setError(failure.message); }
    finally { setBusy(''); }
  }

  const data = visible && decisionOfficeData(visible.brief, { ...item.stress, inputs: item.assumptions.investment }, item.name);
  return <Card className="decision-brief shared-decision-brief" id="pl-shared-brief" aria-label="Saved Decision Brief">
    <CardHead title={`Decision Brief · ${item.name}`} sub={visible
      ? `Version ${version} · Published ${visible.savedAt.slice(0, 10)}` : undefined}
      right={<button className="ghost" type="button" onClick={close}>Close brief</button>} />
    {snapshot && <label className="brief-version-picker">Brief version
      <select value={version} disabled={Boolean(busy)} onChange={(event) => {
        setError('');
        setStatus('');
        chooseVersion(Number(event.target.value));
      }}>{snapshot.versions.map((entry) => <option key={entry.version} value={entry.version}>
        Version {entry.version}{entry.version === latestVersion ? ' · Latest' : ''} · {entry.savedAt.slice(0, 10)}
      </option>)}</select>
    </label>}
    {snapshot?.versions.length > 1 && <button className="ghost" type="button" aria-expanded={comparing}
      onClick={() => setComparing((open) => !open)}>Compare versions</button>}
    {comparing && snapshot?.versions.length > 1 && <DecisionBriefComparison item={item} session={session} versions={snapshot.versions} />}
    {!data && !error && <p role="status">Loading saved brief…</p>}
    {data && <>
      {visible.note && <p className="brief-text"><strong>Revision note</strong> · {visible.note}</p>}
      <h5>Proposed answer</h5>
      <p className="brief-text">{data.answer || 'Open'}</p>
      <dl className="decision-metrics">
        <div><dt>Decision question</dt><dd className="brief-text">{data.question || 'Open'}</dd></div>
        <div><dt>Decision owner</dt><dd className="brief-text">{data.sponsor || 'Open'}</dd></div>
        <div><dt>Decision due date</dt><dd>{data.deadline || 'Open'}</dd></div>
        <div><dt>Model preference</dt><dd>{data.recommendation || 'Unavailable'}</dd></div>
      </dl>
      <div className="invest-tools">
        <button className="ghost" type="button" disabled={Boolean(busy)} onClick={() => void exportFile('powerpoint')}>
          {busy === 'powerpoint' ? 'Downloading PowerPoint…' : 'Download saved PowerPoint'}
        </button>
        <button className="ghost" type="button" disabled={Boolean(busy)} onClick={() => void exportFile('workbook')}>
          {busy === 'workbook' ? 'Downloading workbook…' : 'Download saved evidence workbook'}
        </button>
      </div>
      {revise && <details>
        <summary>Prepare or publish a revision</summary>
        <p>Load a saved version into the working draft, edit it in GCC Investment Review, then publish it from the latest version of this case.</p>
        <button type="button" className="ghost" disabled={Boolean(busy)} onClick={() => {
          try {
            setError('');
            if (loadDraft(visible.brief)) setStatus(`Version ${version} loaded into the working draft.`);
          } catch (failure) { setError(failure.message); }
        }}>Use version as working draft</button>
        {version === latestVersion && <form onSubmit={publishRevision} className="committee-setup">
          <label>Revision note (optional)<input value={revisionNote} maxLength={300}
            onChange={(event) => setRevisionNote(event.target.value)} /></label>
          <button type="submit" className="btn primary" disabled={Boolean(busy)}>
            {busy === 'revision' ? 'Publishing revision…' : 'Publish revised brief'}
          </button>
        </form>}
      </details>}
      <details open>
        <summary>Evidence register</summary>
        <div className="case-table-scroll" tabIndex={0} role="region" aria-label="Saved figure sources">
          <table className="case-table">
            <thead><tr>{['Figure', 'Value', 'Period', 'Source', 'Method or location'].map((label) => <th scope="col" key={label}>{label}</th>)}</tr></thead>
            <tbody>{data.figures.map((row) => <tr key={row.id}>
              <th scope="row">{row.id} · {row.label}</th><td>{row.value} {row.unit}</td><td>{row.period}</td><td>{row.source}</td><td>{row.locator}</td>
            </tr>)}</tbody>
          </table>
        </div>
      </details>
      {data.actions.length > 0 && <details><summary>Workplan</summary><ul>
        {data.actions.map((action, index) => <li key={index} className="brief-text">
          {action.hypothesis || 'Hypothesis pending'} · {action.test || 'Test pending'} · {action.owner || 'Owner pending'} · {action.due || 'Due date pending'} · {action.status}
        </li>)}
      </ul></details>}
      {(data.gaps.length > 0 || data.evidenceGaps.length > 0) && <details><summary>Open items</summary><ul>
        {data.gaps.map((gap, index) => <li key={index}>{gap}</li>)}
        {data.evidenceGaps.map(([label, , need], index) => <li key={`evidence-${index}`}>{label} · {need}</li>)}
      </ul></details>}
    </>}
    {status && <p role="status">{status}</p>}
    {error && <p role="alert" className="neg">{error}</p>}
  </Card>;
}
