// GCC fund moves: the region's sovereign and state funds, read from the headlines.
import React, { useMemo, useState } from 'react';
import { fundMoves, fundSummary } from '../../../engine/funds.js';
import { dealExposure } from '../../../engine/deals.js';
import { portfolioSotp } from '../../../engine/portfolioCases.js';
import { stats } from '../../../engine/pulse.js';
import { Segmented } from '../Dots.jsx';
import { AlertMark, useAlerts } from '../AlertRules.jsx';

const DAY = 864e5;
const ACTIONS = ['Buy', 'Sell', 'Raise', 'Partner', 'Launch'];
const TONE = { Buy: 'pos', Sell: 'neg', Raise: 'amber', Partner: '', Launch: '' };
const LISTING = { emaar: 'Emaar', 'emaar-dev': 'Emaar Development', enbd: 'Emirates NBD', dewa: 'DEWA', salik: 'Salik' };
const aedBn = (v) => `AED ${v >= 10 ? Math.round(v) : v.toFixed(v >= 1 ? 1 : 2)}bn`;
const pct = (x) => (x == null ? '—' : `${x >= 0 ? '+' : '−'}${Math.abs(x * 100).toFixed(1)}%`);
const ago = (iso, now) => { const h = (now - Date.parse(iso)) / 36e5; return h < 1 ? 'under 1 h ago' : h < 48 ? `${Math.round(h)} h ago` : `${Math.round(h / 24)} d ago`; };
const ROWS = portfolioSotp({}, {}).rows.map((r) => ({ id: r.id, name: r.name, baseEv: r.baseEv }));
const SECTORS = ROWS.map((r) => ({ ...r, baseEv: r.baseEv / 1000 }));

export function FundMoves({ pulse }) {
  const now = pulse ? Date.parse(pulse.generatedAt) : Date.now();
  const all = useMemo(() => (pulse ? fundMoves(pulse.news, { now, windowDays: 90 }) : []), [pulse, now]);
  const summary = useMemo(() => fundSummary(all), [all]);
  const byId = useMemo(() => Object.fromEntries((pulse?.markets ?? []).map((m) => [m.id, { ...m, s: stats(m.series, m) }])), [pulse]);
  const [fund, setFund] = useState('all');
  const [action, setAction] = useState('all');
  const [sort, setSort] = useState('size');
  const alerted = useAlerts(pulse, ROWS).targets.funds;
  if (!pulse) return <p className="quant-empty">Market data is loading.</p>;

  const oldest = all.reduce((t, m) => Math.min(t, Date.parse(m.published)), now);
  const span = Math.max(1, Math.round((now - oldest) / DAY));
  const shown = all.filter((m) => (fund === 'all' || m.fund.id === fund) && (action === 'all' || m.action === action))
    .sort(sort === 'size' ? () => 0 : (a, b) => Date.parse(b.published) - Date.parse(a.published));
  const disclosed = all.reduce((s, m) => s + (m.amountAedBn ?? 0), 0);
  const sized = all.filter((m) => m.amountAedBn != null).length;
  const pick = summary.find((f) => f.id === fund);

  const busiest = summary[0];
  const biggest = all.find((m) => m.amountAedBn != null);
  const sentence = all.length
    ? `moves by GCC sovereign funds in ${span} day${span === 1 ? '' : 's'} of headlines. ${busiest.count ? `${busiest.name} is the busiest with ${busiest.count}.` : ''} ${biggest ? `Largest stated: ${biggest.fund.name}, ${aedBn(biggest.amountAedBn)}.` : 'No headline states a size yet.'}`
    : 'fund moves in the headlines yet. History builds up with each refresh and is kept for 90 days.';
  const count = (a) => all.filter((m) => m.action === a).length;

  return <div className="quant-experiment study fund-moves">
    <div className="quant-visual">
      <header className="study-head">
        <h3>GCC fund moves</h3>
        <p className="study-answer"><strong>{all.length}</strong><span>{sentence}</span></p>
      </header>
      <dl className="quant-readout study-figures">
        <div><dt>Buys</dt><dd className="pos">{count('Buy')}</dd></div>
        <div><dt>Sells</dt><dd className="neg">{count('Sell')}</dd></div>
        <div><dt>Raises</dt><dd>{count('Raise')}</dd></div>
        <div><dt>Reported, not confirmed</dt><dd>{all.filter((m) => m.status === 'Reported').length}</dd></div>
        <div><dt>Stated size</dt><dd>{sized ? aedBn(disclosed) : '—'}<small> in {sized} of {all.length}</small></dd></div>
      </dl>
      <section className="study-controls fund-controls" aria-label="Fund move filters">
        <div className="fund-tiles" role="group" aria-label="Funds">
          {summary.map((f) => <button key={f.id} type="button" className={`fund-tile ${fund === f.id ? 'on' : ''}`} disabled={!f.count} aria-pressed={fund === f.id}
            title={`${f.full}, ${f.country}`} onClick={() => setFund(fund === f.id ? 'all' : f.id)}>
            <span className="fund-tile-top"><b>{f.name}</b><span>{f.count}</span></span>
            <small>{f.count ? <><span className="pos">{f.buys} buy</span> · <span className="neg">{f.sells} sell</span>{f.sized ? ` · ${aedBn(f.disclosedAedBn)}` : ''}</> : 'none yet'}</small>
          </button>)}
        </div>
        <div className="fund-filter-row">
          <div className="chips" role="group" aria-label="Direction">
            <button type="button" className={`chip ${action === 'all' ? 'on' : ''}`} onClick={() => setAction('all')}>All <span className="muted">{all.length}</span></button>
            {ACTIONS.map((a) => { const n = count(a); return n > 0 && <button type="button" key={a} className={`chip ${action === a ? 'on' : ''}`} onClick={() => setAction(a)}>{a} <span className="muted">{n}</span></button>; })}
            {fund !== 'all' && <button type="button" className="chip on" onClick={() => setFund('all')}>{pick?.name} ×</button>}
          </div>
          <Segmented value={sort} onChange={setSort} label="Sort" options={[['size', 'Biggest first'], ['latest', 'Latest first']]} />
        </div>
      </section>
      {shown.length === 0 ? <p className="study-note">No fund moves match this filter.</p> : <ol className="fund-list">
        {shown.map((m) => {
          const exposure = dealExposure(m, SECTORS);
          return <li key={m.link}>
            <div className="fund-line">
              <span className="fund-badge" title={`${m.fund.full}, ${m.fund.country}`}>{m.fund.name}</span>
              <span className={`fund-act ${TONE[m.action]}`}>{m.action}</span>
              <a href={m.link} target="_blank" rel="noreferrer">{m.title}</a>
              <b className={`fund-size ${m.amountAedBn == null ? 'muted' : ''}`}>{m.amountAedBn == null ? 'size not disclosed' : aedBn(m.amountAedBn)}</b>
            </div>
            <p className="fund-meta">{alerted.has(m.link) && <><AlertMark />{' '}</>}<span className={m.status === 'Reported' ? 'amber' : ''}>{m.status === 'Reported' ? 'Reported, not confirmed' : 'Announced'}</span> · target {m.region === 'Not stated' ? 'location not stated' : m.region === 'Abroad' ? 'abroad' : 'in the GCC'} · <bdi>{m.source}</bdi> · {ago(m.published, now)}{m.reports > 1 ? ` · ${m.reports} reports` : ''}</p>
            {(exposure.length > 0 || m.listings.length > 0) && <ul className="fund-impact">
              {exposure.map((e) => <li key={e.id}><b>{e.name}</b> · {Math.round(e.portfolioShare * 100)}% of portfolio EV{e.sizeVsSector != null ? ` · move = ${Math.round(e.sizeVsSector * 100)}% of the sector's value` : ''}</li>)}
              {m.listings.map((id) => byId[id] && <li key={id}><b>{LISTING[id]}</b> · 1D <span className={byId[id].s.d1 >= 0 ? 'pos' : 'neg'}>{pct(byId[id].s.d1)}</span> · 1M <span className={byId[id].s.m1 >= 0 ? 'pos' : 'neg'}>{pct(byId[id].s.m1)}</span></li>)}
            </ul>}
          </li>;
        })}
      </ol>}
      <details className="fund-rules">
        <summary>How moves are read</summary>
        <dl>
          <div><dt>Fund</dt><dd>Named in the headline, including "Saudi wealth fund" or "Kuwait wealth fund"; fund-backed vehicles count for their fund.</dd></div>
          <div><dt>Direction</dt><dd>Sell (sells, exits, sale of, new investors), Raise (bonds, sukuk, loans), Buy (acquires, stake in, invests, backs), Partner, Launch.</dd></div>
          <div><dt>One story</dt><dd>Reports of the same fund within 7 days merge when most words match, the size matches, or they share a distinctive name such as Newcastle or xScale.</dd></div>
          <div><dt>Status</dt><dd>"Reported, not confirmed" if any report says seeks, plans, in talks or "report".</dd></div>
          <div><dt>Sources</dt><dd>{pulse.sources.filter((x) => /Fund moves|Deal flow/.test(x.kind)).length} news searches; fund headlines kept for 90 days from 1 Dec 2026. Sizes only where a headline states one.</dd></div>
        </dl>
      </details>
    </div>
  </div>;
}
