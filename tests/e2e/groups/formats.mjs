// Square and wide versions, made from the clips and not from the tall film. Upright, sideways and mixed.
import path from 'node:path';
import { PHONE, at, checkFilm, distance, download, id, pixels, ready, seed, seen, setClock, still, tap } from '../lib.mjs';

export default async function ({ g, browser, url }) {
  const ctx = await browser.newContext(PHONE);
  const page = g.watch(await ctx.newPage());
  const ms = [2000, 2500, 1500];
  await g.step('a day with upright and sideways clips becomes a tall film', async () => {
    await page.goto(`${url}/?sim=1`); await ready(page); await setClock(page, at(21, 30));
    await seed(page, [{ key: '2026-06-15', status: 'reviewing', clips: [
      { sample: 'coffee', at: at(7, 40), ms: ms[0] }, { sample: 'pool', at: at(15, 50), ms: ms[1] }, { sample: 'party', at: at(21, 10), ms: ms[2] }] }]);
    await page.reload(); await ready(page);
    await page.evaluate(() => { void window.__dayfly.store.seal('2026-06-15'); location.hash = '#/film/2026-06-15'; });
    await seen(page, 'screen-film', 60_000);
  });
  for (const [n, name, w, h] of [[1, '1x1', 1080, 1080], [2, '16x9', 1920, 1080]]) await g.step(name, async () => {
    await tap(page, `format-${n}`);
    g.ok(!(await id(page, 'film-save').isEnabled()), 'cannot save the old shape while the new one is being made');
    await page.waitForFunction(() => !document.querySelector('[data-testid=convert-progress]') && !document.querySelector('[data-testid=film-save]').disabled, null, { timeout: 60_000 });
    const { file, suggested } = await download(page, g.dir, `${name}.mp4`, () => tap(page, 'film-save'));
    g.eq(suggested, `dayfly-2026-06-15-${name}.mp4`, 'file name');
    const p = await checkFilm(g, file, w, h, ms, name);
    for (const [i, s] of [1, 3, 5.4].entries()) {
      await still(file, s, path.join(g.dir, `${name}-${i}.png`), 480);
      // Nothing may be cropped to black: edges are picture or its blurred copy.
      const edge = await pixels(file, s, { crop: 'crop=iw:ih*0.6:0:ih*0.2', w: 8, h: 4 });
      g.ok(edge.some((v) => v > 24), `${name}: picture at ${s} s`);
    }
    g.ok(distance(await pixels(file, 1, { w: 4, h: 4 }), await pixels(file, 3, { w: 4, h: 4 })) > 12, `${name}: clips differ`);
    await g.shot(page, name);
    return `${p.v.width}x${p.v.height} ${p.v.duration}s`;
  });
  await g.step('changing your mind while reshaping', async () => {
    await page.reload(); await ready(page); await seen(page, 'screen-film');
    await tap(page, 'format-1'); await page.waitForTimeout(150); await tap(page, 'format-2'); await page.waitForTimeout(150); await tap(page, 'format-0');
    await page.waitForTimeout(500);
    const { file } = await download(page, g.dir, 'back-to-tall.mp4', () => tap(page, 'film-save'));
    await checkFilm(g, file, 1080, 1920, ms, 'tall again');
  });
  await ctx.close();
}
