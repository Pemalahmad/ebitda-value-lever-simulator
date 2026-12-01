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

test('chart colours follow the theme: a light and a dark set, each readable on its own background', async () => {
  const { readFileSync } = await import('node:fs');
  const css = readFileSync('src/ui/styles.css', 'utf8');
  // The palette block is the one that declares --chart-bg; the dark one is the [data-theme='dark'] block that does.
  const blocks = [...css.matchAll(/(:root(?:\[data-theme='dark'\])?)\s*\{([^}]*--chart-bg[^}]*)\}/g)];
  const light = blocks.find(([, sel]) => sel === ':root')?.[2];
  const dark = blocks.find(([, sel]) => sel.includes('dark'))?.[2];
  assert.ok(light && dark, 'both a light and a dark set of --chart-* tokens');
  const token = (block, name) => block.match(new RegExp(`${name}:\\s*(#[0-9a-fA-F]{6})`))[1];
  const lum = (hex) => {
    const [r, g, b] = [1, 3, 5].map((k) => parseInt(hex.slice(k, k + 2), 16) / 255).map((c) => (c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4));
    return .2126 * r + .7152 * g + .0722 * b;
  };
  const ratio = (a, b) => (Math.max(lum(a), lum(b)) + .05) / (Math.min(lum(a), lum(b)) + .05);
  assert.ok(lum(token(light, '--chart-bg')) > .8, 'light charts sit on a light background');
  assert.ok(lum(token(dark, '--chart-bg')) < .05, 'dark charts sit on a dark background');
  for (const block of [light, dark]) {
    const bg = token(block, '--chart-bg');
    for (const name of ['--chart-muted', '--chart-text']) assert.ok(ratio(token(block, name), bg) >= 4.5, `${name} text`);
    for (const name of ['--chart-up', '--chart-down', '--chart-signal']) assert.ok(ratio(token(block, name), bg) >= 3, `${name} marks`);
  }
});
