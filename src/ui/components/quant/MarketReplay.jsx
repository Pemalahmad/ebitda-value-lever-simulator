import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ListingPicker } from './ListingPicker.jsx';
import { FileDrop } from './FileDrop.jsx';
import { GCC_COUNTRIES, GCC_EQUITY_VENUES, compareGccStrategies, decodeGccArchive, parseGccPriceCsv, tradingDate } from '../../../engine/gccMarket.js';
import { onNavigation, requestNavigation } from '../../navigation.js';
import { SIGNALS } from '../../../engine/quantResearch.js';
import { privateMarketRequest } from '../../privateMarketClient.js';
import { readWorkspaceSession } from '../../sharedCaseClient.js';
import { Card, Segmented } from '../Dots.jsx';
import { QuantChart, Select, Slider, decimal, pct } from './QuantChart.jsx';

const SOURCES = [['archive', 'GCC market history'], ['private', 'Private GCC feed'], ['csv', 'Import a CSV']];
// Markets bundled in public/market-history (refreshed by scripts/fetch-gcc-history.mjs), UAE first.
const MARKETS = GCC_COUNTRIES.map(([id, name]) => [id, name]);
const ARCHIVE_ID = /^[a-z]{2}-[A-Z0-9]{1,12}$/;
const PERIODS = [['holdout', 'Holdout'], ['full', 'Full window']];
const VIEWS = [['equity', 'Net equity'], ['drawdowns', 'Drawdown'], ['close', 'Closing price']];
const VENUES = Object.entries(GCC_EQUITY_VENUES).map(([id, { name }]) => [id, name]);
const INK = { market: 'muted', trend: 'gold', revert: 'pos', spread: 'neg' };
const tickDate = new Intl.DateTimeFormat('en-GB', { month: 'short', year: '2-digit', timeZone: 'UTC' });
const dayLabel = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const priceLabel = new Intl.NumberFormat('en', { maximumFractionDigits: 4 }).format;
const costLabel = (value) => `${decimal(value)} bps`;

async function historyJson(file, signal) {
  const response = await fetch(`${import.meta.env.BASE_URL}market-history/${file}`, { signal });
  if (!response.ok) throw new Error('Historical prices could not be loaded.');
  return response.json();
}

function useArchive(symbol, pair, attempt) {
  const key = `${symbol}/${pair}/${attempt}`;
  const [catalog, setCatalog] = useState(null);
  const [catalogFailure, setCatalogFailure] = useState(null);
  const [state, setState] = useState(null);
  useEffect(() => {
    const controller = new AbortController();
    historyJson('catalog.json', controller.signal).then((data) => {
      if (!Array.isArray(data.instruments)) throw new Error('Missing archive catalog.');
      if (!controller.signal.aborted) setCatalog(data);
    }).catch(() => {
      if (!controller.signal.aborted) setCatalogFailure(attempt);
    });
    return () => controller.abort();
  }, [attempt]);
  useEffect(() => {
    if (!catalog) return;
    const controller = new AbortController();
    const instruments = [symbol, pair].filter(Boolean).map((ticker) =>
      catalog.instruments.find((instrument) => instrument.id === ticker));
    const fetchBars = async (instrument) => {
      if (!instrument || !ARCHIVE_ID.test(instrument.id)) throw new Error('Unknown archive listing.');
      const rows = await historyJson(`${instrument.id}.json`, controller.signal);
      return { ...instrument, bars: decodeGccArchive(rows, instrument) };
    };
    Promise.all(instruments.map(fetchBars)).then(([primary, secondary]) => {
      if (!controller.signal.aborted) setState({ key, primary, secondary });
    }).catch(() => {
      if (!controller.signal.aborted) setState({ key, error: 'Market history is unavailable. Retry or import a GCC price CSV.' });
    });
    return () => controller.abort();
  }, [catalog, key, symbol, pair]);
  if (!catalog && catalogFailure === attempt) return { error: 'Market history is unavailable. Retry or import a GCC price CSV.' };
  return { catalog, ...(state?.key === key ? state : { loading: true }) };
}

function usePrivateHistory(enabled, venue, symbol, pair, attempt) {
  const [listingState, setListingState] = useState(null);
  const [priceState, setPriceState] = useState(null);
  const listingKey = `${venue}/${attempt}`;
  const instruments = enabled && listingState?.key === listingKey ? listingState.instruments : undefined;
  const selected = instruments?.find(({ id }) => id === symbol) ?? instruments?.[0];
  const priceKey = `${listingKey}/${selected?.id}/${pair}`;
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    privateMarketRequest(readWorkspaceSession(), venue, null, controller.signal).then(({ instruments: rows }) => {
      if (!Array.isArray(rows)) throw new Error('The private listing catalog is unavailable.');
      if (!controller.signal.aborted) setListingState({ key: listingKey, instruments: rows });
    }).catch((error) => {
      if (!controller.signal.aborted) setListingState({ key: listingKey, error: error.message });
    });
    return () => controller.abort();
  }, [enabled, venue, listingKey]);
  useEffect(() => {
    if (!selected) return;
    const controller = new AbortController();
    const session = readWorkspaceSession();
    const fetchBars = async (listing) => {
      const { rows, adjustment } = await privateMarketRequest(session, venue, listing.id, controller.signal);
      if (!Array.isArray(rows) || rows.length < 60) throw new Error('This listing has fewer than 60 daily price observations.');
      const instrument = { ...listing, first: rows[0]?.[0], last: rows.at(-1)?.[0], count: rows.length, adjustment };
      return { ...instrument, bars: decodeGccArchive(rows, instrument) };
    };
    const alternate = instruments.find(({ id }) => id === pair && id !== selected.id);
    Promise.all([fetchBars(selected), alternate ? fetchBars(alternate) : null]).then(([primary, secondary]) => {
      if (!controller.signal.aborted) setPriceState({ key: priceKey, primary, secondary });
    }).catch((error) => {
      if (!controller.signal.aborted) setPriceState({ key: priceKey, error: error.message });
    });
    return () => controller.abort();
  }, [selected, instruments, venue, pair, priceKey]);
  if (!enabled) return {};
  if (listingState?.key === listingKey && listingState.error) return { error: listingState.error };
  if (instruments?.length === 0) return { error: 'The provider returned no listings for this exchange.' };
  return { instruments, selected, ...(priceState?.key === priceKey ? priceState : { loading: true }) };
}

function CsvFile({ label, adjusted, onLoad }) {
  const [status, setStatus] = useState(null);
  const selectedFile = useRef(null);
  useEffect(() => () => { selectedFile.current = null; }, []);
  const upload = async (file) => {
    selectedFile.current = file;
    setStatus(null);
    onLoad(null);
    try {
      if (file.size > 1_000_000) throw new Error('Choose a daily price CSV under 1 MB.');
      const bars = parseGccPriceCsv(await file.text(), adjusted);
      if (selectedFile.current !== file) return;
      const name = file.name.replace(/\.csv$/i, '');
      const first = tradingDate(bars[0].time);
      const last = tradingDate(bars.at(-1).time);
      setStatus({ message: `${name} · ${decimal(bars.length)} sessions · ${first} to ${last}` });
      onLoad({ name, symbol: name, bars, first, last, excluded: 0 });
    } catch (error) {
      if (selectedFile.current === file) setStatus({ message: error.message, error: true });
    }
  };
  return <div className="replay-upload">
    <FileDrop label={label} onFile={upload} />
    {status && <small role={status.error ? 'alert' : 'status'}>{status.message}</small>}
    {status && !status.error && <button className="ghost" type="button" onClick={() => {
      selectedFile.current = null;
      setStatus(null);
      onLoad(null);
    }}>Remove file</button>}
  </div>;
}

function Metrics({ comparison, period, visible }) {
  return <div className="quant-table-wrap replay-ledger" role="region" aria-label="Strategy comparison" tabIndex={0}>
    <table className="quant-table">
      <thead><tr><th scope="col">Strategy</th><th scope="col">Net return</th><th scope="col">Max drawdown</th>
        <th scope="col">Sharpe</th><th scope="col">Trading drag</th></tr></thead>
      <tbody>{comparison.filter(({ signal }) => visible.includes(signal)).map(({ signal, [period]: result }) =>
        <tr key={signal}><th scope="row"><i data-ink={INK[signal]} />{SIGNALS[signal]}</th>
          <td className={result.totalReturn < 0 ? 'replay-down' : 'replay-up'}>{pct(result.totalReturn)}</td>
          <td>{pct(result.maxDrawdown)}</td><td>{decimal(result.sharpe)}</td><td>{pct(result.cost)}</td></tr>)}</tbody>
    </table>
  </div>;
}

export function MarketReplay() {
  const [source, setSource] = useState('archive');
  const [country, setCountry] = useState('AE');
  const [symbol, setSymbol] = useState('ae-EMAAR');
  const [pair, setPair] = useState('');
  const [attempt, setAttempt] = useState(0);
  const archive = useArchive(symbol, pair, attempt);
  const [privateVenue, setPrivateVenue] = useState('XDFM');
  const [privateSymbol, setPrivateSymbol] = useState('');
  const [privatePair, setPrivatePair] = useState('');
  const [privateAttempt, setPrivateAttempt] = useState(0);
  const privateHistory = usePrivateHistory(source === 'private', privateVenue, privateSymbol, privatePair, privateAttempt);
  const [venue, setVenue] = useState('XDFM');
  const [adjusted, setAdjusted] = useState(false);
  const [csvPrimary, setCsvPrimary] = useState(null);
  const [csvSecondary, setCsvSecondary] = useState(null);
  const [dateRange, setDateRange] = useState(null);
  const [period, setPeriod] = useState('holdout');
  const [view, setView] = useState('equity');
  const [inspectedTime, setInspectedTime] = useState(null);
  const [hidden, setHidden] = useState([]);
  const [lookback, setLookback] = useState(20);
  const [costBps, setCostBps] = useState(8);
  const [slippageBps, setSlippageBps] = useState(5);
  const [split, setSplit] = useState(.65);

  const bundled = source === 'archive';
  const licensed = source === 'private';
  const feed = licensed ? privateHistory : archive;
  const market = GCC_EQUITY_VENUES[licensed ? privateVenue : bundled ? archive.primary?.venue ?? 'XDFM' : venue];
  const primary = source === 'csv' ? csvPrimary : feed.primary;
  const secondary = source === 'csv' ? csvSecondary : feed.secondary;
  const hasIdenticalPair = source === 'csv' && primary && secondary && primary.bars.length === secondary.bars.length
    && primary.bars.every(({ time, close }, i) => time === secondary.bars[i].time && close === secondary.bars[i].close);
  const differentPriceBasis = licensed && secondary && primary.adjustment !== secondary.adjustment;
  const comparisonListing = hasIdenticalPair || differentPriceBasis ? null : secondary;
  const resetRange = () => setDateRange(null);
  const resetCsv = () => { setCsvPrimary(null); setCsvSecondary(null); resetRange(); };
  const start = dateRange?.start ?? primary?.first ?? '';
  const end = dateRange?.end ?? primary?.last ?? '';
  const model = useMemo(() => primary && compareGccStrategies(primary.bars, comparisonListing?.bars, {
    start, end, lookback, costBps, slippageBps, split,
  }), [primary, comparisonListing, start, end, lookback, costBps, slippageBps, split]);
  const instruments = archive.catalog?.instruments.filter((item) => item.country === country)
    .map(({ id, symbol: ticker, name }) => [id, `${ticker} · ${name}`]);
  const latestSession = archive.catalog?.instruments.reduce((last, item) => (item.last > last ? item.last : last), '');
  const olderHistory = licensed && primary && Date.now() - Date.parse(primary.last) > 7 * 86_400_000;
  const chooseCountry = (value) => {
    const first = archive.catalog?.instruments.find((item) => item.country === value);
    setCountry(value);
    if (first) setSymbol(first.id);
    setPair('');
    resetRange();
  };
  // The command palette opens close-only listings (Oman) here.
  useEffect(() => onNavigation(['replayListing'], ({ replayListing: next }) => {
    if (!ARCHIVE_ID.test(next)) return;
    setSource('archive');
    setCountry(next.slice(0, 2).toUpperCase());
    setSymbol(next);
    setPair('');
    setDateRange(null);
  }), []);
  // The spread partner stays in the same market, so picking a listing elsewhere clears it.
  const chooseListing = (instrument) => {
    if (instrument.country !== country) { setCountry(instrument.country); setPair(''); }
    setSymbol(instrument.id);
    if (instrument.id === pair) setPair('');
    resetRange();
  };
  const available = model?.comparison ?? [];
  const enabled = available.filter(({ signal }) => !hidden.includes(signal));
  const shown = enabled.length ? enabled : available;
  const finalBar = model?.bars.at(-1);
  const periodLabel = period === 'full' ? 'full window' : 'holdout';
  const chartTitle = view === 'close' ? 'Historical closing prices' : view === 'drawdowns' ? 'Strategy drawdown' : 'Net strategy equity';
  const plotLines = view === 'close'
    ? [{ data: model?.bars.map(({ time, close }) => ({ x: time, y: close })) ?? [], ink: 'gold', inspect: true }]
    : shown.map(({ signal, [period]: result }, index) => ({
      data: result[view], ink: INK[signal], inspect: index === 0,
    }));
  const plotReady = view === 'close' ? model?.bars.length >= 2 : shown.length > 0;
  const chartPoints = plotLines[0]?.data ?? [];
  const match = chartPoints.findIndex(({ x }) => x === inspectedTime);
  const cursorIndex = match < 0 ? chartPoints.length - 1 : match;
  const cursorTime = chartPoints[cursorIndex]?.x;
  const formatValue = view === 'drawdowns' ? pct : view === 'close' ? priceLabel : decimal;
  const toggleStrategy = (signal) => setHidden((current) => {
    if (!enabled.length) return available.filter((item) => item.signal !== signal).map((item) => item.signal);
    if (enabled.length === 1 && enabled[0].signal === signal) return current;
    return current.includes(signal) ? current.filter((item) => item !== signal) : [...current, signal];
  });

  return <section className="market-replay" aria-label="GCC market replay">
    <div className="replay-source">
      <Segmented label="Market data source" options={SOURCES} value={source} onChange={(value) => {
        if (value === 'private') setPrivateAttempt((current) => current + 1);
        setSource(value);
        resetRange();
      }} />
      <span>{licensed ? 'Restricted end-of-day history'
        : bundled ? `Daily closes${primary ? ` through ${dayLabel.format(Date.parse(primary.last))}` : ''}` : 'Your daily price files'}</span>
    </div>
    <div className="replay-grid">
      <Card className="replay-chart">
        <header className="replay-instrument">
          <div><div className="replay-venue">{market.name} <span>·</span> {market.currency}</div>
            <h4>{primary?.symbol ?? 'Market Replay'}</h4>
            {primary && primary.name !== primary.symbol && <p>{primary.name}</p>}
          </div>
          {finalBar && <div className="replay-close"><span>Last close in window</span><strong>{priceLabel(finalBar.close)} <small>{market.currency}</small></strong>
            <time dateTime={tradingDate(finalBar.time)}>{dayLabel.format(finalBar.time)}</time></div>}
        </header>
        <div className="replay-terminal">
          <div className="replay-toolbar">
            <Segmented label="Market chart view" options={VIEWS} value={view} onChange={setView} />
            {view !== 'close' && <Segmented label="Backtest period" options={PERIODS} value={period} onChange={setPeriod} />}
          </div>
          {plotReady ? <>
            <QuantChart label={view === 'close' ? chartTitle : `${chartTitle} · ${periodLabel}`} lines={plotLines}
              xFormat={(x) => tickDate.format(x)} yFormat={formatValue} inspectX={cursorTime} onInspect={setInspectedTime}
              yLabel={view === 'close' ? market.currency : view === 'drawdowns' ? 'Drawdown' : 'Start = 100'}
              horizontal={view === 'equity' ? 100 : undefined}
              vertical={view !== 'close' && period === 'full' ? model?.holdoutFirst : undefined} height={310} />
            <div className="replay-scrubber">
              <label className="quant-control"><span>Inspect session <time dateTime={tradingDate(cursorTime)}>{dayLabel.format(cursorTime)}</time></span>
                <input type="range" min={0} max={chartPoints.length - 1} value={cursorIndex} aria-valuetext={dayLabel.format(cursorTime)}
                  onChange={(event) => setInspectedTime(chartPoints[event.target.valueAsNumber].x)} /></label>
              {view === 'close' ? <output>{formatValue(chartPoints[cursorIndex].y)} {market.currency}</output>
                : <div className="replay-traces" role="group" aria-label="Visible strategies">
                  {available.map(({ signal }) => {
                    const plotted = shown.find((item) => item.signal === signal);
                    return <button key={signal} type="button" aria-pressed={!!plotted} onClick={() => toggleStrategy(signal)}>
                      <i data-ink={INK[signal]} />{SIGNALS[signal]}
                      {plotted && <b>{formatValue(plotted[period][view][cursorIndex].y)}</b>}
                    </button>;
                  })}
                </div>}
            </div>
          </>
            : <div className="replay-placeholder" role={source !== 'csv' && feed.error ? 'alert' : 'status'}>
              {source !== 'csv' && feed.loading ? 'Loading market history…'
                : source !== 'csv' && feed.error ? feed.error
                  : primary ? 'Choose a window with at least 60 matching sessions and sufficient history for the selected lookback.'
                    : 'Import a daily price CSV to start a backtest.'}
              {bundled && archive.error && <button className="ghost" type="button" onClick={() => setAttempt(attempt + 1)}>Retry archive</button>}
              {licensed && privateHistory.error && <button className="ghost" type="button"
                onClick={() => setPrivateAttempt(privateAttempt + 1)}>Retry private history</button>}
            </div>}
        </div>
        {model && <dl className="replay-tape">
          <div><dt>{comparisonListing ? 'Aligned sessions' : 'Trading sessions'}</dt><dd>{decimal(model.summary.count)}</dd></div>
          <div><dt>Holdout starts</dt><dd>{model.holdoutFirst ? dayLabel.format(model.holdoutFirst) : '—'}</dd></div>
          <div><dt>Holdout sessions</dt><dd>{model.holdoutCount == null ? '—' : decimal(model.holdoutCount)}</dd></div>
        </dl>}
      </Card>
      <Card className="replay-controls">
        <h4>Backtest setup</h4>
        {licensed ? <div className="replay-fields">
          <Select label="Licensed exchange" value={privateVenue} options={VENUES} onChange={(value) => {
            setPrivateVenue(value); setPrivateSymbol(''); setPrivatePair(''); resetRange();
          }} />
          <ListingPicker instruments={privateHistory.instruments} value={privateHistory.selected?.id ?? ''}
            country={privateHistory.selected?.country} onChange={({ id }) => {
              setPrivateSymbol(id);
              if (id === privatePair) setPrivatePair('');
              resetRange();
            }} />
          <Select label="Second listing for spread" value={privatePair} options={[[ '', 'None' ],
            ...(privateHistory.instruments ?? []).filter(({ id }) => id !== privateHistory.selected?.id)
              .map(({ id, name }) => [id, `${id} · ${name}`])]} onChange={setPrivatePair} />
          <button type="button" className="ghost" onClick={() => requestNavigation({ tab: 'portfolio', lab: 'cases' })}>Manage workspace access</button>
          {primary && <button type="button" className="ghost" onClick={() => setPrivateAttempt((current) => current + 1)}>Refresh prices</button>}
          {differentPriceBasis && <small role="status">This pair uses different price adjustment bases. Choose another listing.</small>}
        </div> : bundled ? <div className="replay-fields">
          <Select label="Market" value={country} options={MARKETS} onChange={chooseCountry} />
          <ListingPicker instruments={archive.catalog?.instruments} value={symbol} country={country} onChange={chooseListing} />
          <Select label="Second listing for spread" value={pair}
            options={[[ '', 'None' ], ...(instruments ?? []).filter(([ticker]) => ticker !== symbol)]} onChange={setPair} />
        </div> : <div className="replay-fields">
          <Select label="GCC exchange" value={venue} options={VENUES} onChange={(value) => { setVenue(value); resetCsv(); }} />
          <Select label="CSV price column" value={adjusted ? 'adjusted' : 'close'}
            options={[[ 'close', 'Close' ], [ 'adjusted', 'Adjusted Close' ]]} onChange={(value) => { setAdjusted(value === 'adjusted'); resetCsv(); }} />
          <div className="replay-fields" key={`${venue}/${adjusted}`}>
            <CsvFile label="Primary daily price CSV" adjusted={adjusted} onLoad={(file) => { setCsvPrimary(file); resetRange(); }} />
            <CsvFile label="Second daily price CSV (same exchange)" adjusted={adjusted} onLoad={setCsvSecondary} />
          </div>
          <small>Files stay in this browser session. Match the trading currency and adjustment basis for both files.</small>
          {hasIdenticalPair && <small role="status">Both files contain identical prices. Choose a different listing to test a spread.</small>}
        </div>}
        <fieldset className="replay-dates" disabled={!primary}>
          <legend>Trading window</legend>
          <label className="quant-control"><span>From</span><input type="date" value={start} min={primary?.first} max={primary?.last}
            onChange={(event) => setDateRange({ start: event.target.value, end })} /></label>
          <label className="quant-control"><span>Through</span><input type="date" value={end} min={primary?.first} max={primary?.last}
            onChange={(event) => setDateRange({ start, end: event.target.value })} /></label>
          <button type="button" className="ghost" onClick={resetRange}>Reset dates</button>
        </fieldset>
        <div className="replay-fields replay-assumptions">
          <Slider label="Signal lookback" min={5} max={60} value={lookback} onChange={setLookback} format={(x) => `${x} sessions`} />
          <Slider label="Fees per turnover" min={0} max={100} value={costBps} onChange={setCostBps} format={costLabel} />
          <Slider label="Slippage per turnover" min={0} max={100} value={slippageBps} onChange={setSlippageBps} format={costLabel} />
          <Slider label="Training share" min={.5} max={.85} step={.05} value={split} onChange={setSplit} format={pct} />
        </div>
      </Card>
      {!!available.length && <Card className="replay-results">
        <header><h4>Strategy comparison</h4><p>{period === 'holdout' ? 'Holdout results' : 'Results across the full window after lookback warm-up'} · after fees and slippage</p></header>
        <Metrics comparison={available} period={period} visible={shown.map(({ signal }) => signal)} />
      </Card>}
      <Card className="replay-source-notes">
        <h4>Data & methodology</h4>
        {licensed ? <p>Daily historical prices from <a href="https://developer.argaam.com/market-data-overview">Argaam</a> for the licensed workspace.
          {primary && <> {primary.first} through {primary.last}. {primary.adjustment === 'adjusted'
            ? 'Provider-adjusted closes.' : 'Reported closes. Corporate-action adjustment is unverified.'}</>}
          {olderHistory && <> This listing has no observation in the last seven calendar days.</>}</p>
          : bundled ? <p>{archive.catalog?.instruments.length ?? 49} listings across all six GCC countries.
            Daily closes from <a href="https://finance.yahoo.com/">Yahoo Finance</a> and the <a href="https://www.msx.om/">Muscat Stock Exchange</a>
            {' '}refresh every six hours{latestSession && <>. Latest session {dayLabel.format(Date.parse(latestSession))}</>}.
            {primary && <> {primary.symbol} runs from {primary.first} through {primary.last}.{primary.adjustment && <> {primary.adjustment}.</>}</>}
            {' '}For Abu Dhabi, connect the licensed feed or import a CSV.</p>
          : <p><a href={market.source}>{market.name} data</a>. Save your export as a CSV with Date (YYYY-MM-DD) and {adjusted ? 'Adjusted Close' : 'Close'}.
            Use one file per ticker and the local trading currency. Volume is optional.</p>}
        {model && <p>{model.summary.largestGap} calendar days in the largest interval.
          {comparisonListing && <> Paired with <strong>{comparisonListing.symbol}</strong>. {model.summary.omitted} primary dates without a matching close were excluded.</>}
          {model.summary.largeMoves > 0 && <> {model.summary.largeMoves} primary close moves exceeded ±20%. Verify corporate actions.</>}</p>}
        <details><summary>Backtest assumptions</summary>
          <p>Signals use the close two observations before returns are measured. Fills use the intervening close and the same costs across strategies.
            A pair uses equal long and short exposure with matching dates. The engine leaves missing dates blank and reinvests price returns.
            Trading drag adds modeled fees and slippage over the selected period. Sharpe uses 252 sessions and a zero risk-free rate.
            Borrow availability, liquidity constraints and separate dividend cashflows are outside the model.</p>
        </details>
      </Card>
    </div>
  </section>;
}
