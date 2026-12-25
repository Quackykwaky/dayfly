// node tests/e2e/run.mjs [group ...]   No argument runs every group, one browser at a time.
// Real Chrome, fake camera only. Films and screenshots stay in %TEMP%/dayfly-e2e.
// E2E_DIST tests another build folder. E2E_VERBOSE=1 prints console errors from the page.
import { existsSync } from 'node:fs';
import path from 'node:path';
import { DIST, Group, OUT, launch, startServer } from './lib.mjs';

const GROUPS = ['day', 'formats', 'live', 'lifecycle', 'seal', 'swarm', 'swarmedge', 'layout', 'layoutwide', 'access', 'offline', 'chaos'];
const want = process.argv.slice(2);
const unknown = want.filter((g) => !GROUPS.includes(g));
if (unknown.length) { console.error(`Unknown group: ${unknown.join(', ')}. Choose from: ${GROUPS.join(', ')}`); process.exit(2); }
if (!existsSync(path.join(DIST, 'index.html'))) { console.error('Build the app first: npm run build'); process.exit(2); }

const results = [];
for (const name of want.length ? want : GROUPS) {
  console.log(`\n${name}`);
  const g = new Group(name), t = Date.now();
  let server, browser;
  try {
    const { default: test, options = {} } = await import(`./groups/${name}.mjs`);
    server = await startServer(options.server);
    browser = await launch(options.args);
    await test({ g, browser, server, url: server.url });
  } catch (e) { g.ok(false, `${name} stopped early:`, e.stack); }
  await browser?.close().catch(() => {});
  await server?.close().catch(() => {});
  results.push({ name, passed: g.passed, failed: g.failed, s: (Date.now() - t) / 1000 });
}
console.log('\ngroup        checks  failed  time');
for (const r of results) console.log(`${r.name.padEnd(12)} ${String(r.passed + r.failed).padStart(6)}  ${String(r.failed).padStart(6)}  ${r.s.toFixed(0)}s`);
console.log(`Files: ${OUT}`);
process.exit(results.some((r) => r.failed || !r.passed) ? 1 : 0);
