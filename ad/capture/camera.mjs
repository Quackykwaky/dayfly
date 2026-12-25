// The real app filming: coffee (with Keep) and the cafe selfie. node ad/capture/camera.mjs
import { open, point, at, seed, cast, DAY } from './lib.mjs'; import fs from 'node:fs'; import { fileURLToPath } from 'node:url';
const out = fileURLToPath(new URL('../screens/', import.meta.url)).replaceAll('\\', '/');
async function run(name, id, ms, before, secs, keep) {
  const [b, p] = await open(); await seed(p, before); await point(p, id, ms); await p.evaluate(() => { location.hash = '#/settings'; }); await p.waitForTimeout(500); await p.evaluate(() => { location.hash = '#/'; });
  await p.addStyleTag({ content: '.live{opacity:0!important}' });      // the film puts the footage back at natural speed
  await p.waitForFunction(() => { const v = document.querySelector('[data-testid=viewfinder]'); return v && v.videoWidth > 0 && !document.querySelector('[data-testid=shutter]').disabled; }); await p.waitForTimeout(1500);
  const box = await p.evaluate(() => { const q = s => { const r = document.querySelector(s)?.getBoundingClientRect(); return r && [r.x, r.y, r.width, r.height]; }; return { ring: q('.df-shutter .df-ring'), finder: q('.finder'), thumb: q('.cam-side') }; });
  const M = {}, mark = k => { M[k] = Date.now() / 1000; }, state = s => p.waitForFunction(s => document.querySelector('.df-shutter')?.dataset.state === s, s, { polling: 30 }), c = await cast(p, out + name); await p.waitForTimeout(400);
  mark('tap'); await p.getByTestId('shutter').click(); await state('recording'); mark('rec');
  if (secs < 5) { await p.waitForFunction(n => +document.querySelector('.df-shutter-face')?.textContent === n, 30 - before.reduce((s, x) => s + x[3], 0) - secs, { polling: 16 }); await p.getByTestId('shutter').click(); }
  mark('stop'); await p.getByTestId('keep').waitFor(); mark('preview'); await p.evaluate(s => { const { store } = window.__dayfly, t = store.get().pending; store.offerTake({ ...t, rec: { ...t.rec, durationMs: s * 1000 } }); }, secs); await p.waitForTimeout(1200);      // exact whole seconds for the story
  if (keep) { box.keep = await p.getByTestId('keep').boundingBox(); mark('keep'); await p.getByTestId('keep').click(); await p.waitForTimeout(1800); box.thumb = await p.getByTestId('nav-today').boundingBox(); }
  mark('end'); await c.stop(); console.log(name, c.T.length, 'frames', JSON.stringify(M), JSON.stringify(box), await p.evaluate(() => document.querySelector('.df-shutter-face')?.textContent));
  const t0 = M.tap; fs.writeFileSync(out + name + '/times.json', JSON.stringify({ marks: Object.fromEntries(Object.entries(M).map(([k, v]) => [k, +(v - t0).toFixed(3)])), t: c.T.map(v => +(v - t0).toFixed(3)), box })); await b.close();
}
await run('coffee', 'coffee', at(7, 12), [], 3, true);
await run('cafe', 'cafe-selfie', at(12, 38), DAY.slice(0, 2), 5, false);
