import assert from 'node:assert/strict';
import test from 'node:test';
import { alpha } from '../src/ui/components/quant/charts/viewport.js';

test('alpha accepts the colour forms a CSS token can hold', () => {
  assert.equal(alpha('#26a17b', .5), 'rgba(38, 161, 123, 0.5)');
  assert.equal(alpha('#abc', 1), 'rgba(170, 187, 204, 1)');
  assert.equal(alpha('rgb(1, 2, 3)', .25), 'rgba(1, 2, 3, 0.25)');
  assert.equal(alpha('rgba(1, 2, 3, 0.8)', .5), 'rgba(1, 2, 3, 0.4)');
  assert.equal(alpha(' #0f1318 ', .1), 'rgba(15, 19, 24, 0.1)');
  assert.equal(alpha('not-a-colour', .3), 'rgba(128, 128, 128, 0.3)', 'unknown values fall back to a visible grey');
});
