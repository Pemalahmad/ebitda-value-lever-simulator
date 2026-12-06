// The memo's JSON output, number-key tab shortcuts and the waterfall's text rows.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { getSector, evaluate, bridge, memoData } from '../src/engine/index.js';
import { TABS, tabForKey } from '../src/ui/routes.js';
import { waterfallRows } from '../src/ui/waterfallRows.js';

const run = (...args) => execFileSync('node', ['bin/value-memo.js', ...args], { encoding: 'utf8' });

test('--json prints the memo figures as JSON that matches the engine', () => {
  const out = JSON.parse(run('--sector', 'realEstate', '--scenario', 'Value engineering', '--json'));
  const sector = getSector('realEstate');
  const e = evaluate(sector, sector.scenarios['Value engineering']);
  assert.deepEqual(out.sector, { id: 'realEstate', name: sector.name });
  assert.equal(out.unit, 'AED millions');
  assert.equal(out.verdict, 'Approve');
  assert.equal(out.baseline.ebitda, e.cmp.base.ebitda);
  assert.equal(out.scenario.ebitda, e.cmp.scn.ebitda);
  assert.equal(out.change.valueCreated, e.cmp.valueCreated);
  assert.equal(out.businessCase.npv, e.bc.npv);
  assert.equal(out.businessCase.paybackMonths, 7);
  assert.equal(out.levers.construction, 670);
  assert.deepEqual(out.leverRanking.map((x) => x.rank), out.leverRanking.map((_, i) => i + 1));
  assert.equal(out.leverRanking[0].id, 'price');
});

test('the JSON bridge adds up from baseline to scenario', () => {
  for (const sector of ['realEstate', 'hospitality', 'retail']) {
    const s = getSector(sector);
    for (const name of Object.keys(s.scenarios)) {
      const { bridge: b } = memoData(s, s.scenarios[name]);
      const sum = b.steps.reduce((t, step) => t + step.delta, b.start);
      assert.ok(Math.abs(sum - b.end) < 1e-6, `${sector} / ${name}`);
    }
  }
});

test('--json stays valid when there is no IRR, and for an untouched baseline', () => {
  const down = JSON.parse(run('--sector', 'realEstate', '--scenario', 'Market correction', '--json'));
  assert.equal(down.businessCase.irr, null);
  assert.equal(down.verdict, 'Do not approve as framed');
  const base = JSON.parse(run('--sector', 'retail', '--json'));
  assert.equal(base.verdict, 'Baseline');
  assert.equal(base.change.ebitda, 0);
  assert.deepEqual(base.bridge.steps, []);
});

test('number keys open the tabs in bar order and nothing else', () => {
  TABS.forEach((tab, i) => assert.equal(tabForKey(String(i + 1)), tab.id));
  for (const key of ['0', String(TABS.length + 1), 'a', '/', 'Enter', '12', '']) assert.equal(tabForKey(key), null, key);
});

test('waterfall rows give the start, each step with its running total, and the end', () => {
  const rows = waterfallRows({ start: 100, end: 115, steps: [{ label: 'Price', delta: 25 }, { label: 'Cost', delta: -10 }, { label: 'Cycle', delta: 0 }] }, 'Baseline', 'Scenario');
  assert.deepEqual(rows, [
    { label: 'Baseline', kind: 'total', change: null, total: 100 },
    { label: 'Price', kind: 'up', change: 25, total: 125 },
    { label: 'Cost', kind: 'down', change: -10, total: 115 },
    { label: 'Cycle', kind: 'flat', change: 0, total: 115 },
    { label: 'Scenario', kind: 'end', change: null, total: 115 },
  ]);
  const s = getSector('hospitality');
  const b = bridge(s, s.scenarios['Peak season push']);
  const live = waterfallRows(b);
  assert.equal(live.length, b.steps.length + 2);
  assert.ok(Math.abs(live.at(-2).total - b.end) < 1e-6, 'the last step lands on the closing total');
});
