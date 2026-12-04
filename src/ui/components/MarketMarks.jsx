import { pressable } from './Dots.jsx';
import React, { useEffect, useMemo, useState } from 'react';
import { MARK_PERIODS, marketMarks, sinceLastVisit, visitSnapshot } from '../../engine/marks.js';
import { money } from '../../engine/format.js';

const pct = (x) => (x == null ? '—' : `${x >= 0 ? '+' : '−'}${Math.abs(x * 100).toFixed(x !== 0 && Math.abs(x) < .001 ? 2 : 1)}%`);
const tone = (x) => (x == null || Math.abs(x) < 1e-9 ? '' : x > 0 ? 'pos' : 'neg');
const signed = (x) => money(x, { sign: true });
const SHORT = { 'emaar-dev': 'Emaar Development', emaar: 'Emaar Properties', 'msci-uae': 'MSCI UAE', dewa: 'DEWA', salik: 'Salik' };

/** rows: [{ id, name, baseEv }] in AED millions. */
export function useMarks(rows, markets, period) {
  return useMemo(() => marketMarks(rows, markets, { period }), [rows, markets, period]);
}

// The portfolio's modelled values, moved with listed peers. Every number shows its working.
export function MarketMarks({ marks, period, setPeriod, onOpen, compact = false }) {
  const label = MARK_PERIODS.find(([id]) => id === period)?.[1] ?? period;
  const max = Math.max(1e-9, ...marks.rows.map((r) => Math.abs(r.change ?? 0)));
  // Bars grow from the left when every move has the same sign, and from a centre line when they differ.
  const mixed = marks.rows.some((r) => r.change > 0) && marks.rows.some((r) => r.change < 0);
  const bar = (c) => {
    const w = (Math.abs(c ?? 0) / max) * (mixed ? 50 : 100);
    return { '--w': `${w}%`, '--x': !mixed ? (c < 0 ? `${100 - w}%` : '0%') : c >= 0 ? '50%' : `${50 - w}%` };
  };
  return <div className={`marks ${compact ? 'compact' : ''}`}>
    <div className="marks-head">
      <p className="marks-total">Portfolio marked to market <b>{money(marks.markedEv)}</b> <span className={tone(marks.delta)}>{signed(marks.delta)} ({pct(marks.change)})</span> <span className="muted">over {label}{marks.asOf ? `, prices to ${marks.asOf}` : ''}</span></p>
      <div className="chips" role="group" aria-label="Mark period">{MARK_PERIODS.map(([id, text]) =>
        <button key={id} type="button" className={`chip sm ${period === id ? 'on' : ''}`} aria-pressed={period === id} onClick={() => setPeriod(id)}>{text}</button>)}</div>
    </div>
    <div className="table-wrap"><table className="data marks-table">
      <thead><tr><th>Sector</th><th className="num">Modelled EV</th><th>Moves with</th><th className="num">Peer move</th><th aria-label="Move bar" /><th className="num">Marked EV</th><th className="num">Change</th></tr></thead>
      <tbody>{marks.rows.map((r) => <tr key={r.id} className={onOpen ? 'clickable' : ''} {...(onOpen ? pressable(() => onOpen(r.id)) : {})} title={r.why}>
        <td>{r.name}</td>
        <td className="num">{money(r.baseEv)}</td>
        <td className="marks-proxy">{r.proxies.length ? r.proxies.map((p) => <span key={p.id}>{SHORT[p.id] ?? p.label}{r.proxies.length > 1 && <> <span className={tone(p.change)}>{pct(p.change)}</span></>}</span>) : <span className="muted">no data</span>}</td>
        <td className={`num ${tone(r.change)}`}>{pct(r.change)}</td>
        <td className={`marks-bar ${mixed ? 'mixed' : ''}`}><span className={`marks-fill ${tone(r.change)}`} style={bar(r.change)} /></td>
        <td className="num">{money(r.markedEv)}</td>
        <td className={`num ${tone(r.delta)}`}>{Math.abs(r.delta) < .05 ? '—' : signed(r.delta)}</td>
      </tr>)}</tbody>
    </table></div>
    {!compact && <dl className="bridge-model">
      <div><dt>Rule</dt><dd>Marked EV = modelled EV × (1 + average move of the sector's listed peers over {label})</dd></div>
      <div><dt>Example</dt><dd>{(() => { const r = marks.rows.find((x) => x.change != null && Math.abs(x.change) > 0) ?? marks.rows[0]; return <>{r.name}: {money(r.baseEv)} × (1 {r.change >= 0 ? '+' : '−'} {Math.abs((r.change ?? 0) * 100).toFixed(2)}%) = <b>{money(r.markedEv)}</b></>; })()}</dd></div>
      <div><dt>Check</dt><dd>Sum of sector changes {signed(marks.delta)} = marked {money(marks.markedEv)} − modelled {money(marks.baseEv)}{marks.unpriced ? ` · ${marks.unpriced} sector${marks.unpriced > 1 ? 's' : ''} held at model value (no peer data)` : ''}</dd></div>
      <div><dt>Limits</dt><dd>Peers move one-for-one with no leverage or private-market discount; delayed quotes. A mark, not a valuation.</dd></div>
    </dl>}
  </div>;
}

const VISIT_KEY = 'vls.visit.v1';
const BASE_KEY = 'vls.visit.base.v1';
const read = (store, key) => { try { return JSON.parse(store.getItem(key) ?? 'null'); } catch { return null; } };
const write = (store, key, value) => { try { store.setItem(key, JSON.stringify(value)); } catch { /* storage blocked: the panel just forgets */ } };
const since = (at) => {
  const m = (Date.now() - at) / 6e4;
  return m < 60 ? `${Math.max(1, Math.round(m))} min ago` : m < 2880 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`;
};

// What changed between this visit and the last one on this browser. The comparison point stays fixed for the
// browser session (reloads don't reset it) until "Mark as seen".
export function SinceLastVisit({ pulse, deals, rows }) {
  const [base, setBase] = useState(() => {
    if (typeof window === 'undefined') return null;
    const session = read(window.sessionStorage, BASE_KEY);
    if (session) return session.snapshot;
    const last = read(window.localStorage, VISIT_KEY);
    write(window.sessionStorage, BASE_KEY, { snapshot: last });
    return last;
  });
  const current = useMemo(() => visitSnapshot({ pulse, deals }), [pulse, deals]);
  useEffect(() => { if (typeof window !== 'undefined') write(window.localStorage, VISIT_KEY, current); }, [current]);
  const diff = useMemo(() => sinceLastVisit(base, { pulse, deals, rows }), [base, pulse, deals, rows]);
  const seen = () => { setBase(current); write(window.sessionStorage, BASE_KEY, { snapshot: current }); };

  if (diff.first) return <aside className="visit-card" aria-label="Since your last visit">
    <p><b>Since your last visit</b> · First visit on this browser. From the next visit, this strip lists the new deals, the markets that moved and how the marked portfolio changed in between. Kept only in this browser.</p>
  </aside>;
  const nothing = !diff.newDeals.length && !diff.moves.length;
  return <aside className="visit-card" aria-label="Since your last visit">
    <div className="visit-head">
      <p><b>Since your last visit</b> <span className="muted">{since(diff.at)}{diff.fresh ? '' : ' · same data snapshot'}</span></p>
      {!nothing && <button type="button" className="chip sm" onClick={seen}>Mark as seen</button>}
    </div>
    {nothing ? <p className="muted">Nothing new: same deals, same prices.</p> : <div className="visit-grid">
      <div className="visit-stat"><span>Portfolio, marked</span>{diff.portfolio ? <b className={tone(diff.portfolio.delta)}>{signed(diff.portfolio.delta)}</b> : <b>—</b>}<small>{diff.portfolio ? `${pct(diff.portfolio.change)} of modelled EV, from peer prices then and now` : 'no peer prices to compare'}</small></div>
      <div className="visit-list"><span>{diff.newDeals.length} new deal{diff.newDeals.length === 1 ? '' : 's'}</span>
        {diff.newDeals.length ? <ul>{diff.newDeals.slice(0, 4).map((d) => <li key={d.link}><a href={d.link} target="_blank" rel="noreferrer">{d.title}</a></li>)}{diff.newDeals.length > 4 && <li className="muted">and {diff.newDeals.length - 4} more in Deal flow</li>}</ul> : <p className="muted">None.</p>}</div>
      <div className="visit-list"><span>Biggest moves</span>
        {diff.moves.length ? <ul>{diff.moves.slice(0, 5).map((m) => <li key={m.id}>{m.label} <b className={tone(m.invert ? -m.change : m.change)}>{pct(m.change)}</b></li>)}</ul> : <p className="muted">No price changes.</p>}</div>
    </div>}
  </aside>;
}
