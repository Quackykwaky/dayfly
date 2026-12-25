// Installed once, the app opens and films without a connection.
import { PHONE, cameraLive, day, film, id, keep, ready, saveSettings, seed, seen, tap } from '../lib.mjs';

export default async function ({ g, browser, url }) {
  const ctx = await browser.newContext({ ...PHONE, permissions: ['camera', 'microphone'] });
  const page = g.watch(await ctx.newPage());
  await g.step('first visit stores the app', async () => {
    await page.goto(`${url}/?test=1`); await ready(page); await saveSettings(page, { onboarded: true, name: 'Robin', countdownSec: 0 });
    await page.waitForFunction(async () => { const c = await caches.open('dayfly-v1'); const k = (await c.keys()).map((r) => r.url); return ['video-', 'geist-latin-wght', 'drag-measure', 'layout-'].every((n) => k.some((u) => u.includes(n))); }, null, { timeout: 20_000, polling: 300 });
    // Real dates: the movable clock starts again at every reload.
    await seed(page, [{ key: (await day(page)).key, clips: [{ sample: 'dog', at: Date.now() - 60_000, ms: 1500 }] }]);
    const m = await (await fetch(`${url}/manifest.webmanifest`)).json();
    g.ok(m.name && m.start_url && m.display === 'standalone' && m.icons.some((i) => /512/.test(i.sizes)), 'manifest is installable', m);
  });
  await g.step('reload offline, film, and make the film', async () => {
    await ctx.setOffline(true); await page.reload(); await ready(page); await cameraLive(page);
    g.ok(await page.evaluate(() => document.fonts.check('16px "Geist Variable"')), 'own typeface');
    await film(page, 1200); await keep(page); g.eq((await day(page)).clips.length, 2, 'clip kept');
    await page.evaluate((k) => { location.hash = `#/review/${k}`; }, (await day(page)).key); await tap(page, 'make-film'); await tap(page, 'confirm-make'); await seen(page, 'screen-film', 60_000); await g.shot(page, 'offline-film');
  });
  await g.step('swarm says it is offline, kindly', async () => {
    await page.evaluate(() => { location.hash = '#/swarm'; }); await tap(page, 'swarm-join'); await id(page, 'swarm-code').fill('ABCDE'); await tap(page, 'swarm-join-go'); await seen(page, 'swarm-error');
    g.ok(/offline/i.test(await id(page, 'swarm-error').innerText()), 'message'); await ctx.setOffline(false);
  });
  await ctx.close();
  await g.step('a browser that refuses the service worker: the app works, nothing is shouted', async () => {
    const c = await browser.newContext(PHONE), p = g.watch(await c.newPage()), loud = []; p.on('console', (m) => { if (['error', 'warning'].includes(m.type())) loud.push(m.text()); });
    await p.addInitScript(() => { navigator.serviceWorker.register = () => Promise.reject(new TypeError('An unknown error occurred when fetching the script.')); });
    await p.goto(`${url}/?sim=1`); await ready(p); await cameraLive(p); await p.waitForTimeout(500); g.eq(loud, [], 'console is quiet'); await c.close();
  });
}
