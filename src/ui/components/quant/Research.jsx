import React, { useEffect, useMemo, useRef, useState } from 'react';
import { onNavigation } from '../../navigation.js';
import { FileDrop } from './FileDrop.jsx';
import { ListingPicker } from './ListingPicker.jsx';
import { useGccListing } from './gccHistory.js';
import {
  DATASETS, SIGNALS, callSpread, executionComparison, lastYears, parsePriceSeries, priceDataQuality, strategyBacktest, syntheticBars, topicPreset,
} from '../../../engine/index.js';
import { Experiment, Legend, QuantChart, Select, Slider, decimal, pct } from './QuantChart.jsx';

export { RESEARCH_TOPICS } from '../../routes.js';
import { RESEARCH_TOPICS } from '../../routes.js';

const ALL_TOPICS = RESEARCH_TOPICS.flatMap(([, topics]) => topics);
const POSITION_TOPICS = new Set(['signals', 'position', 'arbitrage']);
const VALIDATION_TOPICS = new Set(['methodology', 'overfitting', 'evaluation', 'validation', 'ratios']);
const line = (data, ink, inspect = false) => ({ data, ink, inspect });
const percent = (value) => `${decimal(value)}%`;
const WINDOWS = [['3', 'Last 3 years'], ['5', 'Last 5 years'], ['10', 'Last 10 years'], ['all', 'Full history']];
const YEAR = 365.25 * 86_400_000;
// Sessions per year as observed in the listing (GCC markets trade about 245 to 250 days a year).
const observedBarsPerYear = (bars) => bars.length > 1
  ? Math.round(Math.min(262, Math.max(200, (bars.length - 1) / ((bars.at(-1).time - bars[0].time) / YEAR)))) : 252;
const dayText = (time) => new Date(time).toISOString().slice(0, 10);
const timeGap = (value) => value >= 86400000 ? `${decimal(value / 86400000)} days` : `${decimal(value / 60000)} min`;

function ResultTable({ label, rows }) {
  return <div className="quant-table-wrap" tabIndex={0} role="region" aria-label={label}>
    <table className="quant-table"><thead><tr><th scope="col">Period / rule</th><th scope="col">Return</th><th scope="col">Drawdown</th>
      <th scope="col">Sharpe</th><th scope="col">Sortino</th><th scope="col">Calmar</th></tr></thead>
      <tbody>{rows.map(([name, metrics]) => <tr key={name}><th scope="row">{name}</th><td>{pct(metrics.totalReturn)}</td>
        <td>{pct(metrics.maxDrawdown)}</td><td>{decimal(metrics.sharpe)}</td><td>{decimal(metrics.sortino)}</td><td>{decimal(metrics.calmar)}</td>
      </tr>)}</tbody></table>
  </div>;
}

function Options({ description }) {
  const [width, setWidth] = useState(15);
  const [strike, setStrike] = useState(100);
  const [debit, setDebit] = useState(5);
  const payoff = callSpread({ width, strike, premium: debit });
  return <Experiment title="Options Strategies" description={description}
    controls={<><Slider label="Long call strike" value={strike} min={65} max={135} onChange={setStrike} />
      <Slider label="Spread width" value={width} min={5} max={40} onChange={(value) => { setWidth(value); setDebit((current) => Math.min(current, value)); }} />
      <Slider label="Net premium per unit" value={debit} min={1} max={width} step={.5} onChange={setDebit} /></>}
    readout={[[ 'Short call strike', decimal(payoff.upper)], ['Maximum profit', decimal(payoff.maxProfit)],
      ['Maximum loss', decimal(payoff.maxLoss)], ['Breakeven', decimal(payoff.breakEven)]]}
    note="Payoff is per underlying unit at expiration. The premium is an input. Early exercise, commissions and mark-to-market changes are outside this payoff model.">
    <QuantChart label="Bull call spread payoff at expiration" xLabel="Underlying price at expiry" yLabel="Profit / loss per unit"
      horizontal={0} vertical={payoff.breakEven} lines={[line(payoff.points, 'accent', true)]} />
  </Experiment>;
}

function Execution({ description }) {
  const [quantity, setQuantity] = useState(30000);
  const [impact, setImpact] = useState(18);
  const [seed, setSeed] = useState(42);
  const result = useMemo(() => executionComparison({ quantity, impact, seed }), [quantity, impact, seed]);
  const inks = ['touch', 'muted', 'accent'];
  return <Experiment title="Execution Algorithms" description={description}
    controls={<><Slider label="Order size (units)" value={quantity} min={5000} max={200000} step={5000} onChange={setQuantity} />
      <Slider label="Impact coefficient (bps)" value={impact} min={0} max={80} onChange={setImpact} />
      <button className="ghost quant-seed" type="button" onClick={() => setSeed(seed + 1)}>Draw a new sample</button></>}
    readout={result.plans.map((plan) => [`${plan.name} shortfall`, `${decimal(plan.shortfallBps)} bps`])}
    note="The buy-order toy model assumes all scheduled quantities fill. Shortfall is volume-weighted fill price versus arrival price, using square-root participation impact.">
    <QuantChart label="Immediate, TWAP and VWAP execution quantities" xLabel="Execution interval" yLabel="Units filled"
      includeZero lines={result.plans.map((plan, index) => line(plan.fills, inks[index]))}
      points={result.plans.map((plan, index) => ({ data: plan.fills, ink: inks[index], radius: 3 }))} />
    <Legend items={result.plans.map(({ name }, index) => [name, inks[index]])} />
  </Experiment>;
}

function DataQuality({ description, bars, quality, uploaded, upload }) {
  const samples = bars.filter(({ close }) => Number.isFinite(close) && close > 0)
    .map(({ close }, index) => ({ x: index + 1, y: close }));
  return <Experiment title="Data Quality" description={description}
    controls={<>
      <FileDrop label="Import price CSV" ariaLabel="Import price CSV" onFile={(file) => void upload(file)} />
      <p className="quant-note">Use Date and Close headers, with optional CloseB and Volume. Dates use ISO format. Supply 60 to 5,000 rows in chronological order.</p>
      {uploaded?.error && <p className="neg" role="alert">{uploaded.error}</p>}
      {uploaded?.valid && <p role="status">Dataset ready. Imported prices are available in the research controls.</p>}
    </>}
    readout={[[ 'Observations', decimal(quality.count)], ['Invalid rows', decimal(quality.invalid)],
      ['Duplicate timestamps', decimal(quality.duplicates)], ['Out-of-order rows', decimal(quality.badOrder)],
      ['Typical gap', timeGap(quality.typicalGap)], ['Long gaps', decimal(quality.largeGaps)]]}
    note="Long gaps are greater than 1.5 times the median positive interval. They can reflect market closures. Prices are processed in this browser.">
    <QuantChart label="Input price series quality preview" xLabel="Observation" yLabel="Close" lines={[line(samples, 'accent', true)]} />
  </Experiment>;
}

function Strategy({ topic, description, settings: s, change, uploaded, upload, openOverfit, gcc }) {
  const live = s.dataset === 'gcc';
  const input = useMemo(() => {
    if (live) return gcc.bars ? lastYears(gcc.bars, s.gccYears === 'all' ? 'all' : Number(s.gccYears)) : [];
    return s.dataset === 'csv' && uploaded?.valid ? uploaded.bars : syntheticBars(s.dataset, s.seed);
  }, [live, gcc.bars, s.gccYears, s.dataset, s.seed, uploaded]);
  const barsPerYear = live ? observedBarsPerYear(input) : s.dataset === 'csv' ? Number(s.csvYear) : DATASETS[s.dataset].barsPerYear;
  const assumptions = useMemo(() => ({
    signal: s.signal, lookback: s.lookback, grossLimit: s.gross / 100, costBps: s.cost, slippageBps: s.slippage,
    split: s.split / 100, barsPerYear, riskFree: s.riskFree / 100, intraday: barsPerYear === 3276,
  }), [s.signal, s.lookback, s.gross, s.cost, s.slippage, s.split, barsPerYear, s.riskFree]);
  const test = useMemo(() => strategyBacktest(input, assumptions), [input, assumptions]);
  const families = useMemo(() => topic === 'families' ? Object.entries(SIGNALS).flatMap(([signal, title]) => {
    const result = strategyBacktest(input, { ...assumptions, signal });
    return result ? [[title, result.split.test]] : [];
  }) : [], [topic, input, assumptions]);
  const controls = <>
    <Select label="Research dataset" value={s.dataset} onChange={(value) => change('dataset', value)} options={[
      ['gcc', 'GCC market history (six markets, daily)'],
      ...Object.entries(DATASETS).map(([id, { name }]) => [id, name]), ...(uploaded?.valid ? [['csv', 'Imported price CSV']] : []),
    ]} />
    {live && <>
      <ListingPicker instruments={gcc.catalog?.instruments} value={s.gccId} country={gcc.instrument?.country ?? 'AE'} onChange={(x) => change('gccId', x.id)} />
      <Select label="Backtest window" value={s.gccYears} onChange={(v) => change('gccYears', v)} options={WINDOWS} />
      {gcc.error ? <p className="neg" role="alert">{gcc.error}</p>
        : gcc.loading ? <p className="quant-note" role="status">Loading prices…</p>
          : input.length > 0 && <p className="quant-note">{input.length.toLocaleString('en')} sessions, {dayText(input[0].time)} to {dayText(input.at(-1).time)}.
            {gcc.instrument?.adjustment && ` ${gcc.instrument.adjustment}.`}</p>}
    </>}
    {s.dataset === 'csv' && <Select label="Bars per year" value={s.csvYear} onChange={(v) => change('csvYear', v)}
      options={[[ '252', '252 trading days'], ['365', '365 calendar days'], ['3276', '3,276 intraday bars']]} />}
    <Select label="Signal rule" value={s.signal} onChange={(v) => change('signal', v)} options={Object.entries(SIGNALS)} />
    <Slider label="Lookback (bars)" value={s.lookback} min={3} max={Math.max(3, Math.min(60, input.length - 5))} onChange={(v) => change('lookback', v)} />
    <Slider label="Gross exposure limit" value={s.gross} min={0} max={100} step={5} format={percent} onChange={(v) => change('gross', v)} />
    <Slider label="Fee (bps)" value={s.cost} min={0} max={50} onChange={(v) => change('cost', v)} />
    <Slider label="Slippage (bps)" value={s.slippage} min={0} max={60} onChange={(v) => change('slippage', v)} />
    <Slider label="Training share" value={s.split} min={50} max={85} step={5} format={percent} onChange={(v) => change('split', v)} />
    {topic === 'ratios' && <Slider label="Annual risk-free rate" value={s.riskFree} min={0} max={10} step={.25} format={percent} onChange={(v) => change('riskFree', v)} />}
    {s.dataset !== 'csv' && !live && <button className="ghost quant-seed" type="button" onClick={() => change('seed', s.seed + 1)}>Draw a new sample</button>}
    {topic === 'overfitting' && <button className="ghost" type="button" onClick={openOverfit}>Open Overfitting Visualizer</button>}
  </>;
  if (topic === 'quality') {
    const bars = live ? input : uploaded?.bars ?? input;
    return <DataQuality description={description} bars={bars} quality={live ? priceDataQuality(bars) : uploaded?.quality ?? priceDataQuality(bars)}
      uploaded={uploaded} upload={upload} />;
  }
  const title = ALL_TOPICS.find(([id]) => id === topic)[1];
  if (!test) return <Experiment title={title} description={description} controls={controls}>
    <p className="quant-empty">{live && (gcc.loading || gcc.error) ? 'Waiting for the listing\u2019s price history.'
      : live && s.signal === 'spread' ? 'A spread needs two listings: use Market Replay for GCC pairs, or import a CSV with a CloseB column.'
        : 'This signal needs enough observations for its lookback. A pair also needs a complete CloseB column.'}</p>
  </Experiment>;
  const positions = POSITION_TOPICS.has(topic);
  const risk = topic === 'risk';
  const kind = positions ? 'Target exposure' : risk ? 'Drawdown from peak' : 'Equity index';
  const lines = positions ? [line(test.trades.map(({ exposure }, i) => ({ x: i + 1, y: exposure })), 'accent', true)]
    : risk ? [line(test.net.drawdowns, 'neg', true)]
      : [line(test.benchmark.equity, 'muted'), line(test.gross.equity, 'pos'), line(test.net.equity, 'accent', true)];
  const phaseRows = [['Training', test.split.train], ['Holdout', test.split.test]];
  const metrics = risk ? [[ 'Maximum drawdown', pct(test.net.maxDrawdown)], ['95% VaR / bar', pct(test.net.var95)],
    ['95% expected shortfall / bar', pct(test.net.es95)], ['Annualized volatility', pct(test.net.volatility)]]
    : topic === 'ratios' ? [[ 'Holdout Sharpe', decimal(test.split.test.sharpe)], ['Holdout Sortino', decimal(test.split.test.sortino)],
      ['Holdout Calmar', decimal(test.split.test.calmar)]]
      : [[ 'Net return', pct(test.net.totalReturn)], ['Holdout return', pct(test.split.test.totalReturn)],
        ['Gross turnover', `${decimal(test.turnover)}×`], ['Sum of bar cost drag', pct(test.cost)]];
  return <Experiment title={title} description={description} controls={controls} readout={metrics}
    note={`${live ? `${gcc.instrument?.symbol ?? 'GCC'} daily closes (${gcc.instrument?.source ?? 'bundled history'})` : s.dataset === 'csv' ? 'Imported prices' : 'Synthetic prices'} · ${barsPerYear.toLocaleString('en')} bars/year. The signal uses prices through t−2, assumes a fill at t−1 and earns the t−1 to t return.${assumptions.intraday ? ' Positions flatten at UTC session boundaries.' : ''}`}>
    <QuantChart label={`${title} chart`} yLabel={kind} xLabel="Modeled bar" vertical={test.boundary} horizontal={positions || risk ? 0 : 100}
      xFormat={(value) => decimal(Math.round(value))} yFormat={positions || risk ? pct : decimal} lines={lines} />
    {!positions && !risk && <Legend items={[[ 'Net strategy', 'accent'], ['Before costs', 'pos'], ['Underlying benchmark', 'muted'], ['Holdout starts at dashed line', 'touch']]} />}
    {topic === 'families' && <ResultTable label="Strategy family holdout metrics" rows={families} />}
    {VALIDATION_TOPICS.has(topic) && <ResultTable label="Training and holdout metrics" rows={topic === 'validation'
      ? test.validation.map((block) => [`Holdout bars ${block.from}–${block.to}`, block]) : phaseRows} />}
  </Experiment>;
}

const INITIAL = { dataset: 'gcc', signal: 'trend', lookback: 20, gross: 100, cost: 8, slippage: 5, split: 65,
  seed: 42, csvYear: '252', riskFree: 0, gccId: 'ae-EMAAR', gccYears: '5' };

export function Research({ openOverfit }) {
  const [topic, setTopic] = useState('equity');
  const [settings, setSettings] = useState(INITIAL);
  const [uploaded, setUploaded] = useState(null);
  // The navigation listener is registered once, so it reads the latest upload through a ref.
  const uploadedRef = useRef(uploaded);
  uploadedRef.current = uploaded;
  const gcc = useGccListing(settings.gccId, settings.dataset === 'gcc');
  const choose = (id) => {
    setTopic(id);
    const csvPair = Boolean(uploadedRef.current?.valid && uploadedRef.current.bars.every(({ closeB }) => Number.isFinite(closeB)));
    setSettings((current) => topicPreset(id, current, { csvPair }));
  };
  const change = (field, value) => setSettings((current) => ({ ...current, [field]: value }));
  useEffect(() => onNavigation(['topic'], ({ topic: t }) => choose(t)), []);
  const upload = async (file) => {
    try {
      if (file.size > 1_000_000) throw new Error('Choose a price CSV under 1 MB.');
      const result = parsePriceSeries(await file.text());
      setUploaded({ ...result, error: result.valid ? null : 'Fix invalid rows, duplicate timestamps or chronology before using this dataset.' });
      if (result.valid) setSettings((current) => ({ ...current, dataset: 'csv', lookback: Math.min(current.lookback, result.bars.length - 5) }));
      else if (settings.dataset === 'csv') change('dataset', 'equity');
    } catch (error) {
      setUploaded({ error: error.message });
      if (settings.dataset === 'csv') change('dataset', 'equity');
    }
  };
  const description = ALL_TOPICS.find(([id]) => id === topic)[2];
  return <div className="quant-research">
    <nav className="quant-topic-nav" aria-label="Quant research topics">{RESEARCH_TOPICS.map(([group, topics]) =>
      <div key={group}><h4>{group}</h4>{topics.map(([id, title]) => <button key={id} type="button" onClick={() => choose(id)}
        aria-pressed={id === topic}>{title}</button>)}</div>)}</nav>
    <div className="quant-topic-select"><Select label="Research topic" value={topic} onChange={choose} options={ALL_TOPICS.map(([id, title]) => [id, title])} /></div>
    <div className="quant-research-content">
      {topic === 'options' ? <Options description={description} />
        : topic === 'execution' ? <Execution description={description} />
          : <Strategy topic={topic} description={description} settings={settings} change={change} uploaded={uploaded} upload={upload} openOverfit={openOverfit} gcc={gcc} />}
    </div>
  </div>;
}
