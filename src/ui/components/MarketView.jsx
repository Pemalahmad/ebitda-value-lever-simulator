import React, { useEffect, useMemo, useState } from 'react';
import { Source } from './Source.jsx';
import { PageHead, Card, CardHead, Waterfall, Segmented, KpiStrip } from './Dots.jsx';
import { priceVolumeBridge } from '../../engine/index.js';
import { BeforeAfterCard, ImportLab, MobileCommandDock, ReleaseCalendar, ScenarioDeck } from './MarketWorkspace.jsx';
import OFFICIAL from '../../../data/market/dld-official.json';

// Deal-level aggregate is optional: it exists only after `node scripts/ingest-dld.mjs <csv>`.
const optional = import.meta.glob('../../../data/market/dld-aggregate.json', { eager: true, import: 'default' });
const AGG = Object.values(optional)[0] ?? null;

const bn = (value) => `AED ${value.toLocaleString('en-US', { maximumFractionDigits: 1 })}bn`;
const n0 = (value) => value.toLocaleString('en-US');
const pctS = (value, dp = 1) => `${value > 0 ? '+' : value < 0 ? '−' : ''}${Math.abs(value * 100).toFixed(dp)}%`;
const CHART_METRICS = {
  valueAedBn: { label: 'Value', title: 'Transaction value', unit: 'AED billions', format: bn },
  transactions: { label: 'Transactions', title: 'Transaction volume', unit: 'published transactions', format: n0 },
  investors: { label: 'Investors', title: 'Investor base', unit: 'active investors', format: n0 },
};
const SOP_STEPS = [
  { id: 'validate', label: 'Validate evidence', owner: 'Market intelligence', sla: '4 hours', gate: 'Confirm the source, reporting period and metric definition.', evidence: ['Official or named source', 'Period and scope recorded', 'Partial data labelled'], output: 'Verified signal record' },
  { id: 'classify', label: 'Classify materiality', owner: 'Strategy', sla: '1 business day', gate: 'Test the move against agreed materiality thresholds.', evidence: ['Value movement ≥ 10%', 'Volume movement ≥ 10%', 'Investor movement ≥ 8%'], output: 'Watch, model or escalate' },
  { id: 'decide', label: 'Set the response', owner: 'Business owner', sla: '2 business days', gate: 'Choose the response and name the accountable owner.', evidence: ['Scenario impact quantified', 'Downside case reviewed', 'Decision owner assigned'], output: 'Approved response plan' },
  { id: 'record', label: 'Record and review', owner: 'PMO', sla: 'Weekly', gate: 'Log the rationale, evidence and next review date.', evidence: ['Decision log updated', 'Source link retained', 'Review date scheduled'], output: 'Auditable decision trail' },
];

export function MarketView() {
  const [selectedCase, setSelectedCase] = useState('base');
  const [importedAggregate, setImportedAggregate] = useState(null);
  const years = OFFICIAL.annual.filter((item) => item.valueAedBn);
  const latest = years.at(-1);
  const currentPeriod = OFFICIAL.periods.at(-1);
  // One focus year and one metric drive the overview, the variance bridge and the history chart.
  const [focusYear, setFocusYear] = useState(latest.year);
  const [metric, setMetric] = useState('valueAedBn');
  const focus = years.find((item) => item.year === focusYear) ?? latest;

  const activeAggregate = importedAggregate ?? AGG;

  return <div className="market-board doc">
    <PageHead status={`Official snapshot · ${OFFICIAL.asOf}`} title="Market tracker" muted="Dubai real estate"
      sub="Official flows, investor activity and community performance, every figure linked to its source." />
    <MarketOverview years={years} focusYear={focusYear} period={currentPeriod} metric={metric} onMetric={setMetric} />

    <MarketVariance years={years} focusYear={focusYear} onFocus={setFocusYear} />

    <ReleaseCalendar />

    <section className="market-analysis-grid" id="market-history">
      <HistoryWidget years={years} focusYear={focusYear} onFocus={setFocusYear} metric={metric} onMetric={setMetric} />
      <CommunityLedger />
    </section>

    <section className="scenario-workspace">
      <ScenarioDeck latest={focus} selectedId={selectedCase} onSelect={setSelectedCase} />
      <BeforeAfterCard latest={focus} scenarioId={selectedCase} />
    </section>

    {OFFICIAL.signals?.length > 0 && <SignalLedger signals={OFFICIAL.signals} />}
    <div id="market-sop"><SignalSop /></div>
    {activeAggregate && <DealTracker agg={activeAggregate} />}
    <ImportLab onImport={setImportedAggregate} bundledAggregate={AGG} />
    <MobileCommandDock />
  </div>;
}

const METRIC_KEYS = { valueAedBn: 'value', transactions: 'volume', investors: 'investors' };

// The four headline figures in one widget, for the focus year against the year before it.
function MarketOverview({ years, focusYear, period, metric, onMetric }) {
  const index = years.findIndex((item) => item.year === focusYear);
  const year = years[index];
  const prior = years[index - 1];
  const change = (key) => (prior?.[key] ? year[key] / prior[key] - 1 : null);
  const newShare = year.newInvestors && year.investors ? year.newInvestors / year.investors : null;
  const elapsed = Math.min(12, Number.parseInt(period.period, 10) || 12);
  const cells = [
    { id: 'valueAedBn', label: 'Recorded value', value: bn(year.valueAedBn), sub: prior ? `${pctS(change('valueAedBn'))} vs ${prior.year}` : 'first published year', series: years.map((y) => y.valueAedBn) },
    { id: 'transactions', label: 'Transactions', value: n0(year.transactions), sub: prior ? `${pctS(change('transactions'))} vs ${prior.year}` : 'first published year', series: years.map((y) => y.transactions) },
    { id: 'investors', label: 'Active investors', value: year.investors ? n0(year.investors) : '—', sub: newShare ? `${Math.round(newShare * 100)}% new to the market` : prior?.investors ? `${pctS(change('investors'))} vs ${prior.year}` : 'not published', series: years.map((y) => y.investors ?? null) },
  ];
  const ticket = year.valueAedBn / year.transactions * 1000;
  return <section className="market-overview" id="market-pulse" aria-label={`Market overview, ${year.year}`}>
    <header>
      <div><span>Market overview</span><h3>{year.year} full year{prior ? ` against ${prior.year}` : ''}</h3></div>
      <Source s={year.source} />
    </header>
    <div className="overview-grid">
      {cells.map((cell) => <button type="button" key={cell.id} className={`overview-cell${metric === cell.id ? ' on' : ''}`} aria-pressed={metric === cell.id}
        onClick={() => onMetric(cell.id)} title={`Chart ${cell.label.toLowerCase()} below`}>
        <span>{cell.label}</span><b>{cell.value}</b><small>{cell.sub}</small>
        <MiniBars values={cell.series} focus={index} />
      </button>)}
      <div className="overview-cell period">
        <span>Current period · {period.period}</span><b>{bn(period.valueAedBn)}</b><small>{n0(period.transactions)} transactions reported</small>
        <div className="period-track" aria-label={`${elapsed} of 12 months reported`}>{Array.from({ length: 12 }, (_, k) => <i key={k} className={k < elapsed ? 'on' : ''} />)}</div>
      </div>
    </div>
    <footer className="overview-model">
      <span>Average ticket <b>AED {ticket.toFixed(2)}m</b> = {bn(year.valueAedBn)} ÷ {n0(year.transactions)} deals</span>
      <span>Pick a figure to chart it below; pick a year in the bridge or the chart to move every widget.</span>
    </footer>
  </section>;
}

function MiniBars({ values, focus }) {
  const max = Math.max(...values.filter(Number.isFinite));
  return <span className="mini-bars" aria-hidden="true">{values.map((v, k) => <i key={k} className={k === focus ? 'on' : ''} style={{ height: `${Number.isFinite(v) ? Math.max(6, v / max * 100) : 0}%` }} />)}</span>;
}

function HistoryWidget({ years, focusYear, onFocus, metric, onMetric: setMetric }) {
  const [selectedId, setSelectedId] = useState(`annual-${focusYear}`);
  useEffect(() => setSelectedId(`annual-${focusYear}`), [focusYear]);
  const definition = CHART_METRICS[metric];
  const bars = useMemo(() => [
    ...years.map((item) => ({ ...item, id: `annual-${item.year}`, label: String(item.year), partial: false })),
    ...OFFICIAL.periods.map((item) => ({ ...item, id: `period-${item.period}`, label: item.period, partial: true })),
  ].filter((item) => Number.isFinite(item[metric])), [years, metric]);
  const selected = bars.find((item) => item.id === selectedId) ?? bars.at(-1);
  const max = Math.max(...bars.map((item) => item[metric]));
  const previousAnnual = !selected.partial ? years.find((item) => item.year === selected.year - 1) : null;
  const annualChange = previousAnnual?.[metric] ? selected[metric] / previousAnnual[metric] - 1 : null;
  const selectedSource = metric === 'investors' ? selected.investorsSource ?? selected.source : selected.source;

  useEffect(() => {
    if (!bars.some((item) => item.id === selectedId)) setSelectedId(bars.at(-1).id);
  }, [bars, selectedId]);

  return <article className="history-widget">
    <header><div><h3>{definition.title}</h3><p>{definition.unit} across comparable published periods</p></div><span className="chart-key"><i />Partial period</span></header>
    <div className="chart-controls" aria-label="Chart metric">
      {Object.entries(CHART_METRICS).map(([id, item]) => <button key={id} type="button" className={metric === id ? 'on' : ''} aria-pressed={metric === id} onClick={() => setMetric(id)}>{item.label}</button>)}
    </div>
    <div className="history-chart">
      {bars.map((item) => <button type="button" className={`history-column ${selected.id === item.id ? 'selected' : ''}`} key={item.id} onClick={() => { setSelectedId(item.id); if (!item.partial) onFocus(item.year); }} aria-pressed={selected.id === item.id} aria-label={`${item.label}: ${definition.format(item[metric])}`}>
        <span className="history-bar-space"><i className={item.partial ? 'partial' : ''} style={{ height: `${(item[metric] / max) * 100}%` }} /></span>
        <b>{metric === 'valueAedBn' ? Math.round(item[metric]) : Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 }).format(item[metric])}</b><span>{item.label}</span>
      </button>)}
    </div>
    <div className="chart-inspector" role="status" aria-live="polite">
      <div><span>Selected period</span><b>{selected.label}</b></div>
      <div><span>{definition.label}</span><b>{definition.format(selected[metric])}</b></div>
      <div><span>Comparison</span><b>{selected.partial ? 'Partial period' : annualChange === null ? 'First published point' : `${pctS(annualChange)} vs ${previousAnnual.year}`}</b></div>
      <Source s={selectedSource} />
    </div>
    {OFFICIAL.periodsNote && <footer>{OFFICIAL.periodsNote}</footer>}
  </article>;
}

function CommunityLedger() {
  return <article className="community-widget">
    <header><div><h3>Community ledger</h3><p>{OFFICIAL.topAreasNote}</p></div><Source s={OFFICIAL.topAreasSource} /></header>
    <div className="table-wrap"><table className="market-table">
      <thead><tr><th>Community</th><th>Investors</th><th>Value</th></tr></thead>
      <tbody>{OFFICIAL.topAreas.map((area) => <tr key={`${area.rank}-${area.area}`}><td><span>{area.rank}</span>{area.area}</td><td>{area.transactions ? n0(area.transactions) : '—'}</td><td>{bn(area.valueAedBn)}</td></tr>)}</tbody>
    </table></div>
  </article>;
}

function SignalLedger({ signals }) {
  return <section className="signal-ledger">
    <header><div><h3>Signals worth carrying forward</h3><p>Use these facts to frame a scenario—not as forecasts.</p></div><span>{signals.length} sourced observations</span></header>
    <div>{signals.map((signal) => <article key={signal.text}><i aria-hidden="true" /><p>{signal.text}</p><Source s={signal.source} /></article>)}</div>
  </section>;
}

function readSopProgress() {
  if (typeof window === 'undefined') return { completed: [], decision: 'Model scenario' };
  try {
    const value = JSON.parse(window.localStorage.getItem('market-signal-sop') || '{}');
    return { completed: Array.isArray(value.completed) ? value.completed : [], decision: value.decision || 'Model scenario' };
  } catch {
    return { completed: [], decision: 'Model scenario' };
  }
}

function SignalSop() {
  const initial = useMemo(readSopProgress, []);
  const [active, setActive] = useState(0);
  const [completed, setCompleted] = useState(initial.completed);
  const [decision, setDecision] = useState(initial.decision);
  const step = SOP_STEPS[active];
  const isComplete = completed.includes(step.id);

  useEffect(() => {
    try { window.localStorage.setItem('market-signal-sop', JSON.stringify({ completed, decision })); } catch { /* Keep the in-session state. */ }
  }, [completed, decision]);

  const toggleStep = () => setCompleted((items) => items.includes(step.id) ? items.filter((id) => id !== step.id) : [...items, step.id]);

  return <section className="sop-console">
    <header>
      <div><span>Standard operating procedure</span><h3>Market signal response</h3><p>Move a sourced observation from evidence to an auditable decision.</p></div>
      <div className="sop-progress"><b>{completed.length}/{SOP_STEPS.length}</b><span>gates cleared</span></div>
    </header>
    <div className="sop-layout">
      <nav className="sop-steps" aria-label="SOP stages">
        {SOP_STEPS.map((item, index) => <button type="button" key={item.id} className={`${active === index ? 'on' : ''} ${completed.includes(item.id) ? 'done' : ''}`} onClick={() => setActive(index)} aria-current={active === index ? 'step' : undefined}>
          <span>{completed.includes(item.id) ? '✓' : index + 1}</span><span><b>{item.label}</b><small>{item.owner}</small></span>
        </button>)}
      </nav>
      <article className="sop-detail">
        <div className="sop-meta"><span>Owner <b>{step.owner}</b></span><span>Service level <b>{step.sla}</b></span></div>
        <h4>{step.gate}</h4>
        <ul>{step.evidence.map((item) => <li key={item}><span aria-hidden="true">{isComplete ? '✓' : '○'}</span>{item}</li>)}</ul>
        {step.id === 'decide' && <fieldset className="decision-set"><legend>Response</legend>{['Watch market', 'Model scenario', 'Escalate now'].map((item) => <label key={item}><input type="radio" name="market-response" value={item} checked={decision === item} onChange={(event) => setDecision(event.target.value)} />{item}</label>)}</fieldset>}
        <div className="sop-output"><span>Required output</span><b>{step.output}</b></div>
        <div className="sop-actions">
          <button type="button" className={`sop-complete ${isComplete ? 'done' : ''}`} onClick={toggleStep}>{isComplete ? 'Reopen step' : 'Mark step complete'}</button>
          {active < SOP_STEPS.length - 1 && <button type="button" className="ghost sm" onClick={() => setActive((index) => index + 1)}>Continue</button>}
        </div>
      </article>
    </div>
  </section>;
}

function DealTracker({ agg }) {
  const maxMonth = Math.max(...agg.months.map((month) => month.valueAedBn));
  const ppsm = (value) => `AED ${Math.round(value).toLocaleString('en-US')}/m²`;
  return <section className="deal-workspace">
    <header><div><span>Connected transaction file</span><h3>{agg.period.start} to {agg.period.end}</h3></div>{agg.source?.url ? <Source s={{ url: agg.source.url, title: agg.source.name, date: agg.source.generated }} /> : <span className="src">[local file]</span>}</header>
    <div className="deal-metrics"><Metric label="Deals" value={n0(agg.totals.deals)} /><Metric label="Total value" value={bn(agg.totals.valueAedBn)} /><Metric label="Off-plan" value={pctS(agg.totals.offPlanShare, 0).replace('+', '')} /><Metric label="Median sale" value={ppsm(agg.totals.medianSalePpsm)} /></div>
    <div className="month-strip">{agg.months.map((month) => <div key={month.month}><i style={{ height: `${(month.valueAedBn / maxMonth) * 100}%` }} /><span>{month.month.slice(2)}</span></div>)}</div>
    <div className="grid-2"><MomentumTable title="Price increases" rows={agg.momentum.increases} windowDays={agg.momentum.windowDays} ppsm={ppsm} /><MomentumTable title="Price drops" rows={agg.momentum.drops} windowDays={agg.momentum.windowDays} ppsm={ppsm} /></div>
  </section>;
}

function MomentumTable({ title, rows, windowDays, ppsm }) {
  return <article className="momentum-table"><h3>{title}</h3><p>Median AED/m², last {windowDays} days versus the preceding window.</p><table className="market-table"><thead><tr><th>Area</th><th>Now</th><th>Change</th></tr></thead><tbody>{rows.map((row) => <tr key={row.area}><td>{row.area}</td><td>{ppsm(row.recentPpsm)}</td><td className={row.change >= 0 ? 'pos' : 'neg'}>{pctS(row.change)}</td></tr>)}</tbody></table></article>;
}

const Metric = ({ label, value }) => <div><span>{label}</span><b>{value}</b></div>;

// Year-on-year variance: how much of the change in market value came from more deals vs a higher ticket.
function MarketVariance({ years, focusYear, onFocus }) {
  const pairs = years.slice(1).map((y, i) => [years[i], y]);
  const pick = Math.max(0, pairs.findIndex(([, y]) => y.year === focusYear));
  const setPick = (i) => onFocus(pairs[i][1].year);
  const [a, b] = pairs[pick];
  const br = priceVolumeBridge({ value: a.valueAedBn, volume: a.transactions }, { value: b.valueAedBn, volume: b.transactions });
  const share = br.steps[0].delta / (br.end - br.start);
  return <Card className="market-variance">
    <CardHead title="Variance bridge: volume vs price" sub={`What drove the change in recorded value from ${a.year} to ${b.year}. Volume at the ${a.year} average ticket; price and mix at ${b.year} volume.`} right={<Segmented value={pick} onChange={setPick} label="Years" options={pairs.map(([x, y], i) => [i, `${y.year} vs ${x.year}`])} />} />
    <div className="split-main">
      <Waterfall bridge={br} startLabel={`${a.year} value`} endLabel={`${b.year} value`} format={(v) => `AED ${v.toFixed(0)}bn`} height={260} />
      <KpiStrip items={[
        { id: 'vol', label: 'Volume effect', value: `AED ${br.steps[0].delta.toFixed(0)}bn`, sub: `${pctS(b.transactions / a.transactions - 1)} transactions` },
        { id: 'px', label: 'Price & mix effect', value: `AED ${br.steps[1].delta.toFixed(0)}bn`, sub: `ticket AED ${(br.ticket.prev * 1000).toFixed(2)}m → ${(br.ticket.cur * 1000).toFixed(2)}m` },
        { id: 'share', label: 'Growth from volume', value: `${Math.round(share * 100)}%`, sub: share > 0.6 ? 'activity-led market' : share < 0.4 ? 'price-led market' : 'balanced growth' },
      ]} />
    </div>
    <dl className="bridge-model" aria-label="How the bridge is calculated">
      <div><dt>Average ticket</dt><dd>{bn(a.valueAedBn)} ÷ {n0(a.transactions)} = AED {(br.ticket.prev * 1000).toFixed(2)}m in {a.year}; {bn(b.valueAedBn)} ÷ {n0(b.transactions)} = AED {(br.ticket.cur * 1000).toFixed(2)}m in {b.year}</dd></div>
      <div><dt>Volume effect</dt><dd>({n0(b.transactions)} − {n0(a.transactions)}) deals × AED {(br.ticket.prev * 1000).toFixed(2)}m = <b>AED {br.steps[0].delta.toFixed(1)}bn</b></dd></div>
      <div><dt>Price &amp; mix effect</dt><dd>(AED {(br.ticket.cur * 1000).toFixed(2)}m − {(br.ticket.prev * 1000).toFixed(2)}m) × {n0(b.transactions)} deals = <b>AED {br.steps[1].delta.toFixed(1)}bn</b></dd></div>
      <div><dt>Check</dt><dd>{bn(a.valueAedBn)} + {br.steps[0].delta.toFixed(1)} + {br.steps[1].delta.toFixed(1)} = {bn(b.valueAedBn)}</dd></div>
    </dl>
    <footer className="w-foot">Source: the annual DLD and Dubai Media Office figures above. Partial periods are excluded because they are not comparable. The year chosen here also sets the overview and the transaction chart.</footer>
  </Card>;
}
