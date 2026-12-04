import React, { useMemo, useState } from 'react';
import {
  GCC_MARKETS, STRESS_FACTORS, ALLOCATION_LABELS, INVESTMENT_SCHEMA, exampleInvestment, investmentInputs,
  evaluateInvestment, investmentBallot, addInvestmentBallot, orderedAssessments, investmentMinutes,
} from '../../engine/index.js';
import { Section, Card, CardHead, Pill } from './Dots.jsx';

const number = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2, minimumFractionDigits: 2 });
const aed = new Intl.NumberFormat(undefined, { style: 'currency', currency: 'AED', maximumFractionDigits: 0 });
const pct = (value) => number.format(value) + '%';
const points = (value) => `${value > 0 ? '+' : ''}${number.format(value)} pp`;
const newBallot = { member: '', role: 'member', order: 1, position: 'hold', rationale: '', challenge: '' };
const newMinute = { decision: 'hold', rationale: '', conditions: '', followUp: '', challenger: '' };
const SLEEVES = [['current', 'Existing portfolio'], ['candidate', 'Proposed investment']];

function saveJson(kind, payload) {
  const blob = new Blob([JSON.stringify({ schema: INVESTMENT_SCHEMA, kind, ...payload }, null, 2) + '\n'], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `gcc-investment-${kind}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function useInvestmentResult(input) {
  return useMemo(() => {
    try { return { result: evaluateInvestment(input) }; }
    catch (error) { return { error: error.message }; }
  }, [input]);
}

function NumberField({ label, value, change, min, max }) {
  return <label>{label}<input type="number" min={min} max={max} step="any" value={value ?? ''} onChange={(e) =>
    change(e.target.value === '' ? null : e.target.valueAsNumber)} /></label>;
}

function Position({ label, value, change, allowed = Object.keys(ALLOCATION_LABELS) }) {
  return <label>{label}<select value={value} onChange={(e) => change(e.target.value)}>
    {allowed.map((id) => <option key={id} value={id}>{ALLOCATION_LABELS[id]}</option>)}
  </select></label>;
}

const field = (source, key, value) => ({ ...source, [key]: value });

export function InvestmentReview({ state, setState, review, onExploreRisk }) {
  const { input, ballots, revealed, revisions, minute } = state;
  const { result, error: modelError } = review;
  const [ballot, setBallot] = useState(newBallot);
  const [feedback, setFeedback] = useState({ text: '', error: false });
  const [minuteFeedback, setMinuteFeedback] = useState({ text: '', error: false });
  const locked = ballots.length > 0;
  const reviewers = orderedAssessments(ballots);
  const quorum = ballots.filter((item) => item.role === 'member').length >= 2 && ballots.some((item) => item.role === 'chair');
  const note = (text, error = false) => setFeedback({ text, error });
  const changeInput = (key, value) => setState((s) => ({ ...s, input: field(s.input, key, value) }));
  const changeNested = (group, key, value) => setState((s) => ({ ...s, input: field(s.input, group, field(s.input[group], key, value)) }));
  const changeScenario = (index, key, value) => setState((s) => ({ ...s, input: field(s.input, 'scenarios', s.input.scenarios
    .map((row, rowIndex) => rowIndex === index ? field(row, key, value) : row)) }));
  const changeMinute = (key, value) => setState((s) => ({ ...s, minute: field(s.minute, key, value) }));
  const changeRevision = (name, key, value) => setState((s) => ({ ...s, revisions: field(s.revisions, name, field(
    Object.hasOwn(s.revisions, name) ? s.revisions[name] : {}, key, value)) }));
  const safely = (callback) => {
    try { callback(); }
    catch (error) { note(error.message, true); }
  };
  const importFile = async (event, kind) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      if (file.size > 128_000) throw new Error('Choose a proposal or assessment JSON under 128 KB.');
      const document = JSON.parse(await file.text());
      if (kind === 'proposal') {
        if (locked || document.schema !== INVESTMENT_SCHEMA || document.kind !== 'proposal') throw new Error('Choose a proposal export before opening assessments.');
        const inputs = investmentInputs(document.inputs);
        evaluateInvestment(inputs);
        setState((s) => !s.ballots.length ? { ...s, input: inputs } : s);
      } else {
        if (revealed || !result) throw new Error('Collect initial assessments before opening discussion.');
        const next = addInvestmentBallot(input, ballots, document);
        setState((s) => s.revealed || s.input !== input || s.ballots.length !== ballots.length ? s : { ...s, ballots: next });
      }
      note(kind === 'proposal' ? 'Proposal loaded.' : 'Independent assessment collected.');
    } catch (error) { note(error.message, true); }
  };

  return <Section id="pl-investment" n={6} title="GCC investment review"
    sub="Compare allocation sizes under one set of stresses, then collect independent assessments before discussion.">
    <div className="invest-stack">
      <Card>
        <CardHead title="Proposal assumptions" sub="One-year returns in AED. The example uses synthetic inputs, including scenario probabilities." />
        <div className="invest-tools">
          <button className="ghost" type="button" disabled={!result} onClick={() => saveJson('proposal', { inputs: result.inputs })}>Download proposal JSON</button>
          <label>Import proposal JSON<input type="file" accept=".json,application/json" disabled={locked} onChange={(event) => void importFile(event, 'proposal')} /></label>
          <button className="ghost" type="button" disabled={locked} onClick={() => { setState((s) => ({ ...s, input: exampleInvestment() })); note('Synthetic example loaded.'); }}>Load example</button>
        </div>
        <fieldset className="invest-fields" disabled={locked}>
          <div className="invest-grid">
            <label>Proposal name<input value={input.name} maxLength={100} onChange={(e) => changeInput('name', e.target.value)} /></label>
            <label>Market<select value={input.country} onChange={(e) => changeInput('country', e.target.value)}>
              {Object.entries(GCC_MARKETS).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
            </select></label>
            <label>Assumptions date<input type="date" value={input.asOf} onChange={(e) => changeInput('asOf', e.target.value)} /></label>
            <label>Assumptions source<input value={input.basis} maxLength={200} onChange={(e) => changeInput('basis', e.target.value)} /></label>
            <NumberField label="Portfolio value (AED)" value={input.portfolioValue} min={1} change={(v) => changeInput('portfolioValue', v)} />
            <NumberField label="Pilot allocation (%)" value={input.pilotPct} min={0} max={100} change={(v) => changeInput('pilotPct', v)} />
            <NumberField label="Full allocation (%)" value={input.targetPct} min={0} max={100} change={(v) => changeInput('targetPct', v)} />
          </div>
          <details><summary>Portfolio exposures and decision limits</summary>
            {SLEEVES.map(([key, title]) => <div className="invest-subsection" key={key}><h5>{title}</h5><div className="invest-grid">
              <NumberField label={`${title} base return (%)`} value={input[key].returnPct} change={(v) => changeNested(key, 'returnPct', v)} />
              <NumberField label={`${title} liquid share (%)`} value={input[key].liquidPct} change={(v) => changeNested(key, 'liquidPct', v)} />
              {key === 'current'
                ? <NumberField label="Current exposure to selected country (%)" value={input[key].countryPct} change={(v) => changeNested(key, 'countryPct', v)} />
                : <NumberField label="One-time entry cost (%)" value={input[key].entryCost} change={(v) => changeNested(key, 'entryCost', v)} />}
              {STRESS_FACTORS.map(({ id, label, unit }) => <NumberField key={id} label={`${title} / ${label} (pp per ${unit === 'bps' ? '100 bps' : '1%'})`}
                value={input[key][id]} change={(v) => changeNested(key, id, v)} />)}
            </div></div>)}
            <div className="invest-grid invest-subsection">
              {[['minLiquidity', 'Liquidity floor (%)'], ['maxCountry', 'Country concentration cap (%)'], ['maxTailLoss', 'Stressed expected shortfall limit (%)'],
                ['maxStressLoss', 'Worst stress loss limit (%)']].map(([key, label]) =>
                <NumberField key={key} label={label} value={input.limits[key]} change={(v) => changeNested('limits', key, v)} />)}
              <NumberField label="Probability shift budget (pp)" value={input.probabilityShift} change={(v) => changeInput('probabilityShift', v)} />
              <NumberField label="Tail probability (%)" value={input.tailMass} change={(v) => changeInput('tailMass', v)} />
            </div>
          </details>
          <details><summary>Scenario weights and shocks</summary>
            <p className="muted sm">Weights must total 100%. Use positive freight and funding shocks for rising costs.</p>
            <div className="invest-table" tabIndex={0} role="region" aria-label="Editable stress scenarios"><table className="market-table">
              <thead><tr><th scope="col">Scenario</th><th scope="col">Weight (%)</th>
                {STRESS_FACTORS.map(({ id, label, unit }) => <th scope="col" key={id}>{label} ({unit})</th>)}</tr></thead>
              <tbody>{input.scenarios.map((scenario, index) => <tr key={index}>
                <td><input aria-label={`Scenario ${index + 1} name`} value={scenario.label} maxLength={80}
                  onChange={(e) => changeScenario(index, 'label', e.target.value)} /></td>
                {[{ id: 'weight', label: 'weight' }, ...STRESS_FACTORS].map(({ id, label }) => <td key={id}>
                  <input aria-label={`Scenario ${index + 1} ${label}`} type="number" step="any" value={scenario[id] ?? ''}
                    onChange={(e) => changeScenario(index, id, e.target.value === '' ? null : e.target.valueAsNumber)} /></td>)}
              </tr>)}</tbody></table></div>
          </details>
        </fieldset>
        {locked && <p className="muted sm">Assumptions are locked to the collected assessments.</p>}
      </Card>

      <Card>
        <CardHead title="Allocation stress test" right={<div className="page-actions"><button className="ghost" type="button" onClick={onExploreRisk}>Explore allocation risk</button><button className="ghost" type="button" disabled={!result}
          onClick={() => saveJson('results', { inputs: result.inputs, model: { recommendation: result.recommendation, options: result.options, scenarioCorrelation: result.scenarioCorrelation, breakEvenReturnPct: result.breakEvenReturnPct } })}>Download model results</button></div>} />
        {modelError ? <p role="alert" className="neg">{modelError}</p> : <>
          <p id="investment-recommendation" role="status"><strong>Model preference · {ALLOCATION_LABELS[result.recommendation]}</strong>
            {' · '}{result.recommendation === 'hold' ? 'A new allocation needs to pass every limit and improve on Hold under stress.'
              : 'Highest stressed improvement among qualifying allocations.'}</p>
          <div className="invest-table" tabIndex={0} role="region" aria-label="Allocation comparison"><table className="market-table">
            <thead><tr>{['Choice', 'Expected return', 'Expected P/L', 'Stressed gain vs Hold', 'Stressed tail loss', 'Worst loss', 'Liquidity', 'Country exposure', 'Limits']
              .map((title) => <th key={title} scope="col">{title}</th>)}</tr></thead>
            <tbody>{result.options.map((option) => <tr key={option.id} id={`investment-option-${option.id}`}>
              <th scope="row">{ALLOCATION_LABELS[option.id]} · {option.allocation}%</th><td>{pct(option.expectedReturn)}</td><td>{aed.format(option.netProfitAed)}</td>
              <td>{points(option.robustDelta)}</td><td>{pct(option.tailLoss)}</td><td>{pct(option.worstLoss)}</td>
              <td>{pct(option.liquidity)}</td><td>{pct(option.concentration)}</td><td><Pill tone={option.eligible ? 'pos' : 'neg'}>{option.eligible ? 'Within limits' : option.breaches.join(' · ')}</Pill></td>
            </tr>)}</tbody>
          </table></div>
          <p className="muted sm">Correlation under the entered scenarios · {result.scenarioCorrelation === null ? 'Unavailable with constant returns' : number.format(result.scenarioCorrelation)}.
            {' '}Candidate base return needed to break even against Hold · {pct(result.breakEvenReturnPct)}.</p>
          <details><summary>See each scenario return</summary>
            <div className="invest-table" tabIndex={0} role="region" aria-label="Per-scenario allocation returns"><table className="market-table">
              <thead><tr><th scope="col">Scenario</th><th scope="col">Weight</th>{result.options.map((o) => <th key={o.id} scope="col">{ALLOCATION_LABELS[o.id]}</th>)}</tr></thead>
              <tbody>{result.inputs.scenarios.map((row, i) => <tr key={row.id}><th scope="row">{row.label}</th><td>{row.weight}%</td>
                {result.options.map((option) => <td key={option.id}>{pct(option.returns[i])}</td>)}</tr>)}</tbody>
            </table></div>
          </details>
        </>}
      </Card>

      <Card>
        <CardHead title="Independent assessments" sub="Each reviewer opens the same proposal, writes their view privately and gives the chair an assessment file." />
        <details><summary>Write an initial assessment</summary>
          <div className="invest-grid invest-subsection">
            <label>Member name<input value={ballot.member} maxLength={80} onChange={(e) => setBallot(field(ballot, 'member', e.target.value))} /></label>
            <label>Role<select value={ballot.role} onChange={(e) => setBallot(field(ballot, 'role', e.target.value))}>
              <option value="member">Member</option><option value="chair">Chair</option></select></label>
            <NumberField label="Speaking order (1 is newest)" value={ballot.order} min={1} max={99} change={(v) => setBallot(field(ballot, 'order', v))} />
            <Position label="Initial position" value={ballot.position} change={(v) => setBallot(field(ballot, 'position', v))} />
            <label>Rationale<textarea value={ballot.rationale} maxLength={1200} onChange={(e) => setBallot(field(ballot, 'rationale', e.target.value))} /></label>
            <label>What assumption would change your view?<textarea value={ballot.challenge} maxLength={900} onChange={(e) => setBallot(field(ballot, 'challenge', e.target.value))} /></label>
          </div>
          <button className="ghost" type="button" disabled={!result} onClick={() => safely(() => {
            saveJson('assessment', { inputs: result.inputs, ballot: investmentBallot(ballot) });
            note('Assessment downloaded.');
          })}>Download private assessment</button>
        </details>
        <div className="invest-tools">
          <label>Import assessment JSON<input type="file" accept=".json,application/json" disabled={revealed || !result} onChange={(event) => void importFile(event, 'assessment')} /></label>
          {!revealed && <button className="btn primary" type="button" disabled={!quorum} onClick={() => {
            setState((s) => ({ ...s, revealed: true })); note('Initial assessments are locked. Start with the newest member.');
          }}>Open discussion</button>}
          {locked && <button className="ghost" type="button" onClick={() => {
            setState((s) => ({ ...s, ballots: [], revealed: false, revisions: {}, minute: newMinute })); setMinuteFeedback({ text: '', error: false }); note('Assessments cleared.');
          }}>Reset assessments</button>}
        </div>
        <p className="muted sm" role="status">{ballots.length} collected · Two members and one chair are required to open discussion.</p>
        {feedback.text && <p role={feedback.error ? 'alert' : 'status'} className={feedback.error ? 'neg' : 'muted'}>{feedback.text}</p>}
        {revealed && <ol className="invest-review-list" aria-label="Speaking order">{reviewers.map((review) => {
          const revision = Object.hasOwn(revisions, review.member) ? revisions[review.member] : {};
          return <li key={review.member}><div className="invest-person"><strong>{review.member}</strong><Pill>{review.role === 'chair' ? 'Chair' : 'Member'}</Pill></div>
            <p><strong>Initial position · {ALLOCATION_LABELS[review.position]}</strong></p>
            <p>{review.rationale}</p><p className="muted">Question to test · {review.challenge}</p>
            <div className="invest-grid">
              <Position label={`${review.member} revised position`} value={revision.position ?? review.position}
                change={(v) => changeRevision(review.member, 'position', v)} />
              <label>{review.member} revision rationale<textarea value={revision.rationale ?? ''} maxLength={1200}
                onChange={(e) => changeRevision(review.member, 'rationale', e.target.value)} /></label>
            </div>
          </li>;
        })}</ol>}
      </Card>

      {revealed && result && <Card>
        <CardHead title="Committee decision" sub="Record the decision and its conditions. The minutes keep initial views, revised positions and dissent." />
        <div className="invest-grid">
          <Position label="Committee decision" value={minute.decision} change={(v) => changeMinute('decision', v)}
            allowed={result.options.filter((option) => option.id === 'hold' || (option.eligible && option.allocation > 0 && option.robustDelta > 1e-9)).map(({ id }) => id)} />
          <label>Challenge lead<select value={minute.challenger} onChange={(e) => changeMinute('challenger', e.target.value)}>
            <option value="">Choose a member</option>{reviewers.filter((r) => r.role === 'member').map((r) => <option key={r.member}>{r.member}</option>)}
          </select></label>
          <label>Follow-up date<input type="date" value={minute.followUp} onChange={(e) => changeMinute('followUp', e.target.value)} /></label>
          <label>Decision rationale<textarea value={minute.rationale} maxLength={1600} onChange={(e) => changeMinute('rationale', e.target.value)} /></label>
          <label>Review, sizing or exit conditions<textarea value={minute.conditions} maxLength={1200} onChange={(e) => changeMinute('conditions', e.target.value)} /></label>
        </div>
        <button className="btn primary" type="button" onClick={() => {
          try {
            saveJson('minutes', { ...investmentMinutes(result, ballots, { ...minute, revisions }), recordedAt: new Date().toISOString() });
            setMinuteFeedback({ text: 'Decision minutes downloaded.', error: false });
          } catch (error) { setMinuteFeedback({ text: error.message, error: true }); }
        }}>Download decision minutes</button>
        {minuteFeedback.text && <p role={minuteFeedback.error ? 'alert' : 'status'} className={minuteFeedback.error ? 'neg' : 'muted'}>{minuteFeedback.text}</p>}
      </Card>}
    </div>
  </Section>;
}

export const initialInvestmentReview = () => ({ input: exampleInvestment(), ballots: [], revealed: false, revisions: {}, minute: newMinute });
