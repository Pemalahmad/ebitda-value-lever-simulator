// Signal board: what every indicator says on the latest bar, the family-balanced composite, how often
// each call was right on held-out bars, and whether adding indicators actually improved accuracy.
import React, { useMemo } from 'react';
import { FAMILIES, INDICATORS, compositeScores, forwardSelection, hitRate, scoreLabel, scoreVotes, signalBacktest } from '../../../../engine/charts/index.js';
import { Segmented } from '../../Dots.jsx';
import { decimal, pct } from '../QuantChart.jsx';
import { useMarketStudy } from '../gccHistory.js';

const whole = new Intl.NumberFormat('en');
const edgeText = (x) => (x == null ? '—' : `${x > 0 ? '+' : x < 0 ? '−' : ''}${(Math.abs(x) * 100).toFixed(1)} pts`);

/** The same scoring pooled over every bundled listing with full price bars: is a result on one listing luck or a pattern? */
function AllListings({ horizon }) {
  const { data, error } = useMarketStudy('evidence');
  const ev = data?.horizons?.[horizon];
  if (error || !ev) return error ? <p className="quant-note" role="status">{error}</p> : null;
  const best = ev.path[ev.best - 1];
  const all = ev.path.at(-1);
  const name = (id) => INDICATORS.find((x) => x.id === id)?.name ?? id;
  return <div className="signal-study signal-pooled">
    <header><div><h5>Across {data.listings} listings</h5>
      <p>{whole.format(data.bars)} daily bars · each call scored {horizon} bars later on the last {Math.round((1 - data.split) * 100)}% of every history · updated {data.updated}</p></div></header>
    <div className="signal-summary" role="group" aria-label="Pooled evidence">
      <div><span>Always-buy baseline</span><b>{rate(ev.baseline)}</b><small>{whole.format(ev.baseline.calls)} windows</small></div>
      <div><span>Best single indicator</span><b>{rate(ev.path[0].holdout)}</b><small>{name(ev.path[0].added)} · {edgeText(ev.path[0].holdout.rate - ev.baseline.rate)}</small></div>
      <div><span>Best set · {ev.best} indicator{ev.best === 1 ? '' : 's'}</span><b>{rate(best.holdout)}</b><small>{edgeText(best.holdout.rate - ev.baseline.rate)} against the baseline</small></div>
      <div><span>All {INDICATORS.length} together</span><b className={all.holdout.rate < ev.baseline.rate ? 'chart-down' : 'chart-up'}>{rate(all.holdout)}</b><small>{edgeText(all.holdout.rate - ev.baseline.rate)} against the baseline</small></div>
    </div>
    <table>
      <thead><tr><th scope="col">Indicator</th><th scope="col">Holdout hit rate</th><th scope="col">Against always buying</th><th scope="col">Holdout calls</th><th scope="col">Added at step</th></tr></thead>
      <tbody>{ev.indicators.map((x) => <tr key={x.id}><th scope="row">{name(x.id)}</th><td>{rate(x.holdout)}</td>
        <td className={x.edge > 0 ? 'chart-up' : x.edge < 0 ? 'chart-down' : ''}>{edgeText(x.edge)}</td><td>{whole.format(x.holdout.calls)}</td>
        <td>{ev.path.find((s) => s.added === x.id)?.count ?? '—'}</td></tr>)}</tbody>
    </table>
    <p className="signal-verdict" role="status">{all.holdout.rate <= best.holdout.rate && ev.best < INDICATORS.length
      ? `Pooled, the hit rate peaks at ${ev.best} indicator${ev.best === 1 ? '' : 's'} and all ${INDICATORS.length} score ${edgeText(all.holdout.rate - ev.baseline.rate)} against always buying. `
      : `Pooled, the full set scores ${edgeText(all.holdout.rate - ev.baseline.rate)} against always buying. `}
      {Math.abs(best.holdout.rate - ev.baseline.rate) < 0.02 ? 'No indicator or set is more than 2 points from the baseline: on these markets the rules describe the chart but do not predict direction on their own.' : 'An edge of a few points over this many calls is worth testing further with costs.'}
      {data.skipped > 0 && ` ${data.skipped} listing${data.skipped === 1 ? ' is' : 's are'} left out (closing prices only, or under 260 bars).`}</p>
  </div>;
}

const HORIZONS = [['5', '5 bars'], ['10', '10 bars'], ['20', '20 bars']];
const CALL = { 1: ['Buy', 'chart-up'], 0: ['Neutral', ''], [-1]: ['Sell', 'chart-down'] };
const dayLabel = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const rate = (r) => (r?.rate == null ? '—' : pct(r.rate));
const signed = (x) => `${x > 0 ? '+' : x < 0 ? '−' : ''}${decimal(Math.abs(x))}`;

export function SignalBoard({ bars, signals, chosen, onChosen, horizon, onHorizon, split, costBps, slippageBps, unit }) {
  const last = bars.length - 1;
  const h = Number(horizon);
  const opts = { horizon: h, split };
  const scores = useMemo(() => compositeScores(signals, chosen), [signals, chosen]);
  const rows = useMemo(() => INDICATORS.map((x) => ({ ...x, vote: signals[x.id].votes[last], reading: signals[x.id].read(last),
    hits: hitRate(bars, signals[x.id].votes, opts) })), [signals, bars, last, h, split]);
  const composite = useMemo(() => hitRate(bars, scoreVotes(scores), opts), [bars, scores, h, split]);
  const baseline = useMemo(() => hitRate(bars, bars.map(() => 1), opts), [bars, h, split]);
  const test = useMemo(() => signalBacktest(bars, scores, { costBps, slippageBps, split }), [bars, scores, costBps, slippageBps, split]);
  const path = useMemo(() => forwardSelection(bars, signals, opts), [bars, signals, h, split]);
  const best = path.reduce((b, step, k) => ((step.holdout.rate ?? -1) > (path[b].holdout.rate ?? -1) ? k : b), 0);
  const score = scores[last];
  const counts = rows.filter((r) => chosen.includes(r.id)).reduce((c, r) => ({ ...c, [r.vote]: (c[r.vote] ?? 0) + 1 }), {});
  const holdoutFrom = bars[Math.floor(bars.length * split)]?.time;
  const toggle = (id) => onChosen(chosen.includes(id) ? chosen.filter((x) => x !== id) : [...chosen, id]);
  const allOn = chosen.length === INDICATORS.length;
  const all = path.at(-1);

  return <section className="quant-charts-backtest quant-signal-board" aria-label="Signal board">
    <header><div><h5>Signal board</h5>
      <p>{unit} bars · each call scored {h} bars later · holdout from {holdoutFrom ? dayLabel.format(holdoutFrom) : '—'} · {chosen.length} of {INDICATORS.length} indicators in the composite</p></div>
      <Segmented label="Scoring horizon" value={horizon} options={HORIZONS} onChange={onHorizon} /></header>

    <div className="signal-summary" role="group" aria-label="Composite signal">
      <div><span>Composite now</span><b className={score >= .2 ? 'chart-up' : score <= -.2 ? 'chart-down' : ''}>{scoreLabel(score)}</b><small>score {signed(score)} on −1 to +1</small></div>
      <div><span>Calls now</span><b>{counts[1] ?? 0} buy · {counts[-1] ?? 0} sell</b><small>{counts[0] ?? 0} neutral</small></div>
      <div><span>Composite holdout hit rate</span><b>{rate(composite.holdout)}</b><small>always-buy baseline {rate(baseline.holdout)} · {composite.holdout.calls} calls</small></div>
      <div><span>Composite long/flat, holdout</span><b className={test.holdout.netReturn < 0 ? 'chart-down' : 'chart-up'}>{pct(test.holdout.netReturn)}</b><small>buy and hold {pct(test.holdout.benchmark)} · after costs</small></div>
    </div>

    <table>
      <thead><tr><th scope="col">Indicator</th><th scope="col">Reading</th><th scope="col">Call</th><th scope="col">Holdout hit rate</th><th scope="col">Calls</th><th scope="col">In composite</th></tr></thead>
      {FAMILIES.map(([family, familyName]) => <tbody key={family}>
        <tr className="signal-family"><th scope="rowgroup" colSpan={6}>{familyName}</th></tr>
        {rows.filter((r) => r.family === family).map((r) => {
          const [word, cls] = CALL[r.vote];
          return <tr key={r.id}><th scope="row" title={r.rule}>{r.name}</th><td>{r.reading}</td><td className={cls}>{word}</td>
            <td className={r.hits.holdout.rate != null && baseline.holdout.rate != null && r.hits.holdout.rate > baseline.holdout.rate ? 'chart-up' : ''}>{rate(r.hits.holdout)}</td>
            <td>{r.hits.holdout.calls}</td>
            <td><input type="checkbox" checked={chosen.includes(r.id)} onChange={() => toggle(r.id)} aria-label={`Use ${r.name} in the composite`} /></td></tr>;
        })}
      </tbody>)}
    </table>

    <div className="signal-study">
      <header><div><h5>Does adding indicators help?</h5>
        <p>Each step adds the indicator that most improves the <b>training</b> hit rate; the holdout column is what that set did on bars it never saw.</p></div>
        <div className="row-actions">
          <button type="button" className="btn" onClick={() => onChosen(path[best].ids)}>Use the best holdout set ({best + 1})</button>
          <button type="button" className="btn" disabled={allOn} onClick={() => onChosen(INDICATORS.map((x) => x.id))}>Use all {INDICATORS.length}</button>
        </div></header>
      <table>
        <thead><tr><th scope="col">Indicators</th><th scope="col">Added</th><th scope="col">Training hit rate</th><th scope="col">Holdout hit rate</th><th scope="col">Holdout calls</th></tr></thead>
        <tbody>{path.map((step, k) => <tr key={step.added} className={k === best ? 'signal-best' : ''}>
          <th scope="row">{k + 1}</th><td>{INDICATORS.find((x) => x.id === step.added).name}</td>
          <td>{rate(step.train)}</td><td>{rate(step.holdout)}{k === best ? ' · best' : ''}</td><td>{step.holdout.calls}</td></tr>)}</tbody>
      </table>
      <p className="signal-verdict" role="status">On this listing the holdout hit rate peaks at {best + 1} indicator{best ? 's' : ''} ({rate(path[best].holdout)}); all {INDICATORS.length} together score {rate(all.holdout)}, against {rate(baseline.holdout)} for always buying.
        {all.holdout.rate != null && path[best].holdout.rate != null && all.holdout.rate < path[best].holdout.rate
          ? ' More indicators did not make the calls more accurate here: most of them read the same price moves, so extra ones add noise and fit the past.'
          : ' Here the full set held up on unseen bars; check it on other listings and horizons before relying on it.'}</p>
    </div>

    <AllListings horizon={h} />

    <details><summary>How calls are made and scored</summary>
      {INDICATORS.map((x) => <p key={x.id}><b>{x.name}:</b> {x.rule}</p>)}
      <p><b>Composite:</b> votes are averaged inside each family (trend, momentum, volatility, volume, market structure), then across families, so five trend indicators count as one trend reading. A score of +0.2 or more is a buy call, −0.2 or less a sell call, and between is neutral (+0.5 / −0.5 read as strong).</p>
      <p><b>Hit rate:</b> a buy (sell) call on a bar is right when the close {h} bars later is higher (lower). Neutral bars are not calls. Training is the first {pct(split)} of the history and holdout the rest; only the holdout says anything about future use. The always-buy baseline is the share of {h}-bar windows that rose: in a rising stock any bullish reading looks right more than half the time.</p>
      <p><b>Long/flat test:</b> long the next bar while the composite score is +0.2 or more, otherwise in cash; each switch pays the fees and slippage set below. Indicators are computed only from bars up to the call. This is research, not investment advice.</p>
    </details>
  </section>;
}
