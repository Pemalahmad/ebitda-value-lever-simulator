import React, { useEffect, useState } from 'react';
import { ALLOCATION_LABELS } from '../../engine/investment.js';
import {
  briefGaps, briefMetrics, decisionBriefMarkdown, decisionEvidenceCsv, EVIDENCE_TYPES, WORK_STATUS,
} from '../../engine/decisionBrief.js';
import { decisionOfficeData } from '../../engine/decisionOfficeData.js';
import { Card, CardHead } from './Dots.jsx';

const empty = { question: '', answer: '', sponsor: '', deadline: '', hypotheses: [], evidence: [] };
const newIssue = () => ({
  id: crypto.randomUUID(), claim: '', test: '', owner: '', due: '', impact: 2, influence: 2, status: 'open',
});
const newEvidence = (issue) => ({
  id: crypto.randomUUID(), issue, label: '', value: '', unit: '', period: '', type: 'missing', reference: '', locator: '',
});

function restore(key) {
  try {
    const saved = JSON.parse(localStorage.getItem(key));
    if (saved && ['question', 'answer', 'sponsor', 'deadline'].every((field) => typeof saved[field] === 'string')
      && Array.isArray(saved.hypotheses) && Array.isArray(saved.evidence)) return saved;
  } catch { /* The brief remains available in memory when storage is disabled. */ }
  return empty;
}

function fileDownload(filename, type, content) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function Field({ label, value, onChange, type = 'text' }) {
  return <label>{label}<input type={type} maxLength={240} value={value} onChange={(event) => onChange(event.target.value)} /></label>;
}

function Choices({ label, value, onChange, choices }) {
  return <label>{label}<select value={value} onChange={(event) => onChange(event.target.value)}>
    {Object.entries(choices).map(([id, name]) => <option value={id} key={id}>{name}</option>)}
  </select></label>;
}

export function DecisionBrief({ input, result }) {
  const storageKey = `ebitda:decision-brief:v1:${JSON.stringify([input.country, input.name, input.asOf])}`;
  return <BriefForm key={storageKey} storageKey={storageKey} result={result} proposalName={input.name} />;
}

function BriefForm({ storageKey, result, proposalName }) {
  const [brief, setBrief] = useState(() => restore(storageKey));
  const [officeExport, setOfficeExport] = useState("");
  const [exportError, setExportError] = useState("");
  const [storageFailed, setStorageFailed] = useState(false);
  useEffect(() => {
    try { localStorage.setItem(storageKey, JSON.stringify(brief)); }
    catch { setStorageFailed(true); }
  }, [brief, storageKey]);
  const metrics = briefMetrics(result);
  const gaps = briefGaps(brief, result);
  const change = (key, value) => setBrief((current) => ({ ...current, [key]: value }));
  const edit = (key, id, changes) => setBrief((current) => ({
    ...current, [key]: current[key].map((entry) => entry.id === id ? { ...entry, ...changes } : entry),
  }));
  const add = (key, entry) => setBrief((current) => ({ ...current, [key]: [...current[key], entry] }));
  const scores = { 1: 'Low', 2: 'Medium', 3: 'High' };

  async function exportOffice(kind) {
    setOfficeExport(kind);
    setExportError('');
    try {
      const data = decisionOfficeData(brief, result, proposalName);
      const blob = kind === 'pptx'
        ? await (await import('../committeePowerpoint.js')).committeePowerpoint(data)
        : await (await import('../committeeExcel.js')).committeeExcel(data);
      fileDownload(kind === 'pptx' ? 'decision-brief.pptx' : 'decision-evidence.xlsx', blob.type, blob);
    } catch {
      setExportError('The export could not be created. Try again.');
    } finally {
      setOfficeExport('');
    }
  }

  return <Card className="decision-brief" id="pl-decision-brief">
    <CardHead title="Decision brief" sub="Draft the answer, test the assumptions, and give the committee the evidence behind each figure." />
    <div className="decision-lead">
      <label>Proposed answer<textarea value={brief.answer} maxLength={500} onChange={(event) => change('answer', event.target.value)} /></label>
      <div className="decision-model">
        <span>Current model output</span>
        <strong>{result ? ALLOCATION_LABELS[result.recommendation] : 'Unavailable'}</strong>
        {result && <small>{result.inputs.basis} · {result.inputs.asOf}</small>}
      </div>
    </div>
    <div className="invest-grid">
      <Field label="Decision question" value={brief.question} onChange={(value) => change('question', value)} />
      <Field label="Decision owner" value={brief.sponsor} onChange={(value) => change('sponsor', value)} />
      <Field label="Decision due date" type="date" value={brief.deadline} onChange={(value) => change('deadline', value)} />
    </div>
    {!!metrics.length && <dl className="decision-metrics">{metrics.map((metric) => <div key={metric.id}>
      <dt>{metric.label}</dt><dd>{metric.value.toFixed(2)} {metric.unit}</dd>
    </div>)}</dl>}
    <details open>
      <summary>Hypotheses and workplan</summary>
      {[...brief.hypotheses].sort((a, b) => b.impact * b.influence - a.impact * a.influence).map((issue) => <fieldset className="decision-row" key={issue.id}>
        <legend>Priority {issue.impact * issue.influence}/9</legend>
        <div className="invest-grid">
          <Field label="Hypothesis" value={issue.claim} onChange={(claim) => edit('hypotheses', issue.id, { claim })} />
          <Field label="Analysis or test" value={issue.test} onChange={(test) => edit('hypotheses', issue.id, { test })} />
          <Field label="Workstream owner" value={issue.owner} onChange={(owner) => edit('hypotheses', issue.id, { owner })} />
          <Field label="Workstream due date" type="date" value={issue.due} onChange={(due) => edit('hypotheses', issue.id, { due })} />
          <Choices label="Impact" value={issue.impact} choices={scores} onChange={(impact) => edit('hypotheses', issue.id, { impact: Number(impact) })} />
          <Choices label="Ability to influence" value={issue.influence} choices={scores} onChange={(influence) => edit('hypotheses', issue.id, { influence: Number(influence) })} />
          <Choices label="Finding" value={issue.status} choices={WORK_STATUS} onChange={(status) => edit('hypotheses', issue.id, { status })} />
        </div>
        <button type="button" className="ghost" onClick={() => setBrief((current) => ({
          ...current, hypotheses: current.hypotheses.filter(({ id }) => id !== issue.id),
          evidence: current.evidence.map((entry) => entry.issue === issue.id ? { ...entry, issue: '' } : entry),
        }))}>Remove hypothesis</button>
      </fieldset>)}
      <button type="button" className="ghost" onClick={() => add('hypotheses', newIssue())}>Add hypothesis</button>
    </details>
    <details>
      <summary>Evidence register ({brief.evidence.length})</summary>
      {brief.evidence.map((entry) => <fieldset className="decision-row" key={entry.id}>
        <legend>{entry.label || 'New evidence'}</legend>
        <div className="invest-grid">
          <Choices label="Supports hypothesis" value={entry.issue} choices={Object.fromEntries([
            ['', 'Unassigned'], ...brief.hypotheses.map((issue, index) => [issue.id, issue.claim || `Hypothesis ${index + 1}`]),
          ])} onChange={(issue) => edit('evidence', entry.id, { issue })} />
          <Choices label="Evidence type" value={entry.type} choices={EVIDENCE_TYPES} onChange={(type) => edit('evidence', entry.id, { type })} />
          {Object.entries({ label: 'Figure or fact', value: 'Value', unit: 'Unit', period: 'Period', reference: 'Source URL or document', locator: 'Page, table or excerpt' })
            .map(([key, label]) => <Field key={key} label={label} value={entry[key]} onChange={(value) => edit('evidence', entry.id, { [key]: value })} />)}
        </div>
        <button type="button" className="ghost" onClick={() => setBrief((current) => ({
          ...current, evidence: current.evidence.filter(({ id }) => id !== entry.id),
        }))}>Remove evidence</button>
      </fieldset>)}
      <button type="button" className="ghost" onClick={() => add('evidence', newEvidence(brief.hypotheses[0]?.id ?? ''))}>Add evidence</button>
    </details>
    <details>
      <summary>{gaps.length ? `${gaps.length} open items` : 'Brief checks complete'}</summary>
      {gaps.length ? <ul>{gaps.map((gap, index) => <li key={index}>{gap}</li>)}</ul>
        : <p>Required fields and evidence references are present. Review them before sharing.</p>}
    </details>
    <div className="invest-tools">
      <button type="button" className="ghost" disabled={Boolean(officeExport)} onClick={() => void exportOffice('pptx')}>
        {officeExport === 'pptx' ? 'Creating PowerPoint…' : 'Download committee PowerPoint'}
      </button>
      <button type="button" className="ghost" disabled={Boolean(officeExport)} onClick={() => void exportOffice('xlsx')}>
        {officeExport === 'xlsx' ? 'Creating Excel…' : 'Download evidence workbook'}
      </button>
      <button type="button" className="ghost" onClick={() => fileDownload('decision-brief.md', 'text/markdown;charset=utf-8', decisionBriefMarkdown(brief, result, proposalName))}>Download brief</button>
      <button type="button" className="ghost" onClick={() => fileDownload('decision-evidence.csv', 'text/csv;charset=utf-8', decisionEvidenceCsv(brief, result))}>Download evidence CSV</button>
    </div>
    {exportError && <p role="alert">{exportError}</p>}
    {storageFailed && <p role="status">Browser storage is unavailable. Download the brief to keep a copy.</p>}
  </Card>;
}
