// People who tap too fast, press back at the wrong moment, and keep two tabs open.
import { PHONE, at, cameraLive, day, dial, film, hash, id, keep, ready, saveSettings, seed, seen, setClock, shutter, shutterIs, tap } from '../lib.mjs';

export default async function ({ g, browser, url }) {
  const ctx = await browser.newContext(PHONE), page = g.watch(await ctx.newPage(), 'tab one');
  await page.goto(`${url}/?sim=1`); await ready(page); await saveSettings(page, { countdownSec: 0 }); await cameraLive(page);
  const sane = async (what, p = page) => {
    const d = await day(p); g.ok(d.usedMs <= d.budgetMs && new Set(d.clips.map((c) => c.id)).size === d.clips.length, `${what}: budget holds`, d.usedMs);
    const { left, painted, total } = await dial(p); g.eq(left + painted, total, `${what}: numbers add up`);
  };
  await g.step('hammering the shutter', async () => {
    const box = await id(page, 'shutter').boundingBox();
    for (let i = 0; i < 14; i++) { await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2); await page.waitForTimeout(60); }
    await page.waitForFunction(() => { const s = window.__dayfly.store.get(); return !s.capturing; }, null, { timeout: 12_000 });
    if ((await day(page)).pending) { await seen(page, 'preview'); await tap(page, 'retake'); }
    await cameraLive(page); await shutterIs(page, 'idle'); await sane('after hammering');
  });
  await g.step('countdown on, tapping through it', async () => {
    await saveSettings(page, { countdownSec: 3 }); for (let i = 0; i < 7; i++) { await tap(page, 'shutter'); await page.waitForTimeout(90); }
    if (await shutter(page) !== 'idle') await tap(page, 'shutter'); await page.waitForTimeout(3600); g.eq([await shutter(page), (await day(page)).pending], ['idle', null], 'nothing starts later by itself'); await saveSettings(page, { countdownSec: 0 });
  });
  await g.step('back while recording, back in the preview', async () => {
    await tap(page, 'nav-days'); await seen(page, 'screen-days'); await tap(page, 'back'); await cameraLive(page);
    await tap(page, 'nav-settings'); await seen(page, 'screen-settings'); await page.evaluate(() => { location.hash = '#/'; }); await cameraLive(page);
    await tap(page, 'shutter'); await shutterIs(page, 'recording'); await page.waitForTimeout(1400); await page.goBack(); await seen(page, 'preview', 15_000);
    g.eq(await hash(page), '#/', 'the clip brings you back to it'); g.eq((await day(page)).pending.durationMs, 1000, 'whole seconds only');
    await page.goBack().catch(() => {}); await page.waitForTimeout(500); await seen(page, 'preview'); g.ok((await day(page)).pending, 'back does not throw it away');
    await page.keyboard.press('Escape'); await seen(page, 'discard-stay'); await tap(page, 'discard-stay'); await page.waitForTimeout(400); await keep(page); await sane('after back');
  });
  await g.step('escape twice while recording keeps the clip', async () => {
    await cameraLive(page); await tap(page, 'shutter'); await shutterIs(page, 'recording'); await page.waitForTimeout(1200);
    for (let i = 0; i < 3; i++) { await page.keyboard.press('Escape'); await page.waitForTimeout(120); }
    await seen(page, 'preview'); g.eq((await day(page)).pending.durationMs, 2000, 'two seconds'); await tap(page, 'retake'); await cameraLive(page);
  });
  await g.step('off to Swarm in the middle of recording', async () => {
    await tap(page, 'shutter'); await shutterIs(page, 'recording'); await page.waitForTimeout(1300); await page.evaluate(() => { location.hash = '#/swarm'; });
    await seen(page, 'preview', 15_000); g.eq(await hash(page), '#/', 'back at the camera with the clip'); await tap(page, 'retake'); await cameraLive(page);
    await tap(page, 'shutter'); await shutterIs(page, 'recording'); await page.waitForTimeout(150); await page.evaluate(() => { location.hash = '#/swarm'; }); await seen(page, 'screen-swarm'); await page.waitForTimeout(900);
    g.eq([await hash(page), (await day(page)).pending, (await day(page)).capturing], ['#/swarm', null, false], 'too short: simply gone');
    await tap(page, 'back'); await cameraLive(page);
  });
  await g.step('two tabs, one second left', async () => {
    const key = (await day(page)).key, morning = new Date(`${key}T09:00`).getTime();
    await seed(page, [{ key, clips: [0, 1, 2, 3, 4, 5].map((i) => ({ sample: 'dog', at: morning + i * 60_000, ms: i ? 5000 : 4000 })) }]);
    const two = g.watch(await ctx.newPage(), 'tab two'); await two.goto(`${url}/?sim=1`); await ready(two); await page.reload(); await ready(page);
    for (const p of [page, two]) { await p.bringToFront(); await film(p); g.eq((await day(p)).pending.durationMs, 1000, 'one second is the most'); }
    await Promise.all([page, two].map((p) => p.evaluate(() => document.querySelector('[data-testid=keep]').click()))); await page.waitForTimeout(1500);
    const d = await day(page); g.eq([d.usedMs, d.clips.filter((c) => c.durationMs === 1000).length], [30000, 1], 'only one of them fits');
    const loser = (await id(page, 'rescue-save').count()) ? page : two; await seen(loser, 'rescue-save'); await loser.bringToFront(); await g.shot(loser, 'no-room'); await tap(loser, 'rescue-discard'); for (const [n, p] of [['tab one', page], ['tab two', two]]) { await p.bringToFront(); await p.waitForTimeout(1200); await sane(n, p); }
    await two.bringToFront(); await two.evaluate(() => { location.hash = '#/settings'; }); await tap(two, 'set-seal-0'); await page.bringToFront(); await page.waitForTimeout(300); await saveSettings(page, { name: 'Robin' });
    await two.bringToFront(); await two.reload(); await ready(two); g.eq(await two.evaluate(() => { const s = window.__dayfly.store.get().settings; return [s.name, s.sealHour]; }), ['Robin', 18], 'settings of both tabs survive');
    await two.evaluate((k) => { location.hash = `#/review/${k}`; }, key); await seen(two, 'make-film'); await tap(two, 'make-film'); await two.locator('[data-testid=confirm-make]').dblclick();
    await page.evaluate(() => { location.hash = '#/'; }); await page.waitForTimeout(500); g.ok(!(await page.locator('[data-testid=viewfinder]').count()), 'the other tab stops filming too', await hash(page));
    await two.waitForTimeout(500); await two.close();
  });
  await g.step('nonsense addresses', async () => {
    for (const h of ['#/film/1999-01-01', '#/review/2026-13-45', '#/hangout/%E0%A4%A', '#/swarmcam/NOPE1', '#/swarmfilm/NOPE1', '#/s/', '#/what']) {
      await page.evaluate((x) => { location.hash = x; }, h); await page.waitForTimeout(350); const text = await page.locator('.view').innerText(); g.ok(text.trim().length > 3, `${h} shows something`, await hash(page));
    }
  });
  await g.step('a waiting swarm clip whose swarm is gone from this device', async () => {
    await page.evaluate(async () => { const { store } = window.__dayfly; const blob = await (await fetch('samples/dog.mp4')).blob(); await store.db.put('kv', { id: 'x', takenAt: Date.now(), facing: 'user', swarmCode: 'GONE1', rec: { blob, mime: 'video/mp4', durationMs: 2000, width: 720, height: 1280, poster: '' } }, 'pending'); });
    await page.reload(); await ready(page); await page.waitForTimeout(1200); await page.evaluate(() => { window.hops = 0; for (const f of ['pushState', 'replaceState']) { const r = history[f]; history[f] = function (...a) { window.hops++; return r.apply(this, a); }; } }); await page.waitForTimeout(1000); const hops = await page.evaluate(() => window.hops);
    g.ok(hops < 5, 'does not jump back and forth', `${hops} jumps, ${await hash(page)}`); await g.shot(page, 'lost-swarm'); g.ok(await page.locator('[data-testid=preview]').count(), 'the clip can still be reached');
    await tap(page, 'keep'); await seen(page, 'rescue-save'); await tap(page, 'rescue-discard'); await seen(page, 'screen-swarm'); g.eq((await day(page)).pending, null, 'and let go');
  });
  await ctx.close();
}
