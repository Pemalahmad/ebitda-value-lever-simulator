// Strategy overview: the landing page. Every stage of the plan in order, what connects the stages,
// and what to do next. All text comes from src/engine/overview.js; this file only lays it out.
import React, { useEffect, useMemo, useState } from 'react';
import { INDICATORS, SECTORS, compositeScores, decodeGccBars, indicatorSignals, scoreLabel, strategyOverview } from '../../engine/index.js';
import { PageHead, Section, Card, Dot } from './Dots.jsx';
import { TABS, nextStep } from '../routes.js';
import OFFICIAL from '../../../data/market/dld-official.json';

const STATUS = {
  attention: ['Needs attention', 'fail'], watch: ['Watch', 'warn'], ok: ['On track', 'pass'],
  todo: ['Not started', 'near'], reference: ['Reference', ''],
};
const TONE = { alert: ['red', 'Risk'], watch: ['amber', 'Watch'], positive: ['green', 'Tailwind'], info: ['ink', 'Context'] };
// Listed Dubai peers the portfolio is marked against; their charts give the timing read.
const PEERS = ['ae-EMAAR', 'ae-EMAARDEV', 'ae-DEWA', 'ae-SALIK'];
const dateLabel = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Dubai' });
const tabLabel = (target) => (target.tab === 'checks' ? 'Checks' : TABS.find((t) => t.id === target.tab)?.label ?? 'Open');

/** Composite chart reads for the listed peers, loaded after first paint. A failed load leaves the stage as "not started". */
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
    })().catch(() => { /* The timing stage stays "not started"; Quant Lab reports the load error itself. */ });
    return () => controller.abort();
  }, []);
  return reads;
}

export function StatusChip({ status }) {
  const [label, cls] = STATUS[status] ?? [status, ''];
  return <span className={`status ${cls}`}>{label}</span>;
}

export function OverviewView({ live, bySector, plays, trackers, sectorId, checks, onOpen, onPickSector }) {
  const peers = usePeerReads();
  const pulse = live?.pulse;
  const o = useMemo(() => strategyOverview({
    pulse, official: OFFICIAL, bySector, plays, trackers, sectorId, peers,
    checks: { fails: checks.fails, warns: checks.warns, total: checks.checks.length },
  }), [pulse, bySector, plays, trackers, sectorId, peers, checks]);
  const needs = o.stages.filter((s) => s.status === 'attention').length;
  const open = (target, listing) => onOpen(listing ? { ...target, workspace: 'charts', listing } : target);

  return <div className="doc overview-doc">
    <PageHead status={o.asOf ? `Market snapshot · ${dateLabel.format(Date.parse(o.asOf))} Dubai` : 'Strategy overview'}
      title="Strategy overview" muted="Dubai"
      sub="The whole plan in one read: where each stage stands, what connects them and what to do next. Every line comes from the tab it links to."
      meta={[['Stages needing attention', `${needs} of ${o.stages.length}`], ['Workbook checks', `${checks.checks.length - checks.fails - checks.warns}/${checks.checks.length} pass`]]}
      actions={<label className="overview-focus">Business in focus
        <select value={o.sector} onChange={(e) => onPickSector(e.target.value)}>{SECTORS.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
      </label>} />

    <Section id="ov-next" n={1} title="What to do next" sub="The stages that need work, most urgent first.">
      {o.actions.length ? <ol className="overview-actions">{o.actions.map((a) => <li key={a.stage}>
        <StatusChip status={a.status} />
        <span>{a.text}</span>
        <button type="button" className="btn" onClick={() => open(a.target)}>Open {tabLabel(a.target)}</button>
      </li>)}</ol> : <p className="muted">Every stage is on track. Review the connections below.</p>}
    </Section>

    <Section id="ov-stages" n={2} title="Where the plan stands" sub="Seven stages in the order a decision is built. Open any stage to work on it.">
      <ol className="overview-stages">{o.stages.map((s) => <li key={s.id}>
        <Card className="overview-stage">
          <header><span className="doc-n">{String(s.step).padStart(2, '0')}</span>
            <div><h4>{s.title}</h4><p>{s.question}</p></div>
            <StatusChip status={s.status} /></header>
          <p className="overview-headline">{s.headline}</p>
          {s.detail && <p className="overview-detail">{s.detail}</p>}
          <div className="row-actions">
            <button type="button" className="btn" onClick={() => open(s.target)}>Open {tabLabel(s.target)}</button>
            {s.id === 'timing' && peers.map((p) => <button key={p.id} type="button" className="btn" onClick={() => open(s.target, p.id)}>{p.symbol} chart</button>)}
          </div>
        </Card>
      </li>)}</ol>
    </Section>

    <Section id="ov-links" n={3} title="How it connects" sub="Links between stages, derived from the data: a market signal reaches a business through its listed peer, a deal through the sector it names.">
      {o.links.length ? <ul className="overview-links">{o.links.map((l) => {
        const [dot, word] = TONE[l.tone];
        return <li key={l.id}>
          <span className="overview-tone"><Dot tone={dot} /> {word}</span>
          <span><b>{l.from}.</b> {l.text}</span>
          <button type="button" className="btn" onClick={() => open(l.target)}>Open {tabLabel(l.target)}</button>
        </li>;
      })}</ul> : <p className="muted">No signal, deal or plan links the stages right now.</p>}
      <p className="overview-note">Signals are prompts to look closer, not trades. Operating models are illustrative. Not investment advice.</p>
    </Section>
  </div>;
}

/** Footer on every other tab: the next step in the flow and a way back to the overview. */
export function StageNav({ tab, onOpen }) {
  const next = nextStep(tab);
  if (!next) return null;
  return <nav className="stage-nav no-print" aria-label="Next step">
    <div><span className="stage-nav-label">Next step</span><p>{next.why}</p></div>
    <div className="row-actions">
      {next.tab !== 'overview' && <button type="button" className="btn" onClick={() => onOpen({ tab: 'overview' })}>Back to overview</button>}
      <button type="button" className="btn primary" onClick={() => onOpen({ tab: next.tab })}>{next.tab === 'overview' ? 'Back to overview' : `Continue to ${next.label}`}</button>
    </div>
  </nav>;
}
