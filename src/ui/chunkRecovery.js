// When a new version is deployed, a tab that was already open still asks for the old code files, which no
// longer exist. The first such failure reloads the page once to pick up the current version; a second
// failure within a minute is shown to the reader instead, so a real outage never becomes a reload loop.
const KEY = 'vls.chunk-reload';
const WINDOW_MS = 60_000;

/** True for the errors browsers raise when a lazily loaded script cannot be fetched. */
export const isChunkError = (error) => /dynamically imported module|module script failed|Loading chunk|Failed to fetch/i.test(String(error?.message ?? error));

/** Whether to reload now, given when the last automatic reload happened (a stored timestamp string or null). */
export function shouldReload(last, now = Date.now()) {
  const at = Number(last);
  return !(Number.isFinite(at) && at > 0 && now - at < WINDOW_MS);
}

/** For `lazy(() => import(...).catch(recoverChunk))`: reload once on a missing code file, otherwise rethrow. */
export function recoverChunk(error) {
  if (typeof window === 'undefined' || !isChunkError(error)) throw error;
  let last = null;
  try { last = window.sessionStorage.getItem(KEY); } catch { /* storage blocked: fall through to the message */ throw error; }
  if (!shouldReload(last)) throw error;
  try { window.sessionStorage.setItem(KEY, String(Date.now())); } catch { throw error; }
  window.location.reload();
  return new Promise(() => {});   // the page is reloading; never resolve
}
