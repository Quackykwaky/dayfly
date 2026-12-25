// Interruptions while filming, a full disk, and the archive.
import { stat } from 'node:fs/promises';
import { PHONE, at, cameraLive, day, download, film, hash, id, keep, ready, saveSettings, seed, seen, setClock, shutterIs, tap } from '../lib.mjs';

export default async function ({ g, browser, url }) {
  const ctx = await browser.newContext(PHONE);
  const page = g.watch(await ctx.newPage());
  await page.addInitScript(() => {
    let hidden = false;
    Object.defineProperty(document, 'hidden', { get: () => hidden });
    Object.defineProperty(document, 'visibilityState', { get: () => (hidden ? 'hidden' : 'visible') });
    window.setHidden = (v) => { hidden = v; document.dispatchEvent(new Event('visibilitychange')); };
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...a) { if (window.diskFull && this.name === 'clips') throw new DOMException('full', 'QuotaExceededError'); return put.apply(this, a); };
  });
  await page.goto(`${url}/?sim=1`); await ready(page); await saveSettings(page, { countdownSec: 0 });

  await g.step('reload with a clip waiting: it is still there, and charged once', async () => {
    await film(page, 1300); await page.waitForTimeout(300);
    const before = (await day(page)).pending;
    await page.reload(); await ready(page); await seen(page, 'preview');
    g.eq((await day(page)).pending?.id, before.id, 'same clip');
    await keep(page); await page.reload(); await ready(page); await cameraLive(page);
    const d = await day(page); g.eq([d.clips.length, d.pending], [1, null], 'kept once, survives a reload');
  });
  await g.step('reload in the middle of recording: nothing charged, camera ready', async () => {
    await tap(page, 'shutter'); await shutterIs(page, 'recording'); await page.waitForTimeout(500);
    await page.reload(); await ready(page); await cameraLive(page);
    const d = await day(page); g.eq([d.clips.length, d.capturing, d.pending], [1, false, null], 'back to normal');
  });
  await g.step('going to the background', async () => {
    await tap(page, 'shutter'); await shutterIs(page, 'recording'); await page.waitForTimeout(1750);
    await page.evaluate(() => window.setHidden(true)); await page.waitForFunction(() => window.__dayfly.store.get().pending);
    await page.evaluate(() => window.setHidden(false)); await seen(page, 'preview');
    g.eq((await day(page)).pending.durationMs, 2000, 'what was filmed is offered, to the nearest second');
    await tap(page, 'retake'); await cameraLive(page);
    await tap(page, 'shutter'); await shutterIs(page, 'recording'); await page.waitForTimeout(200);
    await page.evaluate(() => window.setHidden(true)); await page.waitForTimeout(600); await page.evaluate(() => window.setHidden(false));
    await cameraLive(page); await shutterIs(page, 'idle'); g.eq((await day(page)).pending, null, 'under a second is dropped');
  });
  await g.step('storage full while keeping', async () => {
    await film(page, 1200); await page.evaluate(() => { window.diskFull = true; });
    await tap(page, 'keep'); await seen(page, 'keep-again'); await g.shot(page, 'full-disk');
    g.eq((await day(page)).clips.length, 1, 'nothing charged');
    const { file } = await download(page, g.dir, 'rescued.mp4', () => tap(page, 'rescue-save'));
    g.ok((await stat(file)).size > 10_000, 'the clip can be saved elsewhere');
    await page.evaluate(() => { window.diskFull = false; }); await tap(page, 'keep-again');
    await id(page, 'preview').waitFor({ state: 'detached' }); g.eq((await day(page)).clips.length, 2, 'second try works');
  });
  await g.step('several days: archive, open, delete one', async () => {
    await setClock(page, at(9, 0, 18));
    await seed(page, [15, 16, 17].map((n, i) => ({ key: `2026-06-${n}`, status: 'open', clips: [{ sample: ['dog', 'bus', 'hug'][i], at: at(12, 0, n), ms: 1000 }, { sample: 'cafe', at: at(18, 0, n), ms: 1100 }] })));
    await page.reload(); await ready(page);
    await page.waitForFunction(() => { const d = window.__dayfly.store.get().days; return [15, 16, 17].every((n) => d[`2026-06-${n}`]?.film); }, null, { timeout: 60_000 });
    await tap(page, 'nav-days'); await seen(page, 'day-2026-06-17'); await page.waitForTimeout(500); await g.shot(page, 'days');
    const order = (await page.locator('[data-testid^="day-"]').evaluateAll((l) => l.map((x) => x.dataset.testid))).filter((k) => k.includes('2026-06'));
    g.eq(order, ['day-2026-06-17', 'day-2026-06-16', 'day-2026-06-15'], 'newest first');
    await tap(page, 'day-2026-06-16'); await seen(page, 'film-video'); await tap(page, 'film-delete'); await tap(page, 'delete-cancel'); await page.waitForTimeout(400);
    g.ok((await day(page, '2026-06-16')).film, 'cancel keeps it');
    await tap(page, 'film-delete'); await tap(page, 'delete-confirm'); await page.waitForTimeout(700);
    await page.reload(); await ready(page);
    g.eq([(await day(page, '2026-06-16')).status, (await day(page, '2026-06-16')).clips.length, (await day(page, '2026-06-15')).clips.length], [undefined, 0, 2], 'gone for good, the others untouched');
    return hash(page);
  });
  await ctx.close();
}
