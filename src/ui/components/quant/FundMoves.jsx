// GCC fund moves: the region's sovereign and state funds, read from the headlines.
import React, { useMemo, useState } from 'react';
import { fundMoves, fundSummary } from '../../../engine/funds.js';
import { dealExposure } from '../../../engine/deals.js';
import { portfolioSotp } from '../../../engine/portfolioCases.js';
import { stats } from '../../../engine/pulse.js';
import { Segmented } from '../Dots.jsx';

const DAY = 864e5;
const ACTIONS = ['Buy', 'Sell', 'Raise', 'Partner', 'Launch'];
const TONE = { Buy: 'pos', Sell: 'neg', Raise: 'amber', Partner: '', Launch: '' };
const LISTING = { emaar: 'Emaar', 'emaar-dev': 'Emaar Development', enbd: 'Emirates NBD', dewa: 'DEWA', salik: 'Salik' };
const aedBn = (v) => `AED ${v >= 10 ? Math.round(v) : v.toFixed(v >= 1 ? 1 : 2)}bn`;
const pct = (x) => (x == null ? '—' : `${x >= 0 ? '+' : '−'}${Math.abs(x * 100).toFixed(1)}%`);
const ago = (iso, now) => { const h = (now - Date.parse(iso)) / 36e5; return h < 1 ? 'under 1 h ago' : h < 48 ? `${Math.round(h)} h ago` : `${Math.round(h / 24)} d ago`; };
const SECTORS = portfolioSotp({}, {}).rows.map((r) => ({ id: r.id, name: r.name, baseEv: r.baseEv / 1000 }));

export function FundMoves({ pulse }) {
  const now = pulse ? Date.parse(pulse.generatedAt) : Date.now();
  const all = useMemo(() => (pulse ? fundMoves(pulse.news, { now, windowDays: 90 }) : []), [pulse, now]);
  const summary = useMemo(() => fundSummary(all), [all]);
  const byId = useMemo(() => Object.fromEntries((pulse?.markets ?? []).map((m) => [m.id, { ...m, s: stats(m.series, m) }])), [pulse]);
  const [fund, setFund] = useState('all');
  const [action, setAction] = useState('all');
  const [sort, setSort] = useState('size');
  if (!pulse) return <p className="quant-empty">Market data is loading.</p>;

  const oldest = all.reduce((t, m) => Math.min(t, Date.parse(m.published)), now);
  const span = Math.max(1, Math.round((now - oldest) / DAY));
  const shown = all.filter((m) => (fund === 'all' || m.fund.id === fund) && (action === 'all' || m.action === action))
    .sort(sort === 'size' ? () => 0 : (a, b) => Date.parse(b.published) - Date.parse(a.published));
  const disclosed = all.reduce((s, m) => s + (m.amountAedBn ?? 0), 0);
  const sized = all.filter((m) => m.amountAedBn != null).length;
  const pick = summary.find((f) => f.id === fund);

  return <section className="fund-moves" aria-label="GCC fund moves">
    <header className="fund-head">
      <div>
        <h4>GCC fund moves</h4>
        <p>What PIF, ADIA, Mubadala, ADQ, QIA, KIA, ICD and the Oman Investment Authority are buying, selling, raising and starting, read from {pulse.sources.filter((s) => /Fund moves|Deal flow/.test(s.kind)).length} news searches. Sizes appear only where a headline states one.</p>
      </div>
      <p className="fund-total"><b>{all.length}</b> moves in {span} day{span === 1 ? '' : 's'} of headlines · <b>{sized ? aedBn(disclosed) : '—'}</b> stated across {sized} · <b className="pos">{all.filter((m) => m.action === 'Buy').length}</b> buys · <b className="neg">{all.filter((m) => m.action === 'Sell').length}</b> sells</p>
    </header>
    <div className="fund-body">
      <div className="fund-main">
        <div className="fund-controls">
          <div className="chips" role="group" aria-label="Direction">
            <button type="button" className={`chip ${action === 'all' ? 'on' : ''}`} onClick={() => setAction('all')}>All <span className="muted">{all.length}</span></button>
            {ACTIONS.map((a) => { const n = all.filter((m) => m.action === a).length; return n > 0 && <button type="button" key={a} className={`chip ${action === a ? 'on' : ''}`} onClick={() => setAction(a)}>{a} <span className="muted">{n}</span></button>; })}
            {fund !== 'all' && <button type="button" className="chip on" onClick={() => setFund('all')}>{pick?.name} ×</button>}
          </div>
          <Segmented value={sort} onChange={setSort} label="Sort" options={[['size', 'Biggest first'], ['latest', 'Latest first']]} />
        </div>
        {shown.length === 0 ? <p className="muted">{fund !== 'all' ? `No ${pick?.name} moves in the headlines yet. History builds up from each refresh and is kept for 90 days.` : 'No fund moves match this filter.'}</p> : <ol className="fund-list">
          {shown.map((m) => {
            const exposure = dealExposure(m, SECTORS);
            return <li key={m.link}>
              <div className="fund-line">
                <span className="fund-badge" title={`${m.fund.full}, ${m.fund.country}`}>{m.fund.name}</span>
                <span className={`fund-act ${TONE[m.action]}`}>{m.action}</span>
                <a href={m.link} target="_blank" rel="noreferrer">{m.title}</a>
                <b className={`fund-size ${m.amountAedBn == null ? 'muted' : ''}`}>{m.amountAedBn == null ? 'size not disclosed' : aedBn(m.amountAedBn)}</b>
              </div>
              <p className="fund-meta"><span className={m.status === 'Reported' ? 'amber' : ''}>{m.status === 'Reported' ? 'Reported, not confirmed' : 'Announced'}</span> · target {m.region === 'Not stated' ? 'location not stated' : m.region === 'Abroad' ? 'abroad' : 'in the GCC'} · <bdi>{m.source}</bdi> · {ago(m.published, now)}{m.reports > 1 ? ` · ${m.reports} reports` : ''}</p>
              {(exposure.length > 0 || m.listings.length > 0) && <ul className="deal-impact">
                {exposure.map((e) => <li key={e.id}><b>{e.name}</b> · {Math.round(e.portfolioShare * 100)}% of portfolio EV{e.sizeVsSector != null ? ` · move = ${Math.round(e.sizeVsSector * 100)}% of the sector's value` : ''}</li>)}
                {m.listings.map((id) => byId[id] && <li key={id}><b>{LISTING[id]}</b> · 1D <span className={byId[id].s.d1 >= 0 ? 'pos' : 'neg'}>{pct(byId[id].s.d1)}</span> · 1M <span className={byId[id].s.m1 >= 0 ? 'pos' : 'neg'}>{pct(byId[id].s.m1)}</span></li>)}
              </ul>}
            </li>;
          })}
        </ol>}
      </div>
      <aside className="fund-side" aria-label="Moves by fund">
        <h5>By fund</h5>
        <ul>{summary.map((f) => <li key={f.id}>
          <button type="button" className={fund === f.id ? 'on' : ''} disabled={!f.count} aria-pressed={fund === f.id} onClick={() => setFund(fund === f.id ? 'all' : f.id)}>
            <span><b>{f.name}</b><small>{f.full} · {f.country}</small></span>
            <span className="fund-count">{f.count}</span>
            <span className="fund-split">{f.count ? <><span className="pos">{f.buys} buy</span> <span className="neg">{f.sells} sell</span></> : <span className="muted">none yet</span>}{f.sized ? <small>{aedBn(f.disclosedAedBn)} stated</small> : null}</span>
          </button>
        </li>)}</ul>
      </aside>
    </div>
    <dl className="fund-rules bridge-model">
      <div><dt>Fund</dt><dd>Named in the headline, including "Saudi wealth fund" or "Kuwait wealth fund"; fund-backed vehicles count for their fund.</dd></div>
      <div><dt>Direction</dt><dd>Sell (sells, exits, sale of, new investors), Raise (bonds, sukuk, loans), Buy (acquires, stake in, invests, backs), Partner, Launch.</dd></div>
      <div><dt>One story</dt><dd>Reports of the same fund within 7 days merge when most words match or they share a distinctive name, like Newcastle or xScale.</dd></div>
      <div><dt>Status</dt><dd>"Reported" if any report says seeks, plans, in talks or "report": treat as unconfirmed.</dd></div>
      <div><dt>History</dt><dd>Fund headlines are kept for 90 days from 1 Dec 2026, so the record grows with every refresh.</dd></div>
    </dl>
  </section>;
}
