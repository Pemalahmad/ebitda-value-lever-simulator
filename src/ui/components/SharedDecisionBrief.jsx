import React, { useEffect, useState } from 'react';
import { decisionOfficeData } from '../../engine/decisionOfficeData.js';
import { readDecisionBrief } from '../decisionBriefStorage.js';
import { caseBriefRequest } from '../sharedCaseClient.js';
import { downloadBriefFile } from '../sharedBrief.js';
import { Card, CardHead } from './Dots.jsx';

export function SharedDecisionBrief({ item, session, close }) {
  const [snapshot, setSnapshot] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    caseBriefRequest(session, 'open', { id: item.id }, controller.signal).then((response) => {
      if (!controller.signal.aborted) setSnapshot({ ...response, brief: readDecisionBrief(response.brief) });
    }).catch((failure) => { if (!controller.signal.aborted) setError(failure.message); });
    return () => controller.abort();
  }, [session, item.id]);

  async function exportFile(kind) {
    setBusy(kind);
    setError('');
    try {
      const { file } = await caseBriefRequest(session, kind, { id: item.id });
      downloadBriefFile(kind, file);
    } catch (failure) { setError(failure.message); }
    finally { setBusy(''); }
  }

  const data = snapshot && decisionOfficeData(snapshot.brief, { ...item.stress, inputs: item.assumptions.investment }, item.name);
  return <Card className="decision-brief shared-decision-brief" id="pl-shared-brief" aria-label="Saved Decision Brief">
    <CardHead title={`Decision Brief · ${item.name}`} sub={snapshot
      ? `Saved ${snapshot.savedAt.slice(0, 10)} · Committee case snapshot` : undefined}
      right={<button className="ghost" type="button" onClick={close}>Close brief</button>} />
    {!data && !error && <p role="status">Loading saved brief…</p>}
    {data && <>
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
    {error && <p role="alert" className="neg">{error}</p>}
  </Card>;
}
