// Keyboard only, visible focus, reduced motion, and names for screen readers.
import { PHONE, at, cameraLive, day, dial, hash, id, ready, saveSettings, seed, seen, setClock, shutterIs } from '../lib.mjs';

export default async function ({ g, browser, url }) {
  const ctx = await browser.newContext({ ...PHONE, hasTouch: false, permissions: ['camera', 'microphone'] }), page = g.watch(await ctx.newPage());
  const now = () => page.evaluate(() => { const e = document.activeElement, s = getComputedStyle(e); return { id: e.dataset.testid ?? e.tagName, ring: s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) >= 2 || (e.tagName === 'INPUT' && s.borderTopColor === 'rgb(16, 21, 20)'), name: e.ariaLabel || e.innerText || e.labels?.[0]?.innerText || '' }; });
  /** Tabs until the control is reached, checking on the way that every stop can be seen. */
  const reach = async (testid, key = 'Tab') => { for (let i = 0; i < 30; i++) { const n = await now(); if (n.id === testid) return true; await page.keyboard.press(key); if ((await now()).id.startsWith('set-')) await page.waitForTimeout(160); const m = await now(); if (m.id !== 'BODY') { g.ok(m.ring, `focus can be seen on ${m.id}`); g.ok(m.name.trim(), `${m.id} has a name`); } } throw new Error(`Tab never reaches ${testid}`); };
  const press = async (testid, key = 'Enter') => { await reach(testid); await page.keyboard.press(key); };

  await g.step('onboarding and a first clip without a mouse', async () => {
    await page.goto(`${url}/?test=1`); await ready(page);
    for (let i = 0; i < 3; i++) { await press('onboard-next'); await page.waitForTimeout(350); }
    await page.keyboard.type('Robin'); await page.keyboard.press('Enter'); await seen(page, 'screen-camera');
    if (await id(page, 'camera-allow').count()) await press('camera-allow');
    await cameraLive(page); await press('shutter', 'Space'); await shutterIs(page, 'recording'); await page.waitForTimeout(1200); await page.keyboard.press('Space');
    await seen(page, 'preview'); await press('keep'); await id(page, 'preview').waitFor({ state: 'detached' }); await page.waitForTimeout(900); g.eq((await dial(page)).left, 28, 'two seconds spent');
  });
  await g.step('settings by keyboard: arrows, space, escape', async () => {
    await press('nav-settings'); await seen(page, 'screen-settings'); await page.waitForTimeout(300); await reach('set-budget-1'); await page.keyboard.press('ArrowRight');
    g.eq(await page.evaluate(() => window.__dayfly.store.get().settings.budgetSec), 45, 'arrow changes the budget'); await press('set-timestamps', 'Space'); g.eq(await page.evaluate(() => window.__dayfly.store.get().settings.timestamps), false, 'space flips a switch');
    await page.evaluate(() => { location.hash = '#/swarm'; }); await page.waitForTimeout(400); await press('swarm-create'); await page.waitForTimeout(500);
    for (let i = 0; i < 9; i++) { await page.keyboard.press('Tab'); g.ok(await page.evaluate(() => !!document.activeElement.closest('[role=dialog]')), 'focus stays in the sheet'); }
    await page.keyboard.press('Escape'); await page.waitForTimeout(500); g.eq((await now()).id, 'swarm-create', 'focus returns to where it was');
  });
  await g.step('review and film by keyboard', async () => {
    const key = (await day(page)).key; await seed(page, [{ key, clips: ['dog', 'cafe'].map((sample, i) => ({ sample, at: Date.now() - (3 - i) * 60_000, ms: 1000 })) }]); await page.reload(); await ready(page);
    await page.evaluate((k) => { location.hash = `#/review/${k}`; }, key); await seen(page, 'screen-review'); await page.waitForTimeout(400); await press('leave-out', 'Space'); await page.waitForTimeout(300); g.ok((await day(page)).clips.some((c) => c.removed), 'left out'); await press('leave-out', 'Space');
    await press('make-film'); await page.waitForTimeout(500); await press('confirm-make'); await seen(page, 'screen-film', 60_000); await reach('film-save'); await g.shot(page, 'focus'); g.ok((await hash(page)).startsWith('#/film/'), 'film reached');
  });
  await ctx.close();

  await g.step('reduced motion', async () => {
    const c = await browser.newContext({ ...PHONE, reducedMotion: 'reduce' }), p = g.watch(await c.newPage()); await p.goto(`${url}/?test=1`); await ready(p); await p.waitForTimeout(150);
    g.eq(await p.locator('.onb-num').innerText(), '30', 'the number does not race'); await p.goto(`${url}/?sim=1`); await ready(p); await setClock(p, at(10)); await cameraLive(p);
    await p.waitForTimeout(500); await id(p, 'nav-settings').click(); await p.waitForTimeout(60);
    const moving = await p.evaluate(() => [...document.querySelectorAll('.page')].filter((e) => { const m = new DOMMatrix(getComputedStyle(e).transform); return Math.abs(m.m42) > 0.5; }).length); g.eq(moving, 0, 'screens do not slide');
    await p.evaluate(() => { location.hash = '#/'; }); await cameraLive(p); await saveSettings(p, { countdownSec: 3 }); await id(p, 'shutter').click(); await p.waitForTimeout(400);
    g.ok(!/blur\((?!0)/.test(await p.locator('.df-countdown span').first().evaluate((e) => getComputedStyle(e).filter)), 'countdown without zoom and blur'); await c.close();
  });
}
