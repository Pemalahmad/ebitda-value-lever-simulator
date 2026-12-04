// Market breadth: how many GCC listings take part in a move. Figures come from market-history/breadth.json
// (built by scripts/build-market-study.mjs with src/engine/marketStudy.js); this file only lays them out.
import React, { useMemo, useState } from 'react';
import { GCC_COUNTRIES } from '../../../engine/gccMarket.js';
import { BREADTH_REGIMES, breadthRead } from '../../../engine/marketStudy.js';
import { KpiStrip, DotLine, DotRows, Segmented } from '../Dots.jsx';
import { useMarketStudy } from './gccHistory.js';

const GROUPS = [['GCC', 'All GCC'], ...GCC_COUNTRIES.map(([id, name, short]) => [id, short && short !== 'Muscat' ? short : name])];
const NAME = Object.fromEntries(GROUPS);
const day = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const full = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const share = (x) => (x == null ? '—' : `${Math.round(x * 100)}%`);
const points = (x) => (x == null ? null : `${x > 0 ? '+' : x < 0 ? '−' : ''}${Math.abs(Math.round(x * 100))} pts`);
const tone = (x) => (x > 0 ? 'pos' : x < 0 ? 'neg' : '');
const signed = (x) => `${x > 0 ? '+' : x < 0 ? '−' : ''}${Math.abs(x)}`;
const running = (xs) => { let sum = 0; return xs.map((x) => (sum += x)); };

export function Breadth({ enabled }) {
  const { data, error } = useMarketStudy('breadth', enabled);
  const [group, setGroup] = useState('GCC');
  const [view, setView] = useState('above50');
  const g = data?.groups?.[group];
  const read = useMemo(() => (g ? breadthRead(g) : null), [g]);
  const reads = useMemo(() => (data ? GROUPS.filter(([id]) => data.groups[id]).map(([id, name]) => ({ id, name, r: breadthRead(data.groups[id]) })) : []), [data]);
  if (error) return <p className="quant-empty" role="alert">{error}</p>;
  if (!data || !g || !read) return <p className="quant-empty" role="status">Loading market breadth…</p>;

  const line = (values, scale = 1) => g.dates.map((d, i) => ({ label: day.format(Date.parse(d)), value: values[i] == null ? null : values[i] * scale })).filter((p) => p.value != null);
  const charts = {
    above50: <DotLine series={line(g.above50, 100)} baseline={50} format={(v) => `${Math.round(v)}%`} label={`Share of ${NAME[group]} listings above their 50-day average`} height={260} />,
    above200: <DotLine series={line(g.above200, 100)} baseline={50} format={(v) => `${Math.round(v)}%`} label={`Share of ${NAME[group]} listings above their 200-day average`} height={260} />,
    ad: <DotLine series={line(running(g.adv.map((a, i) => a - g.dec[i])))} baseline={0} format={(v) => signed(Math.round(v))} label="Advancers minus decliners, running total" height={260} />,
    highs: <DotLine series={line(running(g.highs.map((h, i) => h - g.lows[i])))} baseline={0} format={(v) => signed(Math.round(v))} label="New 52-week highs minus lows, running total" height={260} />,
    regime: <DotRows valueWidth={210} rows={reads.map(({ id, name, r }) => ({ id, label: name, to: r.above200 ?? 0, tone: r.tone || 'ink', dim: id !== group,
      value: `${share(r.above200)} · ${r.regime ?? 'No 200-day history'}`, title: `${name}: ${share(r.above50)} above the 50-day, ${share(r.above200)} above the 200-day` }))} onRow={(r) => setGroup(r.id)} />,
  };
  const captions = {
    above50: 'Share of listings closing above their own 50-day average. Above 50%: most of the market is in a short-term uptrend.',
    above200: 'Share of listings closing above their own 200-day average. The long-term participation reading.',
    ad: `Advancers minus decliners, added up over ${g.dates.length} sessions. Rising while an index rises: the move is broad.`,
    highs: `New 52-week closing highs minus lows, added up over ${g.dates.length} sessions.`,
    regime: 'Share above the 200-day average by market. Select a row to read that market.',
  };

  return <div className="quant-breadth">
    <header className="breadth-head">
      <div><h4>Market breadth · {NAME[group]}</h4>
        <p>{read.n} listings · {full.format(Date.parse(read.date))} · daily closes</p></div>
      <Segmented value={group} onChange={setGroup} options={GROUPS.filter(([id]) => data.groups[id])} label="Market" />
    </header>
    <KpiStrip active={view} onSelect={setView} items={[
      { id: 'above50', label: 'Above 50-day average', value: share(read.above50), delta: points(read.change50), tone: tone(read.change50), sub: '21-session change' },
      { id: 'above200', label: 'Above 200-day average', value: share(read.above200), delta: points(read.change200), tone: tone(read.change200), sub: '21-session change' },
      { id: 'ad', label: 'Advancers · decliners', value: `${read.adv} · ${read.dec}`, sub: 'latest session' },
      { id: 'highs', label: '52-week highs · lows', value: `${read.highs} · ${read.lows}`, delta: read.netHighs ? `net ${signed(read.netHighs)}` : null, tone: tone(read.netHighs), sub: 'latest session' },
      { id: 'regime', label: 'Regime', value: read.regime ?? '—', sub: 'by rule, below' },
    ]} />
    <div className="breadth-chart">{charts[view]}</div>
    <p className="w-foot">{captions[view]}</p>
    <table className="breadth-rules">
      <caption>Regime rules, tried in order</caption>
      <tbody>{BREADTH_REGIMES.map((r) => <tr key={r.name} className={r.name === read.regime ? 'on' : ''}>
        <th scope="row"><span className={`pill ${r.tone}`}>{r.name}</span></th><td>{r.rule}</td></tr>)}</tbody>
    </table>
    <p className="breadth-note">{data.listings} listings across six markets. A listing counts from its latest close when that is under a week old, so markets with different weekends stay comparable. A reading of participation, not a forecast.</p>
  </div>;
}
