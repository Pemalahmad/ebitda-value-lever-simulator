import React, { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { getSector, baseLevers, evaluate, investmentByLever, examplePlan, portfolioCaseSettings } from '../engine/index.js';
import { initialInvestmentReview } from './investmentState.js';
import { useLivePulse } from './livePulse.js';
import { OverviewView, StageNav } from './components/OverviewView.jsx';
import { ErrorBoundary } from './components/ErrorBoundary.jsx';
import { Card } from './components/Dots.jsx';
import { Icon } from './components/Icons.jsx';
import { ChecksButton, ChecksDrawer, useChecks } from './components/ChecksDrawer.jsx';
import { CommandPalette, PaletteButton, usePaletteShortcut, useTabKeys } from './components/CommandPalette.jsx';
import { onNavigation, requestNavigation } from './navigation.js';
import { Sparks } from './components/Effects.jsx';
import { readHash, writeHash, loadTrackers, saveTrackers } from './state.js';
import { THEME_KEY, resolveTheme, overrideToStore } from './theme.js';

import { TABS } from './routes.js';
import { recoverChunk } from './chunkRecovery.js';

// Each tab's code loads when the tab is first opened, so the first screen does not wait for the other six.
// `recoverChunk` reloads once if a release replaced the file while this page was open.
const tabCode = {
  pulse: () => import('./components/PulseView.jsx'),
  market: () => import('./components/MarketView.jsx'),
  entry: () => import('./components/EntryView.jsx'),
  value: () => import('./components/ValuePlanView.jsx'),
  levers: () => import('./components/Levers.jsx'),
  portfolio: () => import('./components/PortfolioView.jsx'),
  quant: () => import('./components/QuantLab.jsx'),
};
const lazyView = (key, name) => lazy(() => tabCode[key]().then((m) => ({ default: m[name] })).catch(recoverChunk));
const PulseView = lazyView('pulse', 'PulseView');
const MarketView = lazyView('market', 'MarketView');
const EntryView = lazyView('entry', 'EntryView');
const ValuePlanView = lazyView('value', 'ValuePlanView');
const LeverPanel = lazyView('levers', 'LeverPanel');
const PortfolioView = lazyView('portfolio', 'PortfolioView');
const QuantLab = lazy(() => tabCode.quant().catch(recoverChunk));
/** Fetches the other tabs' code while the browser is idle, so the first click on a tab does not wait. Quant Lab is left to load on demand. */
function warmTabs() {
  for (const [key, load] of Object.entries(tabCode)) if (key !== 'quant') load().catch(() => {});
}
// Old links (#tab=simulator, scorecard, case, memo) open the matching section of the Value Plan.
const LEGACY = { simulator: 'vp-value', scorecard: 'vp-scorecard', case: 'vp-case', memo: 'vp-memo', tracker: 'vp-tracker' };
const LAB_LINKS = { investment: 'pl-investment', risk: 'pl-impact', stress: 'pl-impact', cases: 'pl-impact' };
const WIDE = ['overview', 'pulse', 'market', 'entry', 'portfolio', 'quant'];
function readOverride() {
  try { return window.localStorage.getItem(THEME_KEY); } catch { return null; } // Storage can be unavailable in locked-down contexts.
}
const systemQuery = () => (typeof window === 'undefined' ? null : window.matchMedia?.('(prefers-color-scheme: dark)'));

// Which tab a `tab=` value in a link opens: Portfolio Lab views and old Value Plan links map to their tab.
const tabFor = (route) => (Object.hasOwn(LAB_LINKS, route) ? 'portfolio' : LEGACY[route] ? 'value' : TABS.some((t) => t.id === route) ? route : 'overview');
const labFor = (route) => (['risk', 'stress', 'cases'].includes(route) ? route : 'impact');
// Arrow keys move between tabs in a tablist, as the tab role promises.
function tabKeys(event) {
  const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
  const tabs = [...event.currentTarget.querySelectorAll('[role="tab"]')];
  const at = tabs.indexOf(document.activeElement);
  const next = event.key === 'Home' ? tabs[0] : event.key === 'End' ? tabs.at(-1) : step && at >= 0 ? tabs[(at + step + tabs.length) % tabs.length] : null;
  if (!next) return;
  event.preventDefault();
  next.focus();
  next.click();
}

export default function App({ initialPulse }) {
  const initial = useMemo(readHash, []);
  const [caseInvitation, setCaseInvitation] = useState(initial.invitation);
  const [sectorId, setSectorId] = useState(initial.sector);
  const [tab, setTab] = useState(tabFor(initial.tab));
  // The Quant Lab stays mounted once opened, so its chart settings, listing and imported files survive tab switches.
  const [quantOpened, setQuantOpened] = useState(tabFor(initial.tab) === 'quant');
  useEffect(() => { if (tab === 'quant') setQuantOpened(true); }, [tab]);
  const [bySector, setBySector] = useState(() => ({ [initial.sector]: { ...baseLevers(getSector(initial.sector)), ...initial.levers } }));
  const [activeScenario, setActiveScenario] = useState(null);
  const [shared, setShared] = useState(false);
  const [plays, setPlays] = useState({});
  const [portfolioReference, setPortfolioReference] = useState(null);
  const [investment, setInvestment] = useState(initialInvestmentReview);
  const [investmentLink, setInvestmentLink] = useState(initial.tab === 'investment');
  const [labView, setLabView] = useState(labFor(initial.tab));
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
  const live = useLivePulse(initialPulse);

  const sector = getSector(sectorId);
  const levers = bySector[sectorId] ?? baseLevers(sector);
  const e = useMemo(() => evaluate(sector, levers), [sector, levers]);
  const cost = useMemo(() => investmentByLever(sector, levers), [sector, levers]);
  const checks = useChecks(bySector, plays, intercompany, trackers, investment.input, live.pulse);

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
  useTabKeys(go);
  // Overview and next-step links: { tab, sector?, lab?, anchor?, workspace?, listing? }. Quant Lab fields go through the
  // shared navigation request so the lab picks them up even when it mounts after this call.
  const openTarget = (target) => {
    if (target.tab === 'checks') { setChecksOpen(true); return; }
    if (target.workspace || target.listing) { requestNavigation(target); return; }
    if (target.sector) pickSector(target.sector);
    setInvestmentLink(false);
    if (target.lab) setLabView(target.lab);
    setTab(target.tab);
    setTimeout(() => {
      const el = target.anchor ? document.getElementById(target.anchor) : target.lab ? document.getElementById('pl-impact') : null;
      if (el) el.scrollIntoView({ block: 'start' }); else window.scrollTo({ top: 0 });
    }, 60);
  };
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
  // A link pasted into the address bar of an open tab (or back/forward) changes the hash without a reload.
  useEffect(() => {
    const follow = () => {
      const next = readHash();
      setSectorId(next.sector);
      setActiveScenario(null);
      setBySector((s) => ({ ...s, [next.sector]: { ...baseLevers(getSector(next.sector)), ...next.levers } }));
      setInvestmentLink(next.tab === 'investment');
      setLabView(labFor(next.tab));
      setTab(tabFor(next.tab));
      if (next.invitation) setCaseInvitation(next.invitation);
    };
    window.addEventListener('hashchange', follow);
    return () => window.removeEventListener('hashchange', follow);
  }, []);
  useEffect(() => { document.documentElement.dataset.theme = theme; }, [theme]);
  useEffect(() => {
    const idle = window.requestIdleCallback ?? ((run) => setTimeout(run, 1500));
    const cancel = window.cancelIdleCallback ?? clearTimeout;
    const id = idle(warmTabs, { timeout: 4000 });
    return () => cancel(id);
  }, []);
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
            <h1><button type="button" className="brand-home" onClick={() => go('overview')} title="Open the strategy overview">Value Lever</button></h1>
            <div className="brand-sub">Dubai market &amp; value tracker</div>
          </div>
        </div>
        <nav className="tabs" role="tablist" aria-label="Sections" onKeyDown={tabKeys}>
          {TABS.map((t) => (
            <button key={t.id} role="tab" id={`tab-${t.id}`} aria-controls="tab-panel" tabIndex={tab === t.id ? 0 : -1} aria-label={t.label} aria-selected={tab === t.id} className={`tab ${tab === t.id ? 'on' : ''}`} onClick={() => go(t.id)}><span className="tab-full">{t.label}</span><span className="tab-compact">{t.compact}</span></button>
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
      <main className={`layout ${WIDE.includes(tab) ? 'wide' : ''}`} hidden={tab === 'quant'}>
        {tab === 'value' && <Suspense fallback={null}><LeverPanel sector={sector} levers={levers} cost={cost} onChange={setLever} onReset={reset} onScenario={applyScenario} activeScenario={activeScenario} /></Suspense>}
        {tab !== 'quant' && <div className="center" key={tab} id="tab-panel" role="tabpanel" aria-labelledby={`tab-${tab}`}>
          <ErrorBoundary resetKey={tab} onHome={() => go('overview')}>
          <Suspense fallback={<p className="quant-empty" role="status">Loading…</p>}>
          {tab === 'portfolio' && <PortfolioView investment={investment} setInvestment={setInvestment} bySector={bySector} plays={plays} setPlays={setPlays} reference={portfolioReference} setReference={setPortfolioReference} onLoadCase={loadPortfolioCase} caseInvitation={caseInvitation} clearInvitation={setCaseInvitation}
            labView={labView} setLabView={(view) => { setInvestmentLink(false); setLabView(view); }} intercompany={intercompany} setIntercompany={setIntercompany} live={live} onOpenSector={(id) => { pickSector(id); go('value'); }} />}
          {tab === 'overview' && <OverviewView live={live} bySector={bySector} plays={plays} trackers={trackers} sectorId={sectorId} checks={checks} onOpen={openTarget} onPickSector={pickSector} />}
          {tab === 'pulse' && <PulseView live={live} onOpenSector={(id) => { pickSector(id); go('value'); }} />}
          {tab === 'market' && <MarketView />}
          {tab === 'entry' && <EntryView />}
          {tab === 'value' && <ValuePlanView sector={sector} levers={levers} e={e} onNudge={nudge} onPickSector={pickSector} tracker={{ plan: trackers[sectorId] ?? null, onChange: setPlan, onImport: importPlan, onLoadLevers: loadLevers, onOpenExample: openExample, onDelete: deletePlan }} />}
          </Suspense>
          </ErrorBoundary>
          <StageNav tab={tab} onOpen={openTarget} />
        </div>}
      </main>
      </Sparks>
      {/* Outside the click-spark wrapper: that wrapper changes its root element when toggled, which would remount the lab. */}
      {quantOpened && <main className="layout wide" hidden={tab !== 'quant'}>
        <div className="center" id={tab === 'quant' ? 'tab-panel' : undefined} role="tabpanel" aria-labelledby="tab-quant">
          <ErrorBoundary resetKey="quant" onHome={() => go('overview')}>
            <div className="doc quant-doc"><Card className="impact-board">
              <Suspense fallback={<p className="quant-empty" role="status">Loading Quant Lab…</p>}><QuantLab pulse={live?.pulse} /></Suspense>
            </Card></div>
          </ErrorBoundary>
          <StageNav tab="quant" onOpen={openTarget} />
        </div>
      </main>}

      <ChecksDrawer open={checksOpen} onClose={() => setChecksOpen(false)} result={checks} onOpen={openTarget} />
      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
      <footer className="foot no-print">
        Independent market analysis. Public figures link to their sources; operating models and scenarios are illustrative. Not affiliated with or endorsed by DLD. Method: <code>docs/methodology.md</code>.
      </footer>
    </div>
  );
}
