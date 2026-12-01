import React, { lazy, Suspense, useState } from 'react';
import { fmt } from '../../engine/index.js';
import { Card, KpiStrip, Segmented } from './Dots.jsx';
import { AllocationRisk } from './AllocationRisk.jsx';
import { PortfolioCases } from './PortfolioCases.jsx';

const QuantLab = lazy(() => import('./QuantLab.jsx'));

const { money } = fmt;
const signed = (value) => money(value, { sign: true });
const tone = (value) => value > 0 ? 'pos' : value < 0 ? 'neg' : '';
const VIEWS = [['impact', 'Live impact'], ['risk', 'Allocation risk'], ['stress', 'Stress matrix'], ['cases', 'Saved cases'], ['quant', 'Quant Lab']];
const VALUE_VIEWS = [['plays', 'EV & cash by play'], ['bridge', 'Value bridge']];

const axisNumber = new Intl.NumberFormat('en', { maximumFractionDigits: 2 });
const axisFormat = (value) => axisNumber.format(value / 1_000);

function PlayImpact({ rows, selected, setSelected, onToggle }) {
  const values = rows.flatMap(({ result }) => [result.value, result.cash]);
  const range = Math.max(1, ...values.map(Math.abs));
  const step = 10 ** Math.floor(Math.log10(range));
  const bound = Math.ceil(range / step) * step;
  const mark = (value) => 50 + 50 * value / bound;
  return <div className="lab-play-chart">
    <div className="lab-chart-key"><span><i className="lab-key-value" />Enterprise value impact</span><span><i className="lab-key-cash" />Net cash impact</span></div>
    <ul aria-label="Potential enterprise value and cash by play" className="lab-play-rows">
      {rows.map(({ play, result, enabled }) => <li key={play.id} data-current={selected === play.id}>
        <button type="button" className="lab-row-pick" aria-pressed={selected === play.id}
          aria-label={`Inspect ${play.title}, enterprise value ${signed(result.value)}, net cash ${signed(result.cash)}`}
          onClick={() => setSelected(play.id)}>
          <span className="lab-row-label" title={play.title}>{play.title}</span>
          <span className="lab-play-track" aria-hidden="true">
            <i className="lab-value-line" style={{ '--start': `${Math.min(50, mark(result.value))}%`, '--length': `${Math.abs(mark(result.value) - 50)}%` }} />
            <i className="lab-value-marker" style={{ '--at': `${mark(result.value)}%` }} />
            <i className="lab-cash-marker" style={{ '--at': `${mark(result.cash)}%` }} />
          </span>
        </button>
        <button type="button" className="switch lab-play-switch" aria-label={`Toggle ${play.title} in live impact`}
          aria-pressed={enabled} onClick={() => { setSelected(play.id); onToggle(play.id); }}><span /></button>
      </li>)}
    </ul>
    <div className="lab-axis lab-play-axis" aria-hidden="true">
      <span /><div><span>−{axisFormat(bound)}</span><span>0</span><span>+{axisFormat(bound)}</span></div><span />
    </div>
    <p className="lab-axis-caption">AED bn · switch on a play to include it in the totals</p>
  </div>;
}

export function ValueBridge({ portfolio }) {
  let running = portfolio.baseEv;
  const drivers = [
    ...portfolio.rows.filter((row) => row.uplift !== 0)
      .map((row) => ({ id: row.id, label: row.name, value: row.uplift })),
    ...portfolio.activePlays.map(({ play, result }) => ({ id: play.id, label: play.title, value: result.value })),
  ].map((item) => {
    const start = running;
    running += item.value;
    return { ...item, start, end: running };
  });
  const levels = [portfolio.baseEv, ...drivers.map((item) => item.end), portfolio.total];
  const floor = Math.min(...levels);
  const ceiling = Math.max(...levels);
  const pad = Math.max((ceiling - floor) * 0.08, 10);
  const min = Math.floor((floor - pad) / 100) * 100;
  const max = Math.ceil((ceiling + pad) / 100) * 100;
  const scale = (value) => (value - min) / (max - min) * 100;
  const rows = [
    { id: 'baseline', label: 'Baseline portfolio EV', end: portfolio.baseEv, start: min },
    ...drivers,
    { id: 'total', label: 'Scenario portfolio EV', end: portfolio.total, start: min },
  ];

  return <div className="lab-bridge">
    <p className="lab-axis-caption">Cumulative enterprise value · AED bn · axis starts at {axisFormat(min)}</p>
    <ol aria-label="Enterprise value bridge">
      {rows.map(({ id, label, start, end, value }) => <li key={id} className={value === undefined ? 'lab-bridge-total' : tone(value)}>
        <span>{label}</span>
        <span className="lab-bridge-track" aria-hidden="true"><i style={{ '--start': `${scale(Math.min(start, end))}%`, '--length': `${Math.abs(scale(end) - scale(start))}%` }} /></span>
        <b>{value === undefined ? money(end) : signed(value)}</b>
      </li>)}
    </ol>
    <div className="lab-axis lab-bridge-axis" aria-hidden="true">
      <span /><div><span>{axisFormat(min)}</span><span>{axisFormat(max)}</span></div><span />
    </div>
    {!drivers.length && <p className="lab-axis-caption">Turn on a play or change a business lever to add a driver to the bridge.</p>}
  </div>;
}

function PlayDetail({ row, onToggle }) {
  const { play, result, enabled } = row;
  const openAssumptions = () => {
    const card = document.getElementById(`pl-play-${play.id}`);
    const setup = card.querySelector('.play-setup');
    setup.open = true;
    card.scrollIntoView({ block: 'start' });
    setup.querySelector('summary').focus({ preventScroll: true });
  };
  return <aside className="lab-inspector" aria-label="Selected portfolio play">
    <div className="lab-inspector-head"><span className="lab-label">{play.archetype}</span><span className={enabled ? 'pos' : 'muted'}>{enabled ? 'Included' : 'Excluded'}</span></div>
    <h4>{play.title}</h4>
    <p>{play.summary}</p>
    <dl className="lab-metric-list">
      <div><dt>Enterprise value impact</dt><dd className={tone(result.value)}>{signed(result.value)}</dd></div>
      <div><dt>Net cash impact</dt><dd className={tone(result.cash)}>{signed(result.cash)}</dd></div>
    </dl>
    <dl className="lab-metric-list lab-ledger">
      {result.lines.map(({ label, value }) => <div key={label}><dt>{label}</dt><dd>{signed(value)}</dd></div>)}
    </dl>
    {result.risks.length > 0 && <p className="lab-risk-note">{result.risks[0]}</p>}
    <div className="lab-inspector-actions">
      <button className="ghost" type="button" onClick={() => onToggle(play.id)}>{enabled ? 'Exclude from case' : 'Include in case'}</button>
      <button className="ghost" type="button" onClick={openAssumptions}>Tune play assumptions</button>
    </div>
  </aside>;
}

export function PortfolioLab({ view, setView, portfolio, onToggle, review, reference, setReference, caseDraft, canLoadCase, onLoadCase, caseInvitation, clearInvitation }) {
  const [valueView, setValueView] = useState('plays');
  const [selected, setSelected] = useState(portfolio.playRows[0].play.id);
  const [allocation, setAllocation] = useState(null);
  const [scenario, setScenario] = useState(null);
  const [stressMeasure, setStressMeasure] = useState('returns');
  const rows = portfolio.playRows;
  const detail = rows.find(({ play }) => play.id === selected);
  const valuation = view === 'impact';
  return <section id="pl-impact" className="doc-section" aria-label="Portfolio Lab analysis">
    <Card className="impact-board">
      <div className="lab-toolbar">
        <Segmented value={view} onChange={setView} options={VIEWS} label="Portfolio Lab views" />
        {view !== 'quant' && <span className="lab-label">{valuation ? 'Illustrative operating models · AED' : view === 'cases' ? 'Valuation and allocation' : 'GCC allocation · one-year model'}</span>}
      </div>
      {valuation ? <>
        <div className="lab-value-summary">
          <KpiStrip items={[
            { id: 'total', label: 'Portfolio value', value: money(portfolio.total), sub: `Before plays ${money(portfolio.baseEv + portfolio.operating)}` },
            { id: 'plays', label: 'Value from plays', value: signed(portfolio.playValue), sub: `${portfolio.activePlays.length} of ${rows.length} included`, color: 'var(--gold)' },
            { id: 'cash', label: 'Net cash from plays', value: signed(portfolio.cash), color: portfolio.cash < 0 ? 'var(--neg)' : 'var(--pos)' },
          ]} />
          <div className="lab-reference">
            {reference ? <><span className="lab-label">Against pinned case</span>
              <b className={tone(portfolio.total - reference.total)}>{signed(portfolio.total - reference.total)} EV</b>
              <small>{signed(portfolio.cash - reference.cash)} cash · {money(reference.total)} reference EV</small>
              <button className="lab-text-button" type="button" onClick={() => setReference(null)}>Clear reference</button></>
              : <><button className="ghost" type="button" onClick={() => setReference({ total: portfolio.total, cash: portfolio.cash })}>Pin case for comparison</button>
                <small>Compare later changes against this case.</small></>}
          </div>
        </div>
        <div className="lab-grid">
          <div className="lab-main-chart">
            <div className="lab-chart-head"><h3>Value drivers</h3><Segmented value={valueView} onChange={setValueView} options={VALUE_VIEWS} label="Value driver charts" /></div>
            {valueView === 'plays'
              ? <PlayImpact rows={rows} selected={selected} setSelected={setSelected} onToggle={onToggle} />
              : <ValueBridge portfolio={portfolio} />}
          </div>
          <PlayDetail row={detail} onToggle={onToggle} />
        </div>
      </> : view === 'quant' ? <Suspense fallback={<p className="quant-empty" role="status">Loading Quant Lab…</p>}><QuantLab /></Suspense>
        : view === 'cases' ? <PortfolioCases draft={caseDraft} portfolio={portfolio} review={review}
        canLoad={canLoadCase} onLoad={onLoadCase} invitation={caseInvitation} clearInvitation={clearInvitation} /> : <AllocationRisk view={view} result={review.result} error={review.error}
        allocation={allocation} setAllocation={setAllocation} scenario={scenario} setScenario={setScenario}
        measure={stressMeasure} setMeasure={setStressMeasure} />}
    </Card>
  </section>;
}
