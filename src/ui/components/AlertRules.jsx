// Alert rules the viewer sets, checked against the live data, with markers on the widgets they point at.
import React, { useEffect, useMemo, useState } from 'react';
import { ALERT_TYPES, DEFAULT_RULES, FUND_ACTIONS, MOVE_PERIODS, WINDOW_DAYS, alertTargets, describeRule, evaluateAlerts, validRule } from '../../engine/alerts.js';
import { GCC_FUNDS } from '../../engine/funds.js';
import { MARK_PERIODS } from '../../engine/marks.js';

const KEY = 'vls.alerts.v1';
const EVENT = 'vls-alerts';
// When the browser refuses to store rules (blocked or full storage) they live here for the page's lifetime.
let memory = null;
const load = () => {
  if (memory) return memory;
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    return Array.isArray(saved) ? saved.filter(validRule) : DEFAULT_RULES;
  } catch { return DEFAULT_RULES; }
};

/** The viewer's rules, shared by every widget on the page and kept in this browser. */
export function useAlertRules() {
  const [rules, setState] = useState(() => (typeof window === 'undefined' ? DEFAULT_RULES : load()));
  useEffect(() => {
    const sync = () => setState(load());
    window.addEventListener(EVENT, sync);
    window.addEventListener('storage', sync);
    return () => { window.removeEventListener(EVENT, sync); window.removeEventListener('storage', sync); };
  }, []);
  const setRules = (next) => {
    try { localStorage.setItem(KEY, JSON.stringify(next)); memory = null; } catch { memory = next; /* storage blocked: rules last for this page only */ }
    setState(next);
    window.dispatchEvent(new Event(EVENT));
  };
  return [rules, setRules];
}

/** Rules, their results and the marker targets, for one pulse snapshot. rows: portfolio sectors in AED m. */
export function useAlerts(pulse, rows) {
  const [rules, setRules] = useAlertRules();
  const results = useMemo(() => (pulse ? evaluateAlerts(rules, { pulse, rows }) : []), [rules, pulse, rows]);
  const targets = useMemo(() => alertTargets(results), [results]);
  return { rules, setRules, results, targets };
}

export const AlertMark = ({ label = 'Alert' }) => <span className="alert-mark" title="One of your alert rules points here">{label}</span>;

const BLANK = {
  'deal-size': { minPct: 5 },
  'market-move': { market: 'dewa', period: 'd1', mode: 'sigma', threshold: 2, direction: 'either' },
  'fund-move': { fund: 'any', action: 'any' },
  'portfolio-mark': { period: 'w1', minPct: 3 },
  headline: { words: '' },
};

function AddRule({ markets, onAdd, onRestore }) {
  const [type, setType] = useState('market-move');
  const [draft, setDraft] = useState(BLANK['market-move']);
  const set = (p) => setDraft((d) => ({ ...d, ...p }));
  const pick = (t) => { setType(t); setDraft(BLANK[t]); };
  const rule = { id: 'draft', type, ...draft, on: true };
  const ok = validRule(rule);
  const labels = Object.fromEntries(markets.map((m) => [m.id, m.label]));
  const number = (key, label, step = 0.5) => <label>{label}<input type="number" min={0} step={step} value={draft[key]} onChange={(e) => set({ [key]: e.target.value === '' ? '' : Number(e.target.value) })} /></label>;
  return <aside className="alert-add" aria-label="Add an alert rule">
    <h4>Add a rule</h4>
    <div className="journal-form alert-form">
      <label className="wide">Watch for<select value={type} onChange={(e) => pick(e.target.value)}>{ALERT_TYPES.map(([id, text]) => <option key={id} value={id}>{text}</option>)}</select></label>
      {type === 'deal-size' && number('minPct', 'Deal size, % of a sector', 1)}
      {type === 'market-move' && <>
        <label className="wide">Market<select value={draft.market} onChange={(e) => set({ market: e.target.value })}>{markets.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}</select></label>
        <label>Over<select value={draft.period} onChange={(e) => set({ period: e.target.value })}>{MOVE_PERIODS.map(([id, text]) => <option key={id} value={id}>{text}</option>)}</select></label>
        <label>Measured in<select value={draft.mode} onChange={(e) => set({ mode: e.target.value })}><option value="sigma">Standard deviations</option><option value="pct">Percent</option></select></label>
        {number('threshold', draft.mode === 'sigma' ? 'At least (σ)' : 'At least (%)')}
        <label>Direction<select value={draft.direction} onChange={(e) => set({ direction: e.target.value })}><option value="either">Either way</option><option value="up">Up</option><option value="down">Down</option></select></label>
      </>}
      {type === 'fund-move' && <>
        <label>Fund<select value={draft.fund} onChange={(e) => set({ fund: e.target.value })}><option value="any">Any GCC fund</option>{GCC_FUNDS.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}</select></label>
        <label>Doing<select value={draft.action} onChange={(e) => set({ action: e.target.value })}><option value="any">Anything</option>{FUND_ACTIONS.map((a) => <option key={a} value={a}>{a}</option>)}</select></label>
      </>}
      {type === 'portfolio-mark' && <>
        <label>Over<select value={draft.period} onChange={(e) => set({ period: e.target.value })}>{MARK_PERIODS.map(([id, text]) => <option key={id} value={id}>{text}</option>)}</select></label>
        {number('minPct', 'At least (%), either way')}
      </>}
      {type === 'headline' && <label className="wide">Words, separated by commas<input value={draft.words} onChange={(e) => set({ words: e.target.value })} placeholder="e.g. Emaar, Salik, Jebel Ali" /></label>}
    </div>
    <p className="alert-preview">{ok ? describeRule(rule, labels) : 'Fill in the rule to see it as a sentence.'}</p>
    <div className="row-actions">
      <button type="button" className="btn primary" disabled={!ok} onClick={() => { onAdd({ ...rule, id: `r-${Date.now().toString(36)}` }); pick(type); }}>Add rule</button>
      <button type="button" className="btn" onClick={onRestore}>Restore the examples</button>
    </div>
  </aside>;
}

export function AlertRules({ alerts, pulse }) {
  const { rules, setRules, results } = alerts;
  const markets = useMemo(() => pulse.markets.filter((m) => m.interval !== '1mo' && m.series?.length).map((m) => ({ id: m.id, label: m.label })), [pulse]);
  const on = results.filter((r) => r.rule.on !== false);
  const firing = on.filter((r) => r.hits.length);
  const update = (id, patch) => setRules(rules.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  const remove = (id) => setRules(rules.filter((r) => r.id !== id));
  return <div className="alerts">
    <div className="alerts-main">
      <p className="alerts-summary"><b>{firing.length}</b> of {on.length} rule{on.length === 1 ? '' : 's'} firing{results.length > on.length ? ` · ${results.length - on.length} switched off` : ''}. Rules that fire mark the deals, fund moves, markets and headlines they point at, here and in the Quant Lab.</p>
      {results.length === 0 ? <p className="muted">No rules. Add one, or restore the examples.</p> : <ol className="alert-list">
        {results.map(({ rule, text, reading, hits }) => {
          const off = rule.on === false;
          const list = hits.filter((h) => h.link);
          return <li key={rule.id} className={off ? 'off' : hits.length ? 'firing' : ''}>
            <div className="alert-line">
              <button type="button" className="alert-switch" role="switch" aria-checked={!off} aria-label={`${off ? 'Switch on' : 'Switch off'}: ${text}`} onClick={() => update(rule.id, { on: off })}><i /></button>
              <span className="alert-text"><b>{text}</b><small>Now: {reading}</small></span>
              <span className={`chip sm ${off ? '' : hits.length ? 'neg' : 'pos'}`}>{off ? 'Off' : hits.length ? `Firing · ${hits.length}` : 'Quiet'}</span>
              <button type="button" className="alert-del" aria-label={`Delete: ${text}`} title="Delete rule" onClick={() => remove(rule.id)}>×</button>
            </div>
            {!off && list.length > 0 && <ul className="alert-hits">
              {list.slice(0, 3).map((h) => <li key={h.key}><a href={h.link} target="_blank" rel="noreferrer">{h.title}</a>{h.detail && <small>{h.detail}</small>}</li>)}
              {list.length > 3 && <li className="muted">and {list.length - 3} more, marked below</li>}
            </ul>}
          </li>;
        })}
      </ol>}
      <details className="fund-rules alert-method">
        <summary>How rules are checked</summary>
        <dl>
          <div><dt>Deal size</dt><dd>Deals from the last {WINDOW_DAYS.deals} days with a stated amount, against the modelled value of each portfolio sector they name.</dd></div>
          <div><dt>Market move</dt><dd>The close-to-close move over 1, 5 or 21 trading days. In standard deviations: the log move divided by the daily volatility of the 60 trading days before it, scaled by the square root of the days.</dd></div>
          <div><dt>Fund move</dt><dd>GCC sovereign fund moves from the last {WINDOW_DAYS.funds} days, read as in the Quant Lab.</dd></div>
          <div><dt>Portfolio mark</dt><dd>The marked-to-market change of the six modelled businesses over the period, either way.</dd></div>
          <div><dt>Headline words</dt><dd>Whole words, any case, in headlines from the last {WINDOW_DAYS.headlines} days.</dd></div>
          <div><dt>Where</dt><dd>Rules stay in this browser and are checked on every data refresh. Not investment advice.</dd></div>
        </dl>
      </details>
    </div>
    <AddRule markets={markets} onAdd={(r) => setRules([...rules, r])} onRestore={() => setRules(DEFAULT_RULES)} />
  </div>;
}
