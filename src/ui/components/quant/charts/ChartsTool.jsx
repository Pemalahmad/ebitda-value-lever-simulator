// Charts & signals: the Quant Lab's main trading chart on bundled GCC history, with indicator overlays,
// a selectable lower indicator pane, smart-money overlays, the signal board and fixed-rule setup backtests.
import React, { useEffect, useMemo, useState } from 'react';
import { decodeGccBars, GCC_COUNTRIES, GCC_EQUITY_VENUES } from '../../../../engine/gccMarket.js';
import { resample, chartContext, volumeProfile, levelsAt, confluenceZones, smcTargets,
  htfSweepCisd, runSetups, SETUP_FAMILIES, INDICATORS, indicatorSignals, compositeScores, scoreVotes } from '../../../../engine/charts/index.js';
import { SignalBoard } from './SignalBoard.jsx';
import { Segmented } from '../../Dots.jsx';
import { Select, Slider, decimal, pct } from '../QuantChart.jsx';
import { ChartCanvas } from './ChartCanvas.jsx';
import { ListingPicker } from '../ListingPicker.jsx';
import { onNavigation } from '../../../navigation.js';
import { initialView, visibleRange } from './viewport.js';

// Charts need open, high and low prices; Oman's source publishes closes only, so it is backtested in Market Replay.
const MARKETS = GCC_COUNTRIES.filter(([id]) => id !== 'OM').map(([id, name]) => [id, name]);
const withCandles = (catalog) => catalog?.instruments.filter((item) => item.ohlc !== false);
const TIMEFRAMES = [['D', '1D'], ['W', '1W'], ['M', '1M']];
export const CHART_LAYERS = [
  ['ema', 'EMA 20 / 50 / 200'], ['bollinger', 'Bollinger bands 20, 2'], ['supertrend', 'Supertrend 10, 3'], ['flips', 'Composite buy / sell flips'],
  ['profile', 'Volume profile'], ['liquidity', 'Liquidity pools (clusters of equal highs and lows)'], ['levels', 'Key levels'],
  ['smc', 'Smart-money structure (SMC): breaks, order blocks, gaps'], ['zones', 'Target zones where levels cluster'], ['targets', 'Targets for the latest setup'],
  ['cisd', 'Weekly sweep + change in state of delivery (CISD)'], ['trades', 'Backtest trades'],
];
export const PANES = [['none', 'None'], ['rsi', 'RSI 14'], ['macd', 'MACD 12/26/9'], ['stoch', 'Stochastic 14, 3'], ['adx', 'ADX / DMI 14'], ['obv', 'On-balance volume']];
export const CHART_DEFAULTS = { country: 'AE', id: 'ae-EMAAR', timeframe: 'D', costBps: 8, slippageBps: 5, split: .65, pane: 'macd', horizon: '10',
  chosen: INDICATORS.map((x) => x.id),
  layers: { ema: true, bollinger: false, supertrend: false, flips: false, profile: true, liquidity: true, levels: false, smc: true, zones: true, targets: true, cisd: true, trades: false } };

// Lower-pane definitions from the indicator series.
function paneFor(kind, sig) {
  switch (kind) {
    case 'rsi': return { title: 'RSI 14', min: 0, max: 100, guides: [30, 50, 70], lines: [{ values: sig.rsi.series.rsi, tone: 'text' }] };
    case 'macd': return { title: 'MACD 12/26/9', guides: [0], hist: sig.macd.series.hist,
      lines: [{ values: sig.macd.series.macd, tone: 'accent' }, { values: sig.macd.series.signal, tone: 'signal' }] };
    case 'stoch': return { title: 'Stochastic 14, 3', min: 0, max: 100, guides: [20, 50, 80],
      lines: [{ values: sig.stoch.series.k, tone: 'accent' }, { values: sig.stoch.series.d, tone: 'signal' }] };
    case 'adx': return { title: 'ADX 14 · +DI · −DI', min: 0, max: 100, guides: [20, 40],
      lines: [{ values: sig.adx.series.adx, tone: 'text' }, { values: sig.adx.series.plus, tone: 'up' }, { values: sig.adx.series.minus, tone: 'down' }] };
    case 'obv': return { title: 'On-balance volume · 20 EMA', lines: [{ values: sig.obv.series.obv, tone: 'text' }, { values: sig.obv.series.obvEma, tone: 'signal' }] };
    default: return null;
  }
}
const LEVEL_NAMES = { 'swing-high': 'Swing high', 'swing-low': 'Swing low', poc: 'POC', vah: 'Value high', val: 'Value low',
  'week-high': 'Prior week high', 'week-low': 'Prior week low', 'month-high': 'Prior month high', 'month-low': 'Prior month low', round: 'Round number' };
const TARGET_NAMES = { liquidity: 'Liquidity', fvg: 'Fair-value gap', 'order-block': 'Order block', zone: 'Confluence zone' };
const dayLabel = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const fmt = [2, 3, 4].map((d) => new Intl.NumberFormat('en', { minimumFractionDigits: d, maximumFractionDigits: d }));
const price = (v) => fmt[v >= 10 ? 0 : v >= 1 ? 1 : 2].format(v);
const ID = /^[a-z]{2}-[A-Z0-9]{1,12}$/;

async function historyJson(file, signal) {
  const response = await fetch(`${import.meta.env.BASE_URL}market-history/${file}`, { signal });
  if (!response.ok) throw new Error('Historical prices could not be loaded.');
  return response.json();
}

function useListing(id, attempt) {
  const [catalog, setCatalog] = useState(null);
  const [state, setState] = useState({ loading: true });
  useEffect(() => {
    if (catalog) return undefined;
    const controller = new AbortController();
    setState({ loading: true });
    historyJson('catalog.json', controller.signal).then((data) => {
      if (!Array.isArray(data?.instruments)) throw new Error('Missing archive catalog.');
      setCatalog(data);
    }).catch(() => { if (!controller.signal.aborted) setState({ error: 'Market history is unavailable.' }); });
    return () => controller.abort();
  }, [attempt, catalog]);
  useEffect(() => {
    if (!catalog) return undefined;
    const instrument = catalog.instruments.find((item) => item.id === id);
    if (!instrument || !ID.test(id)) { setState({ error: 'Unknown listing.' }); return undefined; }
    const controller = new AbortController();
    setState({ loading: true });
    historyJson(`${id}.json`, controller.signal)
      .then((rows) => setState({ instrument, bars: decodeGccBars(rows, instrument) }))
      .catch((error) => { if (!controller.signal.aborted) setState({ error: error.message }); });
    return () => controller.abort();
  }, [catalog, id, attempt]);
  return { catalog, ...state };
}

const live = (i, ...marks) => marks.every((m) => m == null || m > i);

export function ChartsTool({ settings: s, update }) {
  const [attempt, setAttempt] = useState(0);
  const listing = useListing(s.id, attempt);
  const daily = listing.bars;
  const bars = useMemo(() => (!daily ? null : s.timeframe === 'D' ? daily : resample(daily, s.timeframe)), [daily, s.timeframe]);
  // The view belongs to one bar series: a new listing or timeframe starts from its own latest
  // 120 bars in the same render, never from the previous series' range.
  const [viewState, setViewState] = useState({ bars: null, view: null });
  const view = !bars ? null : viewState.bars === bars ? viewState.view : initialView(bars.length);
  const setView = (next) => setViewState({ bars, view: next });
  const [paneShare, setPaneShare] = useState(.22);
  const [period, setPeriod] = useState('holdout');
  const [family, setFamily] = useState('cisd');

  const ctx = useMemo(() => (bars ? chartContext(bars) : null), [bars]);
  const signals = useMemo(() => (bars && bars.length >= 30 ? indicatorSignals(bars) : null), [bars]);
  const chosen = s.chosen ?? CHART_DEFAULTS.chosen;
  const scores = useMemo(() => (signals ? compositeScores(signals, chosen) : null), [signals, chosen]);
  const cisd = useMemo(() => (daily && s.timeframe === 'D' ? htfSweepCisd(daily, 'W') : []), [daily, s.timeframe]);
  const backtests = useMemo(() => (daily ? runSetups(daily, { costBps: s.costBps, slippageBps: s.slippageBps, split: s.split }) : null),
    [daily, s.costBps, s.slippageBps, s.split]);
  const last = bars ? bars.length - 1 : -1;
  const enough = bars && bars.length >= 30;
  const levels = useMemo(() => (enough ? levelsAt(bars, last, ctx) : []), [bars, ctx, enough, last]);
  const zones = useMemo(() => (enough ? confluenceZones(levels, ctx.atr[last] ?? 0) : []), [levels, ctx, enough, last]);

  // Latest setups with their targets, newest first.
  const active = useMemo(() => {
    if (!enough) return [];
    const list = [];
    for (const setup of cisd.slice(-3)) list.push({ index: setup.cisdIndex, side: setup.side === 'bull' ? 'long' : 'short', label: 'HTF sweep + CISD', stop: setup.sweepExtreme });
    for (const e of ctx.events.slice(-3)) list.push({ index: e.index, side: e.side === 'bull' ? 'long' : 'short', label: e.kind, stop: null });
    for (const p of ctx.pools.filter((x) => x.swept != null).slice(-2)) list.push({ index: p.swept, side: p.side === 'sell' ? 'long' : 'short', label: 'Liquidity sweep', stop: null });
    return list.sort((a, b) => b.index - a.index).slice(0, 5).map((item) => ({
      ...item,
      targets: smcTargets({ side: item.side, entry: bars[item.index].close, i: item.index }, { ...ctx, zones: item.index === last ? zones : [] }),
    }));
  }, [enough, cisd, ctx, bars, last, zones]);

  const overlays = useMemo(() => {
    if (!bars || !view || !ctx) return {};
    const on = s.layers;
    const [from, to] = visibleRange(bars, view);
    const out = { lines: [], marks: [], boxes: [], zones: [], series: [], summary: [] };
    if (on.profile) out.profile = volumeProfile(bars.slice(from, to));
    if (signals) {
      const sig = signals;
      if (on.ema) out.series.push({ values: sig.emaCross.series.ema20, tone: 'accent' }, { values: sig.emaCross.series.ema50, tone: 'signal' },
        { values: sig.ema200.series.ema200, tone: 'text', width: 1.8 });
      if (on.bollinger) out.series.push({ values: sig.bollinger.series.upper, tone: 'muted', dash: true }, { values: sig.bollinger.series.mid, tone: 'muted' },
        { values: sig.bollinger.series.lower, tone: 'muted', dash: true });
      if (on.supertrend) {
        const { line, dir } = sig.supertrend.series;
        out.series.push({ values: line.map((v, i) => (dir[i] === 1 ? v : null)), tone: 'up', width: 1.6 },
          { values: line.map((v, i) => (dir[i] === -1 ? v : null)), tone: 'down', width: 1.6 });
      }
      out.pane = paneFor(s.pane ?? 'macd', sig);
      if (on.flips && scores) {
        const calls = scoreVotes(scores);
        for (let i = Math.max(1, from); i < to; i += 1) {
          if (calls[i] === calls[i - 1] || calls[i] === 0) continue;
          out.marks.push({ index: i, price: calls[i] === 1 ? bars[i].low : bars[i].high, label: calls[i] === 1 ? 'Buy' : 'Sell', tone: calls[i] === 1 ? 'up' : 'down', placement: calls[i] === 1 ? 'below' : 'above' });
        }
      }
      if (scores) out.summary.push(`Composite signal ${decimal(scores[last])} of ${chosen.length} indicators`);
    }
    if (on.liquidity) {
      // Untouched pools: the three nearest to price on each side, only the nearest labelled.
      const close = bars[last].close;
      const open = ctx.pools.filter((p) => live(last, p.swept, p.broken, p.superseded) && p.known <= last);
      for (const side of ['buy', 'sell']) {
        const near = open.filter((p) => p.side === side).sort((a, b) => Math.abs(a.price - close) - Math.abs(b.price - close)).slice(0, 3);
        near.forEach((p, k) => {
          out.lines.push({ price: p.price, from: p.members[0], tone: 'muted', dash: true, label: k === 0 ? (side === 'buy' ? 'Buy-side liquidity' : 'Sell-side liquidity') : null });
          out.summary.push(`${side === 'buy' ? 'Buy' : 'Sell'}-side liquidity at ${price(p.price)}`);
        });
      }
      for (const p of ctx.pools) {
        if (p.swept != null) out.marks.push({ index: p.swept, price: p.side === 'buy' ? bars[p.swept].high : bars[p.swept].low, label: 'Sweep', tone: 'signal', placement: p.side === 'buy' ? 'above' : 'below' });
      }
    }
    if (on.levels) for (const l of levels) { out.lines.push({ price: l.price, tone: 'muted', label: LEVEL_NAMES[l.type] }); out.summary.push(`${LEVEL_NAMES[l.type]} ${price(l.price)}`); }
    if (on.smc) {
      for (const e of ctx.events) out.marks.push({ index: e.index, price: e.side === 'bull' ? bars[e.index].high : bars[e.index].low, label: e.kind, tone: e.side === 'bull' ? 'up' : 'down', placement: e.side === 'bull' ? 'above' : 'below' });
      // Boxes end where price mitigated or invalidated them; only a few live ones run to the edge.
      const ends = (b) => [b.mitigated, b.invalidated].filter((x) => x != null);
      const blocks = ctx.blocks.filter((b) => b.index >= from - 60 && b.index < to);
      const liveBlocks = blocks.filter((b) => !ends(b).length).slice(-4);
      for (const b of blocks) {
        const end = ends(b).length ? Math.min(...ends(b)) : null;
        if (end == null && !liveBlocks.includes(b)) continue;
        out.boxes.push({ from: b.index, to: end, top: b.top, bottom: b.bottom, tone: b.side === 'bull' ? 'up' : 'down' });
      }
      for (const g of ctx.fvgs.filter((x) => x.filled == null && x.index < to).slice(-4)) out.boxes.push({ from: g.index, to: null, top: g.top, bottom: g.bottom, tone: g.side === 'bull' ? 'up' : 'down' });
    }
    if (on.zones) for (const z of zones) { out.zones.push({ top: z.top, bottom: z.bottom, tone: 'signal' }); out.summary.push(`Target zone ${price(z.bottom)}–${price(z.top)} (${z.types.length} levels)`); }
    if (on.targets && active[0]) active[0].targets.forEach((t, k) => out.lines.push({ price: t.price, from: active[0].index, tone: 'signal', dash: true, label: `Target ${k + 1} · ${TARGET_NAMES[t.kind]}` }));
    if (on.cisd) for (const c of cisd) out.marks.push({ index: c.cisdIndex, price: c.side === 'bull' ? bars[c.cisdIndex].low : bars[c.cisdIndex].high, label: 'Sweep → CISD', tone: 'signal', placement: c.side === 'bull' ? 'below' : 'above' });
    if (on.trades && s.timeframe === 'D' && backtests) {
      const fam = backtests.find((f) => f.family === family);
      out.trades = fam.trades.map((t) => ({ ...t, win: t.r > 0 }));
    }
    return out;
  }, [bars, view, ctx, s.layers, s.timeframe, s.pane, signals, scores, chosen, levels, zones, active, cisd, last, backtests, family]);

  const venue = listing.instrument ? GCC_EQUITY_VENUES[listing.instrument.venue] : null;
  const chooseCountry = (value) => {
    const first = listing.catalog?.instruments.find((item) => item.country === value);
    update('country', value);
    if (first) update('id', first.id);
  };
  const chooseListing = (instrument) => { update('country', instrument.country); update('id', instrument.id); };
  useEffect(() => onNavigation(['listing'], ({ listing: next }) => {
    const [country] = next.split('-');
    update('country', country.toUpperCase());
    update('id', next);
  }), []);
  const toggle = (key) => update('layers', { ...s.layers, [key]: !s.layers[key] });
  const tfName = { D: 'daily', W: 'weekly', M: 'monthly' }[s.timeframe];
  const label = bars && listing.instrument ? `${listing.instrument.symbol} ${tfName} candles on ${venue.name}, last close ${price(bars[last].close)} ${venue.currency} on ${dayLabel.format(bars[last].time)}` : 'Loading chart';

  return <div className="quant-charts">
    <section className="quant-charts-stage" aria-label="Chart">
      <header className="quant-charts-head">
        <div>
          <span className="quant-charts-venue">{venue ? `${venue.name} · ${venue.currency} · ${TIMEFRAMES.find(([id]) => id === s.timeframe)[1]}` : 'GCC market history'}</span>
          <h4>{listing.instrument?.symbol ?? 'Charts'}<small>{listing.instrument?.name}</small></h4>
        </div>
        <Segmented label="Chart timeframe" value={s.timeframe} options={TIMEFRAMES} onChange={(v) => update('timeframe', v)} />
      </header>
      {bars && view ? <ChartCanvas bars={bars} overlays={overlays} view={view} onView={setView} height={540} label={label}
        paneShare={paneShare} onPaneShare={setPaneShare} />
        : <div className="quant-charts-placeholder" role={listing.error ? 'alert' : 'status'}>{listing.error ?? 'Loading market history…'}
          {listing.error && <button type="button" className="btn" onClick={() => setAttempt((n) => n + 1)}>Try again</button>}</div>}
      <p className="quant-charts-hint">Click the chart, then scroll to zoom (or pinch), drag to pan, use the arrow keys and + / −; double-click to reset.
        {s.timeframe !== 'D' && ' HTF sweep + CISD and backtest trades confirm on daily bars; switch to 1D to see them.'}
        {bars && !enough && ' Not enough history on this timeframe for indicators, levels and zones.'}</p>
    </section>
    <aside className="quant-charts-side" aria-label="Chart settings">
      <div className="quant-charts-group">
        <Select label="Market" value={s.country} options={MARKETS} onChange={chooseCountry} />
        <ListingPicker instruments={withCandles(listing.catalog)} value={s.id} country={s.country} onChange={chooseListing} />
        <p className="quant-charts-note">Oman listings have daily closes only, so they are in Market Replay and Strategy research.</p>
      </div>
      <div className="quant-charts-group">
        <Select label="Lower indicator pane" value={s.pane ?? 'macd'} options={PANES} onChange={(v) => update('pane', v)} />
      </div>
      <fieldset className="quant-charts-group quant-charts-layers"><legend>On the chart</legend>
        {CHART_LAYERS.map(([key, name]) => <label key={key}><input type="checkbox" checked={!!s.layers[key]} onChange={() => toggle(key)} />{name}</label>)}
      </fieldset>
      <div className="quant-charts-group"><h5>Key levels</h5>
        {levels.length ? <ol className="quant-levels">{levels.map((l) => <li key={`${l.type}${l.price}`}><span>{LEVEL_NAMES[l.type]}</span><b>{price(l.price)}</b><small>{decimal(l.score)}</small></li>)}</ol>
          : <p className="quant-charts-note">Not enough history.</p>}
      </div>
      <div className="quant-charts-group"><h5>Latest setups</h5>
        {active.length ? <ul className="quant-setups">{active.map((a) => <li key={`${a.label}${a.index}`}>
          <span className={a.side === 'long' ? 'chart-up' : 'chart-down'}>{a.side === 'long' ? 'Long' : 'Short'}</span> {a.label}
          <small>{dayLabel.format(bars[a.index].time)}{a.targets.length ? ` · targets ${a.targets.map((t) => price(t.price)).join(', ')}` : ''}</small></li>)}</ul>
          : <p className="quant-charts-note">No setups yet.</p>}
      </div>
    </aside>
    {bars && signals && <SignalBoard bars={bars} signals={signals} chosen={chosen} onChosen={(ids) => update('chosen', ids)}
      horizon={s.horizon ?? '10'} onHorizon={(v) => update('horizon', v)} split={s.split} costBps={s.costBps} slippageBps={s.slippageBps} unit={tfName === 'daily' ? 'Daily' : tfName === 'weekly' ? 'Weekly' : 'Monthly'} />}
    {backtests && <section className="quant-charts-backtest" aria-label="Setup backtests">
      <header><div><h5>Setup backtests</h5><p>Daily bars · fixed rules · after fees and slippage · {period === 'holdout' ? 'holdout trades' : 'all trades'}</p></div>
        <Segmented label="Backtest period" value={period} options={[['holdout', 'Holdout'], ['all', 'All trades']]} onChange={setPeriod} /></header>
      <table>
        <thead><tr><th scope="col">Setup</th><th scope="col">Trades</th><th scope="col">Win rate</th><th scope="col" title="Average result in multiples of the risk taken (1R = the distance from entry to stop)">Avg R (risk multiples)</th><th scope="col">Avg trade</th><th scope="col">Net return</th><th scope="col">Max drawdown</th><th scope="col">Profit factor</th><th scope="col">On chart</th></tr></thead>
        <tbody>{backtests.map((f) => {
          const st = period === 'holdout' ? f.holdout : f.stats;
          return <tr key={f.family}><th scope="row">{SETUP_FAMILIES.find(([id]) => id === f.family)[1]}</th>
            <td>{st.trades}</td><td>{pct(st.winRate)}</td><td>{decimal(st.avgR)}</td><td>{pct(st.expectancy)}</td>
            <td className={st.netReturn < 0 ? 'chart-down' : 'chart-up'}>{pct(st.netReturn)}</td><td>{pct(st.maxDrawdown)}</td>
            <td>{st.profitFactor == null ? '—' : decimal(st.profitFactor)}</td>
            <td><input type="radio" name="chart-family" aria-label={`Show ${f.family} trades on the chart`} checked={family === f.family} onChange={() => { setFamily(f.family); if (!s.layers.trades) toggle('trades'); }} /></td></tr>;
        })}</tbody>
      </table>
      <div className="quant-charts-costs">
        <Slider label="Fees per turnover" min={0} max={100} value={s.costBps} onChange={(v) => update('costBps', v)} format={(x) => `${x} bps`} />
        <Slider label="Slippage per turnover" min={0} max={100} value={s.slippageBps} onChange={(v) => update('slippageBps', v)} format={(x) => `${x} bps`} />
        <Slider label="Training share" min={.5} max={.85} step={.05} value={s.split} onChange={(v) => update('split', v)} format={pct} />
      </div>
      <details><summary>Setup rules and terms</summary>
        <p><b>Terms:</b> BOS is a break of structure (a close beyond the last swing in the trend's direction); CHoCH is a change of character (a close beyond it against the trend); an order block is the last opposite candle before a break; a sweep is a bar that trades through a liquidity pool and closes back inside; HTF is the higher (weekly) timeframe; R is the risk from entry to stop.</p>
        <p><b>HTF sweep + CISD:</b> a weekly bar sweeps the last weekly swing and closes back inside; within 10 sessions a daily close beyond the open of the run into the sweep confirms. Enter next open, stop beyond the sweep.</p>
        <p><b>BOS + order-block retest:</b> after a break of structure, enter when price first trades back into the order block; stop beyond the block.</p>
        <p><b>Liquidity sweep reversal:</b> a pool of equal highs or lows is swept and the bar closes back inside; enter next open, stop beyond the sweep wick.</p>
        <p>Target = the first SMC target at least 1R away, otherwise 2R. Stops fill at the worse of the stop and the open; stops tighter than a quarter of ATR are skipped; 30-session time stop; one position per setup; all equity per trade. Prices are adjusted for dividends, splits and bonus shares.</p>
      </details>
    </section>}
  </div>;
}
