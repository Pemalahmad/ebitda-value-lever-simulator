// Loads one bundled GCC listing (public/market-history, refreshed every six hours by CI) as daily closes.
import { useEffect, useState } from 'react';
import { decodeGccArchive } from '../../../engine/gccMarket.js';

const ID = /^[a-z]{2}-[A-Z0-9]{1,12}$/;

async function historyJson(file, signal) {
  const response = await fetch(`${import.meta.env.BASE_URL}market-history/${file}`, { signal });
  if (!response.ok) throw new Error('Historical prices could not be loaded.');
  return response.json();
}

/** { catalog, instrument, bars, loading, error } for listing `id`. Nothing is fetched until `enabled`. */
export function useGccListing(id, enabled) {
  const [catalog, setCatalog] = useState(null);
  const [state, setState] = useState({ loading: true });
  useEffect(() => {
    if (!enabled || catalog) return undefined;
    const controller = new AbortController();
    historyJson('catalog.json', controller.signal).then((data) => {
      if (!Array.isArray(data?.instruments)) throw new Error('Missing archive catalog.');
      setCatalog(data);
    }).catch(() => { if (!controller.signal.aborted) setState({ error: 'Market history is unavailable. Try again later or import a CSV.' }); });
    return () => controller.abort();
  }, [enabled, catalog]);
  useEffect(() => {
    if (!enabled || !catalog) return undefined;
    const instrument = catalog.instruments.find((item) => item.id === id);
    if (!instrument || !ID.test(id)) { setState({ error: 'Unknown listing.' }); return undefined; }
    const controller = new AbortController();
    setState({ loading: true, instrument });
    historyJson(`${id}.json`, controller.signal)
      .then((rows) => setState({ instrument, bars: decodeGccArchive(rows, instrument) }))
      .catch((error) => { if (!controller.signal.aborted) setState({ instrument, error: error.message }); });
    return () => controller.abort();
  }, [enabled, catalog, id]);
  return { catalog, ...state };
}

/** One of the study files built beside the price history (breadth.json, evidence.json): { data, error }. Nothing is fetched until `enabled`. */
export function useMarketStudy(name, enabled = true) {
  const [state, setState] = useState({});
  useEffect(() => {
    if (!enabled || state.data) return undefined;
    const controller = new AbortController();
    historyJson(`${name}.json`, controller.signal)
      .then((data) => { if (data?.version !== 1) throw new Error('Unexpected study file.'); setState({ data }); })
      .catch(() => { if (!controller.signal.aborted) setState({ error: 'This study is unavailable. Try again later.' }); });
    return () => controller.abort();
  }, [name, enabled, state.data]);
  return state;
}
