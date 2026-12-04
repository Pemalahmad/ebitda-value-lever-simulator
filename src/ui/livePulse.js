// Keeps the Live Market data current while the page is open: re-reads live/pulse.json (published
// with every scheduled refresh) once a minute and whenever the tab becomes visible again.
import { useEffect, useState } from 'react';
import { changedMarkets } from '../engine/pulse.js';

const newer = (a, b) => Date.parse(a?.generatedAt) > Date.parse(b?.generatedAt);

export function useLivePulse(initial, intervalMs = 60_000) {
  const [state, setState] = useState({ pulse: initial, checkedAt: null, changed: {}, changedAt: null, status: 'bundled' });
  useEffect(() => {
    let active = true;
    const check = async () => {
      if (typeof document !== 'undefined' && document.hidden) return;
      try {
        const response = await fetch(`${import.meta.env.BASE_URL}live/pulse.json`, { cache: 'no-cache' });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const next = await response.json();
        if (!active || !Array.isArray(next?.markets)) return;
        setState((cur) => (newer(next, cur.pulse)
          ? { pulse: next, checkedAt: Date.now(), changed: changedMarkets(cur.pulse, next), changedAt: Date.now(), status: 'live' }
          : { ...cur, checkedAt: Date.now(), status: 'live' }));
      } catch {
        // A failed check is not a check: keep the time of the last success and say the feed is offline.
        if (active) setState((cur) => ({ ...cur, status: 'offline' }));
      }
    };
    check();
    const timer = setInterval(check, intervalMs);
    const onVisible = () => { if (!document.hidden) check(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => { active = false; clearInterval(timer); document.removeEventListener('visibilitychange', onVisible); };
  }, [intervalMs]);
  return state;
}
