export const REVIEW_POSITIONS = {
  approve: 'Approve', conditional: 'Approve with conditions', hold: 'Hold', decline: 'Decline',
};

export const REVIEW_PHASES = {
  not_started: 'Review not started', collecting: 'Collecting private votes', discussion: 'Discussion open', decided: 'Decided',
};

export const VOTING_REMINDERS = [[15, '15 minutes before'], [60, '1 hour before'],
  [1440, '24 hours before'], [2880, '48 hours before']];

const GST_OFFSET = 4 * 60 * 60 * 1000;
const dubaiTime = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Dubai', dateStyle: 'medium', timeStyle: 'short',
});

export function dubaiDeadlineInput(value) {
  return new Date(new Date(value).getTime() + GST_OFFSET).toISOString().slice(0, 16);
}

export function votingDeadlineIso(value) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return null;
  const date = new Date(`${value}:00+04:00`);
  if (!Number.isFinite(date.getTime()) || dubaiDeadlineInput(date) !== value) return null;
  return date.toISOString();
}

export const votingDeadlineLabel = (value) => `${dubaiTime.format(new Date(value))} GST`;
