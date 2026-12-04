// Strategy overview: the landing page, read in numbers. A KPI strip with its chart, the seven stages as one
// figure each, and a scoreboard that turns five measured inputs into one score and a posture per business.
// Every figure comes from src/engine/overview.js; this file only lays it out.
import React, { useEffect, useMemo, useState } from 'react';
import { DOCTRINE, INDICATORS, PEER_LISTINGS, SECTORS, breadthRead, compositeScores, decodeGccBars, indicatorSignals, markedPath, normaliseWeights, scoreLabel,
  strategyDoctrine, strategyOverview, fmt } from '../../engine/index.js';
import { stats } from '../../engine/pulse.js';
import { PageHead, Section, Card, KpiStrip, DotLine, DotRows, DotColumns, DotTrack, Dot, pressable } from './Dots.jsx';
import { TABS, nextStep } from '../routes.js';
import { useMarketStudy } from './quant/gccHistory.js';
import OFFICIAL from '../../../data/market/dld-official.json';

const { money, pct } = fmt;
const STATUS = { attention: ['red', 'Needs attention'], watch: ['amber', 'Watch'], ok: ['green', 'On track'], todo: ['', 'Not started'], reference: ['ink', 'Reference'] };
const POSTURE_TONE = { Accelerate: 'pos', Build: 'pos', Hold: '', Protect: 'neg' };
const PEERS = Object.values(PEER_LISTINGS);
const dateLabel = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Dubai' });
const short = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const tabLabel = (target) => (target.tab === 'checks' ? 'Checks' : TABS.find((t) => t.id === target.tab)?.label ?? 'Open');
const signedPct = (x, dp = 1) => pct(x, { sign: true, dp });
const tone = (x) => (x > 0 ? 'pos' : x < 0 ? 'neg' : '');
const points = (x) => `${x > 0 ? '+' : x < 0 ? '−' : ''}${(Math.abs(x) * 100).toFixed(1)} pts`;
const rate = (x) => (x == null ? '—' : `${(x * 100).toFixed(1)}%`);

// Scoreboard weights as whole points per input, kept in this browser. The engine rescales them to 100%.
const WEIGHT_KEY = 'vls.doctrine-weights';
const WEIGHT_NAMES = { momentum: 'Momentum', trend: 'Chart', deals: 'Deals', value: 'Value plan', delivery: 'Delivery' };
const DEFAULT_POINTS = Object.fromEntries(Object.entries(DOCTRINE.weights).map(([k, w]) => [k, Math.round(w * 100)]));
function readPoints() {
  try {
    const saved = JSON.parse(window.localStorage.getItem(WEIGHT_KEY) ?? 'null');
    if (!saved || typeof saved !== 'object') return DEFAULT_POINTS;
    return Object.fromEntries(Object.keys(DEFAULT_POINTS).map((k) => [k, Number.isFinite(saved[k]) ? Math.min(100, Math.max(0, Math.round(saved[k]))) : DEFAULT_POINTS[k]]));
  } catch { return DEFAULT_POINTS; }
}
function useWeightPoints() {
  const [pointsByKey, setPoints] = useState(readPoints);
  const set = (next) => {
    setPoints(next);
    try { if (next === DEFAULT_POINTS) window.localStorage.removeItem(WEIGHT_KEY); else window.localStorage.setItem(WEIGHT_KEY, JSON.stringify(next)); } catch { /* kept for this visit only */ }
  };
  return [pointsByKey, set];
}

/** Composite chart reads for the listed peers, loaded after first paint. A failed load leaves the chart column empty. */
function usePeerReads() {
  const [reads, setReads] = useState([]);
  useEffect(() => {
    const controller = new AbortController();
    const json = async (file) => {
      const response = await fetch(`${import.meta.env.BASE_URL}market-history/${file}`, { signal: controller.signal });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return response.json();
    };
    (async () => {
      const catalog = await json('catalog.json');
      const all = INDICATORS.map((x) => x.id);
      const out = await Promise.all(PEERS.map(async (id) => {
        const instrument = catalog.instruments?.find((x) => x.id === id);
        if (!instrument) return null;
        const bars = decodeGccBars(await json(`${id}.json`), instrument);
        if (bars.length < 30) return null;
        const score = compositeScores(indicatorSignals(bars), all).at(-1);
        return { id, symbol: instrument.symbol, score, label: scoreLabel(score) };
      }));
      if (!controller.signal.aborted) setReads(out.filter(Boolean));
    })().catch(() => { /* Quant Lab reports the load error itself. */ });
    return () => controller.abort();
  }, []);
  return reads;
}

// A 0–1 component as a number and a dot bar.
// `signed`: a low value is a bad reading (momentum, chart, delivery), so it is red; otherwise low is just small.
function Part({ part, text, signed = false }) {
  if (!part) return <td className="muted">—</td>;
  return <td><span className="doctrine-cell"><b>{text}</b><DotTrack to={part.s} slots={12} tone={part.s >= 0.6 ? 'pos' : signed && part.s <= 0.4 ? 'neg' : 'ink'} /></span></td>;
}

export function OverviewView({ live, bySector, plays, trackers, sectorId, checks, onOpen, onPickSector }) {
  const peers = usePeerReads();
  const pulse = live?.pulse;
  const [kpi, setKpi] = useState('portfolio');
  const [weightPoints, setWeightPoints] = useWeightPoints();
  const weights = useMemo(() => normaliseWeights(weightPoints), [weightPoints]);
  const customWeights = Object.keys(DEFAULT_POINTS).some((k) => weightPoints[k] !== DEFAULT_POINTS[k]);
  const breadth = useMarketStudy('breadth').data;
  const evidence = useMarketStudy('evidence').data?.scoreboard;
  const gcc = useMemo(() => (breadth?.groups?.GCC ? breadthRead(breadth.groups.GCC) : null), [breadth]);
  const o = useMemo(() => strategyOverview({
    pulse, official: OFFICIAL, bySector, plays, trackers, sectorId, peers,
    checks: { fails: checks.fails, warns: checks.warns, total: checks.checks.length },
  }), [pulse, bySector, plays, trackers, sectorId, peers, checks]);
  const doctrine = useMemo(() => strategyDoctrine({ pulse, bySector, plays, trackers, peers, weights }), [pulse, bySector, plays, trackers, peers, weights]);
  const path = useMemo(() => (pulse ? markedPath(o.portfolioRows, pulse.markets, 60) : []), [o.portfolioRows, pulse]);
  const f = o.facts;
  const sector = SECTORS.find((s) => s.id === o.sector);

  // Chart under the KPI strip, one per KPI.
  const moves = useMemo(() => (pulse?.markets ?? []).map((m) => ({ m, s: stats(m.series, m) })).filter((x) => x.s.m1 != null)
    .sort((a, b) => Math.abs(b.s.m1) - Math.abs(a.s.m1)).slice(0, 8), [pulse]);
  const swing = Math.max(0.05, ...moves.map((x) => Math.abs(x.s.m1)));
  const charts = {
    portfolio: path.length > 1
      ? <DotLine series={path.map((p) => ({ label: short.format(Date.parse(p.label)), value: p.value }))} baseline={100} format={(v) => v.toFixed(1)} label="Marked portfolio value, index" height={220} />
      : <p className="muted">No daily peer prices in this snapshot.</p>,
    market: <DotRows valueWidth={78} rows={moves.map(({ m, s }) => ({ id: m.id, label: m.label, from: 0.5, to: 0.5 + (s.m1 / swing) / 2, tone: tone(s.m1), value: signedPct(s.m1) }))} />,
    breadth: gcc ? <DotLine series={breadth.groups.GCC.dates.map((d, i) => ({ label: short.format(Date.parse(d)), value: breadth.groups.GCC.above50[i] * 100 }))} baseline={50} format={(v) => `${Math.round(v)}%`} label="Share of GCC listings above their 50-day average" height={220} />
      : <p className="muted">Market breadth is loading.</p>,
    evidence: <DotColumns cols={(OFFICIAL.annual ?? []).map((a) => ({ label: String(a.year), value: a.valueAedBn }))} format={(v) => `AED ${v}bn`} />,
    value: <DotRows valueWidth={96} rows={doctrine.map((r) => ({ id: r.id, label: r.name, to: Math.min(1, Math.abs(r.value.pct) / DOCTRINE.valueCap), tone: tone(r.value.created), value: r.value.created ? money(r.value.created, { sign: true }) : '—' }))}
      onRow={(r) => onOpen({ tab: 'value', sector: r.id })} />,
    delivery: f.delivery == null ? <p className="muted">No 100-day plan yet.</p>
      : <DotRows valueWidth={96} rows={[
        { id: 'planned', label: 'Planned to date', to: 1, tone: 'ink', value: money(f.planned) },
        { id: 'realised', label: 'Realised to date', to: Math.min(1, f.delivery), tone: f.delivery >= 0.8 ? 'pos' : 'neg', value: money(f.realised) },
      ]} />,
  };
  const captions = {
    portfolio: 'Index, 100 = 60 sessions ago. Each business moves with its listed peers, weighted by modelled value.',
    market: 'Largest one-month moves in the markets watched.',
    breadth: gcc ? `Share of ${gcc.n} GCC listings above their 50-day average; ${Math.round((gcc.above200 ?? 0) * 100)}% are above the 200-day. Regime by rule: ${gcc.regime ?? '—'}.` : '',
    evidence: 'Dubai recorded transaction value, AED bn (DLD).',
    value: `Value created by each lever plan; bar full at ${DOCTRINE.valueCap * 100}% of baseline EV.`,
    delivery: f.delivery == null ? '' : `Day ${f.deliveryDay} of 100 · ${f.highRisks} high risk${f.highRisks === 1 ? '' : 's'}.`,
  };

  return <div className="doc overview-doc">
    <PageHead status={o.asOf ? `Market snapshot · ${dateLabel.format(Date.parse(o.asOf))} Dubai` : 'Strategy overview'}
      title="Strategy overview" muted="Dubai"
      actions={<label className="overview-focus">Business in focus
        <select value={o.sector} onChange={(e) => onPickSector(e.target.value)}>{SECTORS.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
      </label>} />

    <Card className="chart-card overview-kpis">
      <KpiStrip active={kpi} onSelect={setKpi} items={[
        { id: 'portfolio', label: 'Portfolio value', money: f.portfolio, delta: f.markedChange != null ? `${signedPct(f.markedChange)} marked` : null, tone: tone(f.markedChange) },
        { id: 'market', label: 'Market signals', value: `${f.alerts} alert${f.alerts === 1 ? '' : 's'}`, sub: `${f.tailwinds} tailwind${f.tailwinds === 1 ? '' : 's'} · ${f.watch} watch` },
        { id: 'breadth', label: 'GCC breadth', value: gcc ? `${Math.round(gcc.above50 * 100)}%` : '—', delta: gcc?.change50 != null ? `${gcc.change50 > 0 ? '+' : gcc.change50 < 0 ? '−' : ''}${Math.abs(Math.round(gcc.change50 * 100))} pts` : null, tone: tone(gcc?.change50), sub: gcc ? `above 50-day · ${gcc.regime ?? '—'}` : 'loading' },
        { id: 'evidence', label: `Dubai property ${f.evidenceYear ?? ''}`, value: f.evidenceValue != null ? `AED ${f.evidenceValue}bn` : '—', delta: f.evidenceGrowth != null ? signedPct(f.evidenceGrowth) : null, tone: tone(f.evidenceGrowth) },
        { id: 'value', label: `Value plan · ${sector.name}`, money: f.valueCreated, sign: true, delta: f.ebitdaUplift ? `${money(f.ebitdaUplift, { sign: true })} EBITDA` : null, tone: tone(f.ebitdaUplift) },
        { id: 'delivery', label: '100-day delivery', value: f.delivery != null ? `${Math.round(f.delivery * 100)}%` : '—', sub: f.delivery != null ? `day ${f.deliveryDay} · ${f.highRisks} high risk${f.highRisks === 1 ? '' : 's'}` : 'no plan' },
      ]} />
      <div className="overview-chart">{charts[kpi]}</div>
      {captions[kpi] && <p className="w-foot">{captions[kpi]}</p>}
    </Card>

    <Section id="ov-stages" n={1} title="Seven stages">
      <ol className="stage-strip">{o.stages.map((s) => {
        const [dot, word] = STATUS[s.status];
        return <li key={s.id}><button type="button" onClick={() => onOpen(s.target)} title={`${s.question} ${s.headline}. ${word}.`}>
          <span className="stage-top"><span className="doc-n">{String(s.step).padStart(2, '0')}</span><Dot tone={dot} /><span className="visually-hidden">{word}</span></span>
          <b>{s.metric}{s.delta != null && <span className={`pill ${tone(s.delta)}`}>{signedPct(s.delta)}</span>}</b>
          <span className="stage-name">{s.title}</span>
        </button></li>;
      })}</ol>
    </Section>

    <Section id="ov-doctrine" n={2} title="Scoreboard" sub="One score per business from five measured inputs. Select a row to open its value plan.">
      <Card className="doctrine-card">
        <div className="doctrine-wrap" tabIndex={0} role="region" aria-label="Scoreboard by business">
          <table className="doctrine-table">
            <thead><tr><th scope="col">Business</th>
              <th scope="col" title="Listed peer, 21 sessions. Score = Φ(z), z = log move ÷ (daily volatility × √21)">Momentum</th>
              <th scope="col" title="Composite of ten chart indicators on the peer, −1 to +1">Chart</th>
              <th scope="col" title="Sized GCC deals naming the sector in 14 days, against the busiest sector">Deals</th>
              <th scope="col" title="Value created by the lever plan as a share of baseline EV">Value plan</th>
              <th scope="col" title="Realised ÷ planned impact of the 100-day plan">Delivery</th>
              <th scope="col">Signals</th><th scope="col">Score</th><th scope="col">Posture</th></tr></thead>
            <tbody>{doctrine.map((r) => <tr key={r.id} className={`clickable ${r.id === o.sector ? 'on' : ''}`} {...pressable(() => onOpen({ tab: 'value', sector: r.id }))}>
              <th scope="row">{r.name}<small>{money(r.baseEv)}</small></th>
              <Part signed part={r.momentum} text={r.momentum ? signedPct(r.momentum.change) : ''} />
              <Part signed part={r.trend} text={r.trend ? `${r.trend.composite >= 0 ? '+' : '−'}${Math.abs(r.trend.composite).toFixed(2)}` : ''} />
              <Part part={r.deals.count ? r.deals : null} text={`AED ${r.deals.aedBn.toFixed(1)}bn`} />
              <Part part={r.value.created ? r.value : null} text={pct(r.value.pct, { dp: 0 })} />
              <Part signed part={r.delivery} text={r.delivery ? `${Math.round(r.delivery.ratio * 100)}%` : ''} />
              <td>{r.signals.alerts + r.signals.tailwinds === 0 ? <span className="muted">—</span> : <>
                {r.signals.alerts > 0 && <span className="pill neg">{r.signals.alerts} risk</span>} {r.signals.tailwinds > 0 && <span className="pill pos">{r.signals.tailwinds} tailwind</span>}</>}</td>
              <td><span className="doctrine-score"><b>{Math.round(r.score)}</b><DotTrack to={r.score / 100} slots={16} tone="accent" /></span></td>
              <td><span className={`pill ${POSTURE_TONE[r.posture]}`}>{r.posture}</span>{r.capped && <small title="The 100-day plan is behind its threshold, so the posture is capped at Hold">capped</small>}</td>
            </tr>)}</tbody>
          </table>
        </div>
        <div className="doctrine-weights" role="group" aria-label="Scoreboard weights">
          <span className="doctrine-weights-title">Weights</span>
          {Object.keys(DEFAULT_POINTS).map((k) => <label key={k}>{WEIGHT_NAMES[k]}
            <input type="number" min="0" max="100" step="5" inputMode="numeric" value={weightPoints[k]} aria-label={`${WEIGHT_NAMES[k]} weight, points`}
              onChange={(e) => setWeightPoints({ ...weightPoints, [k]: Math.min(100, Math.max(0, Math.round(e.target.valueAsNumber || 0))) })} />
            <small>{Math.round(weights[k] * 100)}%</small></label>)}
          <button type="button" className="ghost sm" disabled={!customWeights} onClick={() => setWeightPoints(DEFAULT_POINTS)}>Reset</button>
        </div>
        <p className="doctrine-formula">Score = 100 × Σ wᵢsᵢ ÷ Σ wᵢ · w = {Object.entries(weights).map(([k, w]) => `${k} ${Math.round(w * 100)}`).join(' · ')}{customWeights ? ' (yours)' : ''}
          {' · '}{DOCTRINE.postures.map(([min, name], k) => (min > 0 ? `${name} ≥ ${min}` : `${name} < ${DOCTRINE.postures[k - 1][0]}`)).join(' · ')}</p>
        {evidence && <table className="doctrine-evidence">
          <caption>Tested on {evidence.listings ?? breadth?.listings ?? ''} GCC listings: was the call right {evidence.horizon} sessions later, on the last 35% of each history?</caption>
          <thead><tr><th scope="col">Input</th><th scope="col">Hit rate</th><th scope="col">Against always buying</th><th scope="col">Calls</th></tr></thead>
          <tbody>
            {[['Momentum', evidence.momentum], ['Chart', evidence.trend]].map(([name, r]) => <tr key={name}><th scope="row">{name}</th><td>{rate(r.holdout.rate)}</td>
              <td className={r.edge > 0 ? 'pos' : r.edge < 0 ? 'neg' : ''}>{points(r.edge)}</td><td>{r.holdout.calls.toLocaleString('en')}</td></tr>)}
            <tr><th scope="row">Always buying</th><td>{rate(evidence.baseline.rate)}</td><td>—</td><td>{evidence.baseline.calls.toLocaleString('en')}</td></tr>
            <tr><th scope="row">Deals · Value plan · Delivery</th><td colSpan={3}>no price history to test against</td></tr>
          </tbody>
        </table>}
        <details className="doctrine-method"><summary>How each input is scored</summary>
          <dl>
            <div><dt>Momentum</dt><dd>s = Φ(z), z = ln(P₀ ÷ P₋₂₁) ÷ (σ<sub>daily</sub> √21), σ from the 60 sessions before. Without that history, s = ½ + change ÷ 40%.</dd></div>
            <div><dt>Chart</dt><dd>s = (c + 1) ÷ 2, c = family-balanced composite of ten indicators on the listed peer.</dd></div>
            <div><dt>Deals</dt><dd>s = sector's sized deal value ÷ the largest sector's, last 14 days.</dd></div>
            <div><dt>Value plan</dt><dd>s = (value created ÷ baseline EV) ÷ {DOCTRINE.valueCap * 100}%, capped at 1.</dd></div>
            <div><dt>Delivery</dt><dd>s = realised ÷ planned, capped at 1. Behind the plan's threshold caps the posture at Hold.</dd></div>
            <div><dt>Missing input</dt><dd>Left out, and the other weights rescaled.</dd></div>
            <div><dt>Weights</dt><dd>Stated assumptions, not fitted. Change the points above; they are rescaled to 100% and kept in this browser. The models are illustrative. Not investment advice.</dd></div>
          </dl>
        </details>
      </Card>
    </Section>

    {o.actions.length > 0 && <Section id="ov-next" n={3} title="Next">
      <ul className="overview-next">{o.actions.map((a) => {
        const [dot] = STATUS[a.status];
        return <li key={a.stage}><Dot tone={dot} /><span>{a.label}</span><button type="button" className="play" onClick={() => onOpen(a.target)} title={a.text}>{tabLabel(a.target)}</button></li>;
      })}
      {peers.map((p) => <li key={p.id}><Dot tone={p.score >= 0.2 ? 'green' : p.score <= -0.2 ? 'red' : ''} /><span>{p.symbol} chart · {p.label} <small>{p.score >= 0 ? '+' : '−'}{Math.abs(p.score).toFixed(2)}</small></span>
        <button type="button" className="play" onClick={() => onOpen({ tab: 'quant', workspace: 'charts', listing: p.id })}>Chart</button></li>)}</ul>
    </Section>}
  </div>;
}

/** Footer on every other tab: the next step in the flow and a way back to the overview. */
export function StageNav({ tab, onOpen }) {
  const next = nextStep(tab);
  if (!next) return null;
  return <nav className="stage-nav no-print" aria-label="Next step">
    <span className="stage-nav-label">Next</span>
    {next.tab !== 'overview' && <button type="button" className="ghost" onClick={() => onOpen({ tab: 'overview' })}>Overview</button>}
    <button type="button" className="play" onClick={() => onOpen({ tab: next.tab })} title={next.why}>{next.label} →</button>
  </nav>;
}
