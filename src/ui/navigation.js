// One pending in-app navigation request (from the command palette). Each level of the UI takes
// the fields it owns, so a view that mounts after the request still receives its part.
const EVENT = 'app:navigate';
let pending = {};

export function requestNavigation(target) {
  pending = { ...target };
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(EVENT));
}

export function takeNavigation(fields) {
  const taken = {};
  for (const f of fields) {
    if (pending[f] === undefined) continue;
    taken[f] = pending[f];
    delete pending[f];
  }
  return taken;
}

// Calls `apply` with the taken fields on mount and on every new request, when any are present.
export function onNavigation(fields, apply) {
  const run = () => {
    const taken = takeNavigation(fields);
    if (Object.keys(taken).length) apply(taken);
  };
  run();
  window.addEventListener(EVENT, run);
  return () => window.removeEventListener(EVENT, run);
}
