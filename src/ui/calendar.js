// The monthly evidence cadence shown on Market Tracker: the same five gates every month, placed on a real
// calendar around today, with each gate's status taken from the date. Illustrative operating rhythm, not a
// record of published releases.
const CADENCE = [
  { day: 3, kind: 'source', title: 'Monthly transaction extract', owner: 'Market intelligence', note: 'Load the latest DLD extract and reconcile the published total.' },
  { day: 10, kind: 'review', title: 'Evidence validation', owner: 'Data governance', note: 'Clear source, scope and partial-period labels through SOP gate one.' },
  { day: 17, kind: 'model', title: 'Scenario refresh', owner: 'Strategy', note: 'Update downside and liquidity cases using current volume signals.' },
  { day: 24, kind: 'decision', title: 'Decision review', owner: 'Business owner', note: 'Select the working case, record the action and assign an owner.' },
  { day: 28, kind: 'record', title: 'Board memo cut-off', owner: 'PMO', note: 'Lock the evidence pack and schedule the next review date.' },
];
const monthLabel = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });

/** { months: [last, this, next], open: index of the month holding the next gate }. `today` is read in UTC. */
export function releaseMonths(today = new Date()) {
  const y = today.getUTCFullYear();
  const m = today.getUTCMonth();
  const now = Date.UTC(y, m, today.getUTCDate());
  let nextFound = false;
  const months = [-1, 0, 1].map((offset) => {
    const first = new Date(Date.UTC(y, m + offset, 1));
    const year = first.getUTCFullYear();
    const month = first.getUTCMonth();
    const events = CADENCE.map((event) => {
      const at = Date.UTC(year, month, event.day);
      const status = at < now ? 'Complete' : nextFound ? 'Planned' : 'Next';
      if (status === 'Next') nextFound = true;
      return { ...event, status };
    });
    return { label: monthLabel.format(first), days: new Date(Date.UTC(year, month + 1, 0)).getUTCDate(), start: first.getUTCDay(), events };
  });
  const open = months.findIndex((month) => month.events.some((event) => event.status === 'Next'));
  return { months, open: open < 0 ? 1 : open };
}
