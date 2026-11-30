import { readPortfolioCase } from '../engine/index.js';

const PREFIX = 'evls.portfolio-case.1.';

function decode(key, value) {
  if (!value) return null;
  try {
    const item = readPortfolioCase(JSON.parse(value));
    return key === PREFIX + item.id ? item : null;
  } catch {
    return null;
  }
}

const orderCases = (items) => items.sort((a, b) => a.savedAt.localeCompare(b.savedAt) || a.id.localeCompare(b.id));

export function loadPortfolioCases() {
  try {
    const keys = Object.keys(localStorage).filter((key) => key.startsWith(PREFIX));
    return orderCases(keys.map((key) => decode(key, localStorage.getItem(key))).filter(Boolean));
  } catch {
    return [];
  }
}

export function savePortfolioCase(item) {
  localStorage.setItem(PREFIX + item.id, JSON.stringify(item));
}

export function removePortfolioCase(id) {
  localStorage.removeItem(PREFIX + id);
}

export function observePortfolioCases(setCases) {
  const change = (event) => {
    if (!event.key || event.key.startsWith(PREFIX)) setCases(loadPortfolioCases());
  };
  window.addEventListener('storage', change);
  return () => window.removeEventListener('storage', change);
}
