// The live camera path, with Chrome's fake device, and the settings that change behaviour.
import path from 'node:path';
import { PHONE, at, cameraLive, checkFilm, day, download, film, id, keep, pixels, ready, saveSettings, seen, setClock, shutter, shutterIs, still, tap } from '../lib.mjs';

export default async function ({ g, browser, url }) {
  const onboarded = async (page) => { await page.goto(`${url}/?test=1`); await ready(page); await setClock(page, at(10)); await saveSettings(page, { onboarded: true, name: 'Robin', countdownSec: 0 }); };
  const ctx = await browser.newContext({ ...PHONE, permissions: ['camera', 'microphone'] });
  const page = g.watch(await ctx.newPage());
  // Records which way round the camera was asked for; the fake device has no front or back of its own.
  await page.addInitScript(() => {
    const real = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    window.asked = [];
    navigator.mediaDevices.getUserMedia = async (c) => {
      const s = await real(c); const side = c.video.facingMode?.ideal; window.asked.push(side);
      const t = s.getVideoTracks()[0], get = t.getSettings.bind(t); t.getSettings = () => ({ ...get(), facingMode: side });
      window.lastStream = s; return s;
    };
  });
  await g.step('fake camera, keep a clip with sound', async () => {
    await onboarded(page); await film(page, 1500);
    const d = await day(page); g.eq(d.pending.durationMs, 2000, 'length'); await keep(page);
    const n = await day(page); g.eq(n.clips[0].facing, 'environment', 'back camera first'); await g.shot(page, 'live');
    return `${n.clips[0].width}x${n.clips[0].height}`;
  });
  await g.step('flip to the front and back', async () => {
    await tap(page, 'flip'); await page.waitForFunction(() => window.asked.at(-1) === 'user'); await cameraLive(page);
    g.eq(await id(page, 'viewfinder').evaluate((v) => v.style.transform), 'scaleX(-1)', 'front picture is mirrored');
    await film(page, 1200); g.ok((await day(page)).pending, 'records after a flip'); await keep(page);
    g.eq((await day(page)).clips.at(-1).facing, 'user', 'remembers the side');
    await tap(page, 'flip'); await page.waitForFunction(() => window.asked.at(-1) === 'environment'); await cameraLive(page);
    g.eq(await id(page, 'viewfinder').evaluate((v) => v.style.transform), '', 'back picture is not mirrored');
  });
  await g.step('camera off while on another screen', async () => {
    await tap(page, 'nav-settings'); await seen(page, 'screen-settings'); await page.waitForTimeout(500);
    g.ok(await page.evaluate(() => window.lastStream.getTracks().every((t) => t.readyState === 'ended')), 'camera and microphone released');
  });
  await g.step('budget of 15 and 60 seconds starts the next day', async () => {
    await tap(page, 'set-budget-0'); await tap(page, 'set-countdown-1');
    g.eq((await day(page)).budgetMs, 30000, 'today keeps its thirty');
    await setClock(page, at(10, 0, 16)); await page.waitForTimeout(500);
    g.eq((await day(page)).budgetMs, 15000, 'tomorrow has fifteen');
    await tap(page, 'set-budget-3'); await setClock(page, at(10, 0, 17)); await page.waitForTimeout(500);
    g.eq((await day(page)).budgetMs, 60000, 'the day after has sixty');
    await tap(page, 'back'); await cameraLive(page);
    g.eq(await id(page, 'shutter').innerText(), '60', 'shutter says 60');
    await g.shot(page, 'sixty');
    await tap(page, 'shutter'); await page.waitForTimeout(300); g.eq(await shutter(page), 'countdown', 'countdown back on'); await tap(page, 'shutter'); await shutterIs(page, 'idle');
  });
  await g.step('timestamps off, title still there', async () => {
    await saveSettings(page, { countdownSec: 0, timestamps: false });
    await film(page, 2400); await keep(page);
    await page.evaluate(() => { const { store } = window.__dayfly; const k = store.get().today; void store.seal(k); location.hash = `#/film/${k}`; });
    await seen(page, 'screen-film', 60_000);
    const { file } = await download(page, g.dir, 'plain.mp4', () => tap(page, 'film-save'));
    const d = await day(page, '2026-06-17'); await checkFilm(g, file, 1080, 1920, d.clips.map((c) => c.durationMs));
    const white = async (s) => (await pixels(file, s, { crop: 'crop=260:70:60:1465', w: 260, h: 70 })).filter((v) => v > 235).length;
    await still(file, 0.5, path.join(g.dir, 'title.png')); await still(file, 2.1, path.join(g.dir, 'no-time.png'));
    g.ok(await white(2.1) < 40, 'no time in the picture', await white(2.1));
  });
  await ctx.close();

  for (const [name, code, words] of [['NotAllowedError', 'denied', /switched off/], ['NotFoundError', 'missing', /No camera/], ['NotReadableError', 'busy', /else has the camera/]]) {
    await g.step(`camera ${code}`, async () => {
      const c = await browser.newContext({ ...PHONE, permissions: ['camera', 'microphone'] }); const p = g.watch(await c.newPage());
      await p.addInitScript((n) => {
        const real = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices); window.broken = true;
        navigator.mediaDevices.getUserMedia = (o) => (window.broken ? Promise.reject(new DOMException('x', n)) : real(o));
      }, name);
      await onboarded(p); await seen(p, 'camera-retry');
      g.ok(words.test(await p.locator('.finder').innerText()), 'says why');
      g.ok(!(await id(p, 'shutter').isEnabled()), 'shutter is off'); g.ok(await id(p, 'camera-simulate').isVisible(), 'offers a simulated day');
      await g.shot(p, code);
      await p.evaluate(() => { window.broken = false; }); await tap(p, 'camera-retry'); await cameraLive(p);
      await c.close();
    });
  }
}
