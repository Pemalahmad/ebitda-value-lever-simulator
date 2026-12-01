import React, { useMemo, useState } from 'react';
import {
  DATASETS, SIGNALS, callSpread, executionComparison, parsePriceSeries, priceDataQuality, strategyBacktest, syntheticBars,
} from '../../../engine/index.js';
import { Experiment, Legend, QuantChart, Select, Slider, decimal, pct } from './QuantChart.jsx';

export const RESEARCH_TOPICS = [
  ['Strategy design', [
    ['equity', 'Equity Strategies', 'Test a daily long/flat equity trend rule against buy and hold.'],
    ['intraday', 'Intraday Strategies', 'Test the same strategy at 30-minute frequency. Change costs to see the effect of higher turnover.'],
    ['options', 'Options Strategies', 'Explore a bull call spread at expiration. Compare payoff, breakeven, and maximum loss.'],
    ['families', 'Strategy Families', 'Compare trend, mean reversion, buy and hold, and a market-neutral spread on the same dataset.'],
    ['crypto', 'Crypto Strategies', 'Compare daily crypto momentum and mean reversion on a synthetic 365-day market calendar.'],
    ['signals', 'Signal Research', 'Change your signal window. See how position exposure moves before testing the resulting returns.'],
    ['arbitrage', 'Statistical Arbitrage', 'Test a dollar-balanced pair using a rolling log-price spread. A historical spread can fail to converge.'],
  ]],
  ['Evidence and validation', [
    ['methodology', 'Backtest Methodology', 'Inspect the signal, next-bar fill and chronological holdout. Measure performance from the following return.'],
    ['overfitting', 'Overfitting & Validation', 'Compare a fixed rule across training and holdout periods. The Overfitting Visualizer shows what happens when many trials compete.'],
    ['quality', 'Data Quality', 'Check chronology, duplicate times, price validity and unusually long gaps before running a backtest.'],
    ['evaluation', 'Performance Evaluation', 'Compare gross, net and benchmark paths over the same interval, with train and holdout results below.'],
    ['validation', 'Strategy Validation', 'Check whether a fixed rule holds up across three consecutive out-of-sample blocks.'],
  ]],
  ['Implementation and risk', [
    ['costs', 'Transaction Costs', 'Stress fee and slippage assumptions. Fees apply to changes in target exposure across both pair legs.'],
    ['execution', 'Execution Algorithms', 'Compare immediate execution, time-weighted execution and a volume-weighted schedule on a simulated buy order.'],
    ['position', 'Position Management', 'Change the gross exposure cap and inspect the resulting exposure and turnover.'],
    ['risk', 'Risk Measures', 'Inspect drawdowns and historical 95% VaR and expected shortfall per bar.'],
    ['ratios', 'Performance Ratios', 'Compare annualized Sharpe, Sortino and Calmar ratios against an explicit risk-free rate.'],
  ]],
];

const ALL_TOPICS = RESEARCH_TOPICS.flatMap(([, topics]) => topics);
const PRESETS = {
  equity: ['equity', 'trend'], intraday: ['intraday', 'revert'], crypto: ['crypto', 'trend'], arbitrage: ['pair', 'spread'],
};
const POSITION_TOPICS = new Set(['signals', 'position', 'arbitrage']);
const VALIDATION_TOPICS = new Set(['methodology', 'overfitting', 'evaluation', 'validation', 'ratios']);
const line = (data, ink, inspect = false) => ({ data, ink, inspect });
const percent = (value) => `${decimal(value)}%`;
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
      <button className="ghost quant-seed" type="button" onClick={() => setSeed(seed + 1)}>Resample · seed {seed}</button></>}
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
      <label className="quant-control"><span>Import price CSV</span><input type="file" aria-label="Import price CSV"
        accept=".csv,text/csv" onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file) void upload(file);
        }} /></label>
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

function Strategy({ topic, description, settings: s, change, uploaded, upload, openOverfit }) {
  const input = useMemo(() => s.dataset === 'csv' && uploaded?.valid ? uploaded.bars : syntheticBars(s.dataset, s.seed),
    [s.dataset, s.seed, uploaded]);
  const barsPerYear = s.dataset === 'csv' ? Number(s.csvYear) : DATASETS[s.dataset].barsPerYear;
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
      ...Object.entries(DATASETS).map(([id, { name }]) => [id, name]), ...(uploaded?.valid ? [['csv', 'Imported price CSV']] : []),
    ]} />
    {s.dataset === 'csv' && <Select label="Bars per year" value={s.csvYear} onChange={(v) => change('csvYear', v)}
      options={[[ '252', '252 trading days'], ['365', '365 calendar days'], ['3276', '3,276 intraday bars']]} />}
    <Select label="Signal rule" value={s.signal} onChange={(v) => change('signal', v)} options={Object.entries(SIGNALS)} />
    <Slider label="Lookback (bars)" value={s.lookback} min={3} max={Math.min(60, input.length - 5)} onChange={(v) => change('lookback', v)} />
    <Slider label="Gross exposure limit" value={s.gross} min={0} max={100} step={5} format={percent} onChange={(v) => change('gross', v)} />
    <Slider label="Fee (bps)" value={s.cost} min={0} max={50} onChange={(v) => change('cost', v)} />
    <Slider label="Slippage (bps)" value={s.slippage} min={0} max={60} onChange={(v) => change('slippage', v)} />
    <Slider label="Training share" value={s.split} min={50} max={85} step={5} format={percent} onChange={(v) => change('split', v)} />
    {topic === 'ratios' && <Slider label="Annual risk-free rate" value={s.riskFree} min={0} max={10} step={.25} format={percent} onChange={(v) => change('riskFree', v)} />}
    {s.dataset !== 'csv' && <button className="ghost quant-seed" type="button" onClick={() => change('seed', s.seed + 1)}>Resample · seed {s.seed}</button>}
    {topic === 'overfitting' && <button className="ghost" type="button" onClick={openOverfit}>Open Overfitting Visualizer</button>}
  </>;
  if (topic === 'quality') {
    const bars = uploaded?.bars ?? input;
    return <DataQuality description={description} bars={bars} quality={uploaded?.quality ?? priceDataQuality(bars)}
      uploaded={uploaded} upload={upload} />;
  }
  const title = ALL_TOPICS.find(([id]) => id === topic)[1];
  if (!test) return <Experiment title={title} description={description} controls={controls}>
    <p className="quant-empty">This signal needs enough observations for its lookback. A pair also needs a complete CloseB column.</p>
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
    note={`${s.dataset === 'csv' ? 'Imported prices' : 'Synthetic prices'} · ${barsPerYear.toLocaleString('en')} bars/year. The signal uses prices through t−2, assumes a fill at t−1 and earns the t−1 to t return.${assumptions.intraday ? ' Positions flatten at UTC session boundaries.' : ''}`}>
    <QuantChart label={`${title} chart`} yLabel={kind} xLabel="Modeled bar" vertical={test.boundary} horizontal={positions || risk ? 0 : 100}
      xFormat={(value) => decimal(Math.round(value))} yFormat={positions || risk ? pct : decimal} lines={lines} />
    {!positions && !risk && <Legend items={[[ 'Net strategy', 'accent'], ['Before costs', 'pos'], ['Underlying benchmark', 'muted'], ['Holdout starts at dashed line', 'touch']]} />}
    {topic === 'families' && <ResultTable label="Strategy family holdout metrics" rows={families} />}
    {VALIDATION_TOPICS.has(topic) && <ResultTable label="Training and holdout metrics" rows={topic === 'validation'
      ? test.validation.map((block) => [`Holdout bars ${block.from}–${block.to}`, block]) : phaseRows} />}
  </Experiment>;
}

const INITIAL = { dataset: 'equity', signal: 'trend', lookback: 20, gross: 100, cost: 8, slippage: 5, split: 65,
  seed: 42, csvYear: '252', riskFree: 0 };

export function Research({ openOverfit }) {
  const [topic, setTopic] = useState('equity');
  const [settings, setSettings] = useState(INITIAL);
  const [uploaded, setUploaded] = useState(null);
  const choose = (id) => {
    setTopic(id);
    const preset = PRESETS[id];
    if (preset) setSettings((current) => ({ ...current, dataset: current.dataset === 'csv' ? 'csv' : preset[0], signal: preset[1] }));
  };
  const change = (field, value) => setSettings((current) => ({ ...current, [field]: value }));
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
          : <Strategy topic={topic} description={description} settings={settings} change={change} uploaded={uploaded} upload={upload} openOverfit={openOverfit} />}
    </div>
  </div>;
}
