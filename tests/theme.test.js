import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveTheme, overrideToStore } from '../src/ui/theme.js';

test('with no stored override the theme follows the system preference', () => {
  assert.equal(resolveTheme(null, true), 'dark');
  assert.equal(resolveTheme(null, false), 'light');
  assert.equal(resolveTheme('junk', true), 'dark');
});

test('a stored override wins over the system preference', () => {
  assert.equal(resolveTheme('light', true), 'light');
  assert.equal(resolveTheme('dark', false), 'dark');
});

test('choosing the same theme as the system clears the override, so the app keeps following the system', () => {
  assert.equal(overrideToStore('dark', true), null);
  assert.equal(overrideToStore('light', false), null);
});

test('choosing a theme that differs from the system stores it', () => {
  assert.equal(overrideToStore('light', true), 'light');
  assert.equal(overrideToStore('dark', false), 'dark');
});

test('Night desk chart text meets WCAG AA (4.5:1) on the chart background', async () => {
  const { readFileSync } = await import('node:fs');
  const css = readFileSync('src/ui/styles.css', 'utf8');
  const token = (name) => css.match(new RegExp(`${name}:\\s*(#[0-9a-fA-F]{6})`))[1];
  const lum = (hex) => {
    const [r, g, b] = [1, 3, 5].map((k) => parseInt(hex.slice(k, k + 2), 16) / 255).map((c) => (c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4));
    return .2126 * r + .7152 * g + .0722 * b;
  };
  const ratio = (a, b) => (Math.max(lum(a), lum(b)) + .05) / (Math.min(lum(a), lum(b)) + .05);
  for (const name of ['--chart-muted', '--chart-text']) assert.ok(ratio(token(name), token('--chart-bg')) >= 4.5, name);
});
