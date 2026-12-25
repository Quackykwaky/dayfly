// One whole simulated day, from the first screen to the saved film.
import path from 'node:path';
import { writeFileSync } from 'node:fs';
import { PHONE, cameraLive, checkFilm, day, distance, download, film, hash, id, keep, pixels, ready, saveSettings, seen, shutter, shutterIs, still, tap } from '../lib.mjs';

export default async function ({ g, browser, url }) {
  const ctx = await browser.newContext(PHONE);
  const page = g.watch(await ctx.newPage());
  const left = async () => Number(await id(page, 'shutter').innerText());
  const painted = () => page.evaluate(() => {
    const ticks = [...document.querySelectorAll('.df-shutter .df-ring g')];
    return { total: ticks.length, on: ticks.filter((l) => +getComputedStyle(l.lastElementChild).opacity > 0.9).length };
  });

  await g.step('onboarding, then a simulated day', async () => {
    await page.goto(`${url}/`);
    for (let i = 0; i < 3; i++) { await seen(page, 'onboard-next'); await page.waitForTimeout(250); await tap(page, 'onboard-next'); }
    await id(page, 'onboard-name').fill('Robin');
    await tap(page, 'onboard-next');
    await seen(page, 'screen-camera');
    const text = await page.locator('.finder').innerText();
    await tap(page, (await id(page, 'camera-simulate').count()) ? 'camera-simulate' : 'nav-settings');
    if (!page.url().includes('sim=1')) { await seen(page, 'set-sim'); await tap(page, 'set-sim'); }
    await page.waitForURL(/sim=1/);
    await ready(page); await seen(page, 'sim-bar'); await cameraLive(page);
    g.eq(await left(), 30, 'thirty seconds to start');
    return text.slice(0, 40).replace(/\n/g, ' ');
  });

  await g.step('countdown 3, 2, 1 and cancel', async () => {
    await tap(page, 'shutter');
    const got = new Set();
    for (let i = 0; i < 12 && got.size < 3; i++) { for (const t of await page.locator('.df-countdown span').allInnerTexts()) got.add(t); await page.waitForTimeout(220); }
    g.eq([...got], ['3', '2', '1'], 'numbers seen in order');
    await tap(page, 'shutter');
    await shutterIs(page, 'idle', 2000);
    await page.waitForTimeout(1200);
    g.eq([await shutter(page), (await day(page)).pending], ['idle', null], 'cancelled countdown records nothing');
  });

  await g.step('records to the five second stop, keep under a double click', async () => {
    await tap(page, 'shutter');
    await shutterIs(page, 'recording');
    const t = Date.now();
    await seen(page, 'preview', 20_000);
    g.ok(Date.now() - t < 9000, 'stops by itself', `${Date.now() - t} ms`);
    g.near((await day(page)).pending.durationMs, 5000, 0, 'five seconds');
    await g.shot(page, 'preview');
    await id(page, 'keep').dblclick();
    await id(page, 'preview').waitFor({ state: 'detached' });
    const d = await day(page);
    g.eq([d.clips.length, d.usedMs], [1, 5000], 'charged once');
    g.eq(await left(), 25, 'number says 25');
    await page.waitForTimeout(900);
    const p = await painted();
    g.eq([p.total, p.on], [30, 5], 'five of thirty ticks painted');
  });
  await saveSettings(page, { countdownSec: 0 });

  await g.step('early stop, and a tap before one second', async () => {
    await tap(page, 'sim-next'); await cameraLive(page); await tap(page, 'shutter'); await shutterIs(page, 'recording'); await page.waitForTimeout(1300);
    await tap(page, 'shutter'); await page.waitForTimeout(60);
    g.eq(await id(page, 'shutter').getAttribute('aria-label'), 'Finishing the clip', 'answers the tap at once');
    await id(page, 'shutter').click({ timeout: 800 }).catch(() => {}); // an impatient second tap changes nothing
    await seen(page, 'preview');
    g.eq((await day(page)).pending.durationMs, 2000, 'a tap after 1.3 s lets the second run out');
    await tap(page, 'retake'); await id(page, 'preview').waitFor({ state: 'detached' });
    g.eq([(await day(page)).usedMs, await left()], [5000, 25], 'retake is free');
    await film(page, 250);
    const d = (await day(page)).pending.durationMs;
    g.eq(d, 1000, 'a tap in the first second gives one whole second');
    await keep(page);
    return `${d} ms`;
  });

  await g.step('fill the day: never above thirty, short last clip', async () => {
    for (let i = 0; i < 8; i++) {
      const d = await day(page);
      if (d.budgetMs - d.usedMs < 1000) break;
      const remaining = d.budgetMs - d.usedMs;
      if (await id(page, 'sim-next').isEnabled()) await tap(page, 'sim-next');
      await film(page, remaining > 5000 && remaining < 7000 ? 1200 : 0);
      await keep(page);
      const n = await day(page);
      g.ok(n.usedMs <= 30000, 'never above the budget', n.usedMs);
      if (remaining < 5000) g.eq(n.clips.at(-1).durationMs, remaining, 'last clip fits what was left');
    }
    const d = await day(page);
    g.eq(d.usedMs, 30000, 'day is full'); g.ok(d.clips.every((c) => c.durationMs % 1000 === 0), 'whole seconds only');
    g.eq(await shutter(page), 'full', 'shutter says full');
    await page.waitForTimeout(1500);
    const p = await painted(); g.eq(p.on, 30, 'whole ring painted');
    await g.shot(page, 'full');
    return d.clips.map((c) => c.durationMs).join(' + ');
  });

  await g.step('a kept clip cannot be deleted during the day', async () => {
    await tap(page, 'shutter'); await seen(page, 'screen-today');
    g.eq(await id(page, 'remaining').innerText(), '0', 'none left');
    g.ok(await page.locator('[data-testid=timeline-gap]').count() > 0, 'gaps are shown');
    await g.shot(page, 'today');
    await tap(page, 'clip-0'); await seen(page, 'clip-viewer');
    const names = await page.locator('button').evaluateAll((b) => b.map((x) => `${x.ariaLabel ?? ''} ${x.innerText}`));
    g.ok(!names.some((n) => /delete|remove|leave out|trash/i.test(n)), 'no delete anywhere', names);
    await tap(page, 'viewer-close');
  });

  let kept;
  await g.step('review: leave out, put back, close the day', async () => {
    if (await id(page, 'sim-evening').isEnabled()) await tap(page, 'sim-evening');
    await tap(page, 'finish-day'); await seen(page, 'screen-review');
    await tap(page, 'review-clip-1'); await tap(page, 'leave-out');
    await page.waitForFunction(() => /Put back/.test(document.querySelector('[data-testid=leave-out]').innerText));
    let d = await day(page); g.eq(d.clips.map((c) => c.removed).indexOf(true), 1, 'left out');
    g.ok(d.usedMs > 29000, 'its seconds do not come back');
    await tap(page, 'leave-out'); await page.waitForTimeout(200);
    d = await day(page); g.ok(d.clips.every((c) => !c.removed), 'put back');
    await tap(page, 'review-clip-2'); await tap(page, 'leave-out'); await page.waitForTimeout(200);
    await g.shot(page, 'review');
    kept = (await day(page)).clips.filter((c) => !c.removed);
    await tap(page, 'make-film'); await tap(page, 'confirm-make');
    await seen(page, 'making'); await g.shot(page, 'making');
    const t = Date.now();
    await seen(page, 'screen-film', 150_000);
    return `film made in ${((Date.now() - t) / 1000).toFixed(0)} s`;
  });

  await g.step('the saved file', async () => {
    const { file, suggested } = await download(page, g.dir, 'film.mp4', () => tap(page, 'film-save'));
    g.ok(/^dayfly-\d{4}-\d\d-\d\d\.mp4$/.test(suggested), 'file name', suggested);
    const p = await checkFilm(g, file, 1080, 1920, kept.map((c) => c.durationMs));
    // Each part of the film has to look most like the clip that belongs there.
    const posters = await page.evaluate(() => { const s = window.__dayfly.store.get(); return s.clips[s.today].filter((c) => !c.removed).map((c) => c.poster); });
    const looks = [];
    for (const [i, u] of posters.entries()) { const f = path.join(g.dir, `poster-${i}.jpg`); writeFileSync(f, Buffer.from(u.split(',')[1], 'base64')); looks.push(await pixels(f, 0, { crop: 'crop=iw*0.8:ih*0.5:iw*0.1:ih*0.2', w: 6, h: 6 })); }
    let from = 0; const order = [];
    for (const c of kept) {
      // A landscape clip sits whole in the middle of the tall frame, so look only there.
      const crop = c.width > c.height ? 'crop=iw*0.8:iw*0.28125:iw*0.1:(ih-iw*0.5625)/2+iw*0.1125' : 'crop=iw*0.8:ih*0.5:iw*0.1:ih*0.2';
      const shot = await pixels(file, (from + c.durationMs * 0.35) / 1000, { crop, w: 6, h: 6 });
      const d = looks.map((l) => distance(l, shot)); order.push(d.indexOf(Math.min(...d)));
      from += c.durationMs;
    }
    g.eq(order, kept.map((_, i) => i), 'clips in chronological order, the left out one missing');
    await still(file, 0.7, path.join(g.dir, 'film-start.png')); await still(file, p.total - 1, path.join(g.dir, 'film-end.png'));
    await g.shot(page, 'film');
    return `${p.v.duration}s ${(p.format.size / 1e6).toFixed(1)} MB`;
  });

  await g.step('the day stays closed', async () => {
    await tap(page, 'back'); await page.evaluate(() => { location.hash = '#/'; }); await seen(page, 'open-film');
    const d = await day(page); g.eq(d.status, 'sealed', 'sealed');
    await page.goto(`${page.url().split('#')[0]}#/review/${d.key}`); await page.waitForTimeout(600);
    g.ok((await hash(page)).startsWith('#/film/'), 'review of a closed day leads to its film', await hash(page));
  });
  await ctx.close();
}
