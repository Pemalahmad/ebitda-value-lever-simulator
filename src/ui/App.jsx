import React, { useEffect, useMemo, useState } from 'react';
import { getSector, baseLevers, evaluate, investmentByLever, examplePlan, portfolioCaseSettings } from '../engine/index.js';
import { LeverPanel } from './components/Levers.jsx';
import { ValuePlanView } from './components/ValuePlanView.jsx';
import { initialInvestmentReview } from './components/InvestmentReview.jsx';
import { PortfolioView } from './components/PortfolioView.jsx';
import { MarketView } from './components/MarketView.jsx';
import { PulseView } from './components/PulseView.jsx';
import { useLivePulse } from './livePulse.js';
import BUNDLED_PULSE from '../../data/pulse/pulse.json';
import { EntryView } from './components/EntryView.jsx';
import { Icon } from './components/Icons.jsx';
import { ChecksButton, ChecksDrawer, useChecks } from './components/ChecksDrawer.jsx';
import { CommandPalette, PaletteButton, usePaletteShortcut } from './components/CommandPalette.jsx';
import { onNavigation } from './navigation.js';
import { Sparks } from './components/Effects.jsx';
import { readHash, writeHash, loadTrackers, saveTrackers } from './state.js';
import { THEME_KEY, resolveTheme, overrideToStore } from './theme.js';

import { TABS } from './routes.js';
// Old links (#tab=simulator, scorecard, case, memo) open the matching section of the Value Plan.
const LEGACY = { simulator: 'vp-value', scorecard: 'vp-scorecard', case: 'vp-case', memo: 'vp-memo', tracker: 'vp-tracker' };
const LAB_LINKS = { investment: 'pl-investment', risk: 'pl-impact', stress: 'pl-impact', cases: 'pl-impact', quant: 'pl-impact' };
const WIDE = ['pulse', 'market', 'entry', 'portfolio'];
function readOverride() {
  try { return window.localStorage.getItem(THEME_KEY); } catch { return null; } // Storage can be unavailable in locked-down contexts.
}
const systemQuery = () => (typeof window === 'undefined' ? null : window.matchMedia?.('(prefers-color-scheme: dark)'));

export default function App() {
  const initial = useMemo(readHash, []);
  const [caseInvitation, setCaseInvitation] = useState(initial.invitation);
  const [sectorId, setSectorId] = useState(initial.sector);
  const [tab, setTab] = useState(Object.hasOwn(LAB_LINKS, initial.tab) ? 'portfolio' : LEGACY[initial.tab] ? 'value' : TABS.some((t) => t.id === initial.tab) ? initial.tab : 'pulse');
  const [bySector, setBySector] = useState(() => ({ [initial.sector]: { ...baseLevers(getSector(initial.sector)), ...initial.levers } }));
  const [activeScenario, setActiveScenario] = useState(null);
  const [shared, setShared] = useState(false);
  const [plays, setPlays] = useState({});
  const [portfolioReference, setPortfolioReference] = useState(null);
  const [investment, setInvestment] = useState(initialInvestmentReview);
  const [investmentLink, setInvestmentLink] = useState(initial.tab === 'investment');
  const [labView, setLabView] = useState(['risk', 'stress', 'cases', 'quant'].includes(initial.tab) ? initial.tab : 'impact');
  const [intercompany, setIntercompany] = useState([]);
  const [checksOpen, setChecksOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  usePaletteShortcut(setPaletteOpen);
  const [themeOverride, setThemeOverride] = useState(readOverride);
  const [systemDark, setSystemDark] = useState(() => Boolean(systemQuery()?.matches));
  const theme = resolveTheme(themeOverride, systemDark);
  const toggleTheme = () => {
    const next = overrideToStore(theme === 'dark' ? 'light' : 'dark', systemDark);
    setThemeOverride(next);
    try { if (next) window.localStorage.setItem(THEME_KEY, next); else window.localStorage.removeItem(THEME_KEY); } catch { /* Keep the in-session preference. */ }
  };
  const [trackers, setTrackers] = useState(loadTrackers);
  // One live market feed for the whole app, so every tab that uses prices moves together.
  const live = useLivePulse(BUNDLED_PULSE);

  const sector = getSector(sectorId);
  const levers = bySector[sectorId] ?? baseLevers(sector);
  const e = useMemo(() => evaluate(sector, levers), [sector, levers]);
  const cost = useMemo(() => investmentByLever(sector, levers), [sector, levers]);
  const checks = useChecks(bySector, plays, intercompany, trackers, investment.input);

  const portfolioRoute = investmentLink ? 'investment' : labView === 'impact' ? 'portfolio' : labView;
  const route = tab === 'portfolio' ? portfolioRoute : tab;
  useEffect(() => writeHash(sectorId, levers, baseLevers(sector), route), [sectorId, levers, sector, route]);
  useEffect(() => {
    const id = Object.hasOwn(LAB_LINKS, initial.tab) ? LAB_LINKS[initial.tab] : LEGACY[initial.tab];
    if (id) {
      const scroll = setTimeout(() => document.getElementById(id)?.scrollIntoView({ block: 'start' }), 60);
      return () => clearTimeout(scroll);
    }
  }, [initial.tab]);
  const go = (id) => { setInvestmentLink(false); setTab(id); window.scrollTo({ top: 0 }); };
  // Palette jumps: switch tab and Portfolio Lab view, then bring the view into sight.
  useEffect(() => onNavigation(['tab', 'lab'], ({ tab: next, lab }) => {
    setInvestmentLink(false);
    if (next) setTab(next);
    if (lab) setLabView(lab);
    setTimeout(() => {
      const target = lab ? document.getElementById(LAB_LINKS[lab] ?? 'pl-impact') : null;
      if (target) target.scrollIntoView({ block: 'start' }); else window.scrollTo({ top: 0 });
    }, 60);
  }), []);
  useEffect(() => { document.documentElement.dataset.theme = theme; }, [theme]);
  useEffect(() => {
    const query = systemQuery();
    if (!query) return undefined;
    const follow = (event) => setSystemDark(event.matches);
    query.addEventListener('change', follow);
    return () => query.removeEventListener('change', follow);
  }, []);

  useEffect(() => saveTrackers(trackers), [trackers]);
  const setPlan = (plan) => setTrackers((t) => ({ ...t, [plan.sectorId]: plan }));
  const loadLevers = (targets) => {
    setActiveScenario(null);
    setBySector((s) => ({ ...s, [sectorId]: { ...baseLevers(sector), ...targets } }));
  };
  const importPlan = (plan) => {
    setPlan(plan);
    if (plan.sectorId !== sectorId) pickSector(plan.sectorId);
  };
  const deletePlan = () => setTrackers((t) => Object.fromEntries(Object.entries(t).filter(([k]) => k !== sectorId)));
  const openExample = () => {
    const plan = trackers.urbanServices ?? examplePlan();
    setPlan(plan);
    setActiveScenario(null);
    setSectorId('urbanServices');
    setBySector((s) => ({ ...s, urbanServices: { ...baseLevers(getSector('urbanServices')), ...plan.targets } }));
    setTimeout(() => document.getElementById('vp-tracker')?.scrollIntoView({ block: 'start' }), 60);
  };

  const setLever = (id, value) => {
    setActiveScenario(null);
    setBySector((s) => ({ ...s, [sectorId]: { ...levers, [id]: value } }));
  };
  const nudge = (id) => {
    const l = sector.levers.find((x) => x.id === id);
    const span = Math.max(Math.abs(l.base) * 0.1, l.step);
    const raw = levers[id] + span * l.good;
    const snapped = Math.round(raw / l.step) * l.step;
    setLever(id, Math.min(l.max, Math.max(l.min, +snapped.toFixed(4))));
  };
  const reset = () => {
    setActiveScenario(null);
    setBySector((s) => ({ ...s, [sectorId]: baseLevers(sector) }));
  };
  const applyScenario = (name) => {
    setActiveScenario(name);
    setBySector((s) => ({ ...s, [sectorId]: { ...baseLevers(sector), ...sector.scenarios[name] } }));
  };
  const pickSector = (id) => {
    setSectorId(id);
    setActiveScenario(null);
    setBySector((s) => (s[id] ? s : { ...s, [id]: baseLevers(getSector(id)) }));
  };
  const loadPortfolioCase = (saved) => {
    if (investment.ballots.length) throw new Error('The current proposal is locked to collected assessments.');
    const settings = portfolioCaseSettings(saved);
    setBySector(settings.bySector);
    setPlays(settings.plays);
    setActiveScenario(null);
    setInvestment({ ...initialInvestmentReview(), input: settings.investment });
  };
  const share = async () => {
    try {
      const url = new URL(window.location.href);
      const params = new URLSearchParams(url.hash.slice(1));
      params.delete('workspace');
      params.delete('access');
      url.hash = params;
      await navigator.clipboard.writeText(url.href);
      setShared(true);
      setTimeout(() => setShared(false), 1500);
    } catch {
      /* clipboard blocked */
    }
  };

  return (
    <div className="app">
      <header className="top no-print">
        <div className="brand">
          <div className="logo" aria-hidden="true">
            <svg viewBox="0 0 32 32" width="30" height="30"><rect width="32" height="32" rx="9" fill="var(--text)" /><circle cx="10" cy="21" r="2.2" fill="var(--bg)" /><circle cx="16" cy="15" r="2.2" fill="var(--bg)" /><circle cx="22" cy="11" r="2.2" fill="var(--gold)" /></svg>
          </div>
          <div>
            <h1>Value Lever</h1>
            <div className="brand-sub">Dubai market &amp; value tracker</div>
          </div>
        </div>
        <nav className="tabs" role="tablist" aria-label="Sections">
          {TABS.map((t) => (
            <button key={t.id} role="tab" aria-label={t.label} aria-selected={tab === t.id} className={`tab ${tab === t.id ? 'on' : ''}`} onClick={() => go(t.id)}><span className="tab-full">{t.label}</span><span className="tab-compact">{t.compact}</span></button>
          ))}
        </nav>
        <div className="player">
          <PaletteButton onOpen={() => setPaletteOpen(true)} />
          <ChecksButton result={checks} onOpen={() => setChecksOpen(true)} />
          <button className="ghost sm icon-btn" onClick={toggleTheme} aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`} title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}>
            <Icon name={theme === 'dark' ? 'sun' : 'moon'} size={15} />
          </button>
          <button className="ghost sm share-btn" onClick={share} aria-label={shared ? 'Link copied' : 'Share'} title="Copy a link to this view"><Icon name="link" size={14} /><span>{shared ? 'Copied' : 'Share'}</span></button>
        </div>
      </header>

      <Sparks enabled={tab !== 'portfolio'}>
      <main className={`layout ${WIDE.includes(tab) ? 'wide' : ''}`}>
        {tab === 'value' && <LeverPanel sector={sector} levers={levers} cost={cost} onChange={setLever} onReset={reset} onScenario={applyScenario} activeScenario={activeScenario} />}
        <div className="center" key={tab}>
          {tab === 'portfolio' && <PortfolioView investment={investment} setInvestment={setInvestment} bySector={bySector} plays={plays} setPlays={setPlays} reference={portfolioReference} setReference={setPortfolioReference} onLoadCase={loadPortfolioCase} caseInvitation={caseInvitation} clearInvitation={setCaseInvitation}
            labView={labView} setLabView={(view) => { setInvestmentLink(false); setLabView(view); }} intercompany={intercompany} setIntercompany={setIntercompany} live={live} onOpenSector={(id) => { pickSector(id); go('value'); }} />}
          {tab === 'pulse' && <PulseView live={live} onOpenSector={(id) => { pickSector(id); go('value'); }} />}
          {tab === 'market' && <MarketView />}
          {tab === 'entry' && <EntryView />}
          {tab === 'value' && <ValuePlanView sector={sector} levers={levers} e={e} onNudge={nudge} onPickSector={pickSector} tracker={{ plan: trackers[sectorId] ?? null, onChange: setPlan, onImport: importPlan, onLoadLevers: loadLevers, onOpenExample: openExample, onDelete: deletePlan }} />}
        </div>
      </main>
      </Sparks>

      <ChecksDrawer open={checksOpen} onClose={() => setChecksOpen(false)} result={checks} />
      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
      <footer className="foot no-print">
        Independent market analysis. Public figures link to their sources; operating models and scenarios are illustrative. Not affiliated with or endorsed by DLD. Method: <code>docs/methodology.md</code>.
      </footer>
    </div>
  );
}
