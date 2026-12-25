// The night: 04:00, films that fail, clips that cannot be read, reloads while a film is being made.
import { PHONE, at, cameraLive, checkFilm, day, download, film, id, keep, ready, saveSettings, seed, seen, setClock, tap } from '../lib.mjs';

const KEY = '2026-06-15';
export default async function ({ g, browser, url }) {
  const ctx = await browser.newContext(PHONE);
  const page = g.watch(await ctx.newPage());
  await page.addInitScript(() => {
    for (const [cls, fn] of [[VideoEncoder, 'encode'], [MediaRecorder, 'start']]) {
      const real = cls.prototype[fn]; cls.prototype[fn] = function (...a) { if (window.noFilm) throw new DOMException('Injected failure', 'EncodingError'); return real.apply(this, a); };
    }
  });
  await page.goto(`${url}/?sim=1`); await ready(page); await saveSettings(page, { countdownSec: 0 });
  const two = (n, extra = {}) => [{ sample: 'dog', at: at(12, 0, n), ms: 1200, ...extra }, { sample: 'cafe', at: at(18, 0, n), ms: 1000, ...extra }];
  const open = async (n, clips, hour = 22) => { await setClock(page, at(hour, 0, n)); await seed(page, [{ key: `2026-06-${n}`, clips }]); await page.reload(); await ready(page); };
  const reviewAndMake = async () => { await page.evaluate(() => { location.hash = '#/today'; }); await tap(page, 'finish-day'); await tap(page, 'make-film'); await tap(page, 'confirm-make'); };

  await g.step('the film fails: clips untouched, can be saved, trying again works', async () => {
    await open(15, two(15)); await page.evaluate(() => { window.noFilm = true; });
    await reviewAndMake(); await seen(page, 'film-retry', 30_000); await g.shot(page, 'failed');
    let d = await day(page, KEY); g.eq([d.status, d.clips.length, !!d.film], ['reviewing', 2, false], 'day not closed, clips there');
    const got = []; page.on('download', (x) => got.push(x.suggestedFilename()));
    await tap(page, 'save-clips'); await page.waitForTimeout(1800);
    g.eq([got.length, new Set(got).size], [2, 2], 'both clips saved');
    await tap(page, 'film-retry'); await page.waitForTimeout(300); await seen(page, 'film-retry', 30_000);
    g.eq((await day(page, KEY)).clips.length, 2, 'a second failure loses nothing either');
    await page.evaluate(() => { window.noFilm = false; }); await tap(page, 'film-retry'); await seen(page, 'screen-film', 60_000);
    d = await day(page, KEY); g.eq(d.status, 'sealed', 'closed after the retry');
    const { file } = await download(page, g.dir, 'retried.mp4', () => tap(page, 'film-save')); await checkFilm(g, file, 1080, 1920, [1200, 1000]);
  });
  await g.step('after a failure, back to the camera and on with the day', async () => {
    await open(16, two(16)); await page.evaluate(() => { window.noFilm = true; }); await reviewAndMake(); await seen(page, 'film-retry', 30_000);
    await page.evaluate(() => { window.noFilm = false; location.hash = '#/'; }); await seen(page, 'reopen-day'); await tap(page, 'reopen-day'); await cameraLive(page);
    await film(page, 1100); await keep(page); g.eq((await day(page)).clips.length, 3, 'filming goes on');
  });
  await g.step('one unreadable clip is left out and said so; none readable is explained', async () => {
    await open(17, [...two(17), { sample: 'bus', at: at(19, 0, 17), ms: 1000, broken: true }]); await reviewAndMake(); await seen(page, 'screen-film', 60_000);
    const words = await page.locator('.film-foot > p').innerText(); g.ok(/clip/i.test(words) && !/left \d+/.test(words), 'mentions the clip', words);
    await open(18, two(18, { broken: true })); await reviewAndMake(); await seen(page, 'film-retry', 40_000);
    g.ok(/could be read/.test(await page.locator('[role=alert]').innerText()), 'explains'); await g.shot(page, 'unreadable');
    return words;
  });
  await g.step('reload while the film is being made', async () => {
    await open(19, [{ sample: 'dog', at: at(12, 0, 19), ms: 5000 }, { sample: 'hug', at: at(13, 0, 19), ms: 5000 }]); await reviewAndMake(); await seen(page, 'making'); await page.waitForTimeout(500);
    await page.reload(); await ready(page); await page.waitForTimeout(800);
    const d = await day(page); g.eq(d.clips.length, 2, 'clips there'); g.ok(!d.film, 'no half film');
    await g.shot(page, 'after-reload');
    await seen(page, 'screen-review'); await tap(page, 'make-film'); await tap(page, 'confirm-make'); await seen(page, 'screen-film', 60_000);
  });
  await g.step('04:00 passes: the day makes its own film, a clip from 03:59 still belongs to it', async () => {
    await setClock(page, at(3, 59, 21)); await page.evaluate(() => { location.hash = '#/'; }); await cameraLive(page);
    g.eq((await day(page)).key, '2026-06-20', 'after midnight is still yesterday');
    await film(page, 1100); await setClock(page, at(4, 5, 21));
    await tap(page, 'keep'); await id(page, 'preview').waitFor({ state: 'detached' }); // not keep(): the dial already shows the new day, which this must not touch
    g.eq((await day(page, '2026-06-20')).clips.length, 1, 'kept in the day it was filmed');
    await seen(page, 'autosealed-open', 60_000); await g.shot(page, 'auto');
    g.eq([(await day(page)).key, (await day(page)).clips.length, (await day(page, '2026-06-20')).status], ['2026-06-21', 0, 'sealed'], 'fresh day, old one closed');
    await tap(page, 'autosealed-open'); await seen(page, 'film-video');
  });
  await ctx.close();
}
