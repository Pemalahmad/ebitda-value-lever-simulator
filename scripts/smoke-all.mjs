#!/usr/bin/env node
// Browser smoke tests against the built site: serves dist/ on a free local port and runs each script that needs
// no outside service. Build first (`npm run build`). Needs Playwright, which is not a dependency:
//   npm i --no-save playwright && npx playwright install chromium && npm run smoke
// Exits 1 if any script fails. The shared-case scripts are left out: they write to the live case backend.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createServer } from '../server/index.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const SCRIPTS = [['smoke-tabs.mjs'], ['smoke-quant.mjs'], ['smoke-pulse.mjs'], ['smoke-private-gcc.mjs', '--fixture']];

if (!existsSync(`${ROOT}dist/index.html`)) { console.error('No build found. Run `npm run build` first.'); process.exit(1); }
const server = createServer();
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const url = `http://127.0.0.1:${server.address().port}/`;
let failed = 0;
for (const [script, ...args] of SCRIPTS) {
  const started = Date.now();
  // Not spawnSync: that would block this process, and with it the server the script is talking to.
  const code = await new Promise((resolve) => spawn(process.execPath, [`${ROOT}scripts/${script}`, url, ...args], { stdio: 'inherit' }).on('close', resolve));
  const seconds = ((Date.now() - started) / 1000).toFixed(0);
  console.log(`${code === 0 ? 'PASS' : 'FAIL'}  ${script} (${seconds}s)`);
  if (code !== 0) failed += 1;
}
server.close();
console.log(failed ? `smoke: FAIL (${failed} of ${SCRIPTS.length})` : 'smoke: PASS');
process.exit(failed ? 1 : 0);
