// Light/dark theme with a system default.
// A stored value is an explicit override. It is only written when the user's
// choice differs from the system preference at that moment, so a visitor who
// never chose (or chose what the system already shows) keeps following the
// system when it changes.

export const THEME_KEY = 'market-tracker-theme';

export function resolveTheme(stored, systemDark) {
  if (stored === 'light' || stored === 'dark') return stored;
  return systemDark ? 'dark' : 'light';
}

export function overrideToStore(choice, systemDark) {
  return choice === (systemDark ? 'dark' : 'light') ? null : choice;
}
