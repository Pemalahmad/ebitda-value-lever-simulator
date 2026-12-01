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
