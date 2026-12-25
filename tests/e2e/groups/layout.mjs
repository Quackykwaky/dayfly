// Every main screen at seven sizes: nothing sideways, nothing on top of anything else, targets of 44 px. Screenshots for the eye.
import { PHONE, at, id, ready, saveSettings, seed, seen, setClock } from '../lib.mjs';

const PHONES = [[320, 568], [360, 740], [390, 844], [430, 932]];
const KEY = '2026-06-15';

/** Runs in the page. Looks only at what a finger could reach right now. */
const inspect = () => {
  const out = [], root = document.querySelector('.app');
  const dialog = [...document.querySelectorAll('[role=dialog], [data-testid=preview]')].at(-1);
  const scope = dialog ?? root, frame = document.body.getBoundingClientRect();
  if (document.body.scrollTop || document.documentElement.scrollTop) out.push('the page itself has scrolled');
  if (document.documentElement.scrollWidth > innerWidth + 1) out.push(`page wider than the window: ${document.documentElement.scrollWidth}`);
  for (const e of scope.querySelectorAll('.screen, .onb, .df-sheet-body, .page')) if (e.scrollWidth > e.clientWidth + 1) out.push(`${e.className} scrolls sideways: ${e.scrollWidth} in ${e.clientWidth}`);
  const items = [];
  for (const e of scope.querySelectorAll('button, input, a[href]')) {
    const s = getComputedStyle(e), r = e.getBoundingClientRect(); let hidden = s.visibility === 'hidden' || !r.width; let a = e;
    while (a && !hidden) { const c = getComputedStyle(a); hidden = +c.opacity < 0.05 || c.pointerEvents === 'none' && a !== e && s.pointerEvents === 'none'; a = a.parentElement; }
    if (hidden) continue;
    const name = e.dataset.testid ?? e.ariaLabel ?? e.innerText.slice(0, 20);
    const strip = e.closest('.sim-row, .strip, .people'); // these scroll sideways on purpose
    if (r.width < 43.5 || r.height < 43.5) out.push(`small target ${name}: ${r.width.toFixed(0)}x${r.height.toFixed(0)}`);
    if (!strip && (r.left < frame.left - 1 || r.right > frame.right + 1)) out.push(`outside the edge: ${name}`);
    if (e.scrollWidth > e.clientWidth + 2 && s.overflow !== 'visible' && e.tagName !== 'INPUT') out.push(`cut off: ${name}`);
    const x = r.left + r.width / 2, y = r.top + r.height / 2;
    if (y > 0 && y < innerHeight && x > 0 && x < innerWidth && !e.disabled) {
      const top = document.elementFromPoint(x, y); const sticky = top?.closest('.hd, .foot-sticky, .df-nudge');
      if (top && !e.contains(top) && !top.contains(e) && !sticky && !strip) out.push(`${name} is covered by ${top.dataset.testid ?? top.className}`);
    }
    items.push({ name, r, e, sticky: !!e.closest('.hd, .foot-sticky') });
  }
  for (let i = 0; i < items.length; i++) for (let j = 0; j < i; j++) {
    const a = items[i], b = items[j]; if (a.e.contains(b.e) || b.e.contains(a.e) || a.sticky !== b.sticky) continue;
    if (/review-play|film-play/.test(a.name + b.name)) continue; // the picture itself is a button under its own controls
    const w = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left), h = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
    if (w > 1 && h > 1) out.push(`${a.name} overlaps ${b.name}`);
  }
  return out;
};

export default (t) => look(t, PHONES);
export async function look({ g, browser, url }, sizes) {
  const ctx = await browser.newContext(PHONE), page = g.watch(await ctx.newPage());
  const fresh = g.watch(await (await browser.newContext(PHONE)).newPage(), 'onboarding');
  await page.goto(`${url}/?sim=1`); await ready(page); await setClock(page, at(18, 30)); await saveSettings(page, { name: 'Robin', nudges: false });
  const day = (n, status) => ({ key: `2026-06-${n}`, status, clips: [['coffee', 7, 5000], ['dog', 9, 3000], ['pool', 15, 4000], ['party', 17, 2000]].map(([sample, h, ms]) => ({ sample, at: at(h, 10, n), ms })) });
  await seed(page, [day(15), day(14, 'sealed'), day(13, 'sealed')]);
  await page.evaluate(async () => { // films for the archive: any playable file will do for looking at the screen
    const { store } = window.__dayfly, blob = await (await fetch('samples/coffee.mp4')).blob();
    for (const key of ['2026-06-14', '2026-06-13']) await store.db.put('days', { key, budgetMs: 30000, status: 'sealed', film: { blob, mime: 'video/mp4', format: '9:16', durationMs: 6000, width: 1080, height: 1920, createdAt: 1 } });
  });
  await page.reload(); await ready(page); await page.waitForFunction(() => window.__dayfly.swarms.get().loaded);
  const code = await page.evaluate(async () => { const { swarms } = window.__dayfly, c = await swarms.create('Long weekend at the lake house'); await swarms.addFriends(c); return c; });
  await page.waitForFunction((c) => { const { swarms } = window.__dayfly; void swarms.refresh(c); return swarms.get().swarms[c].swarm.clips.length === 5; }, code, { polling: 500 });

  const go = (h) => page.evaluate((x) => { location.hash = x; }, h);
  const screens = {
    camera: () => go('#/'), today: () => go('#/today'), review: () => go(`#/review/${KEY}`), confirm: async () => { await id(page, 'make-film').click(); }, film: async () => { await page.keyboard.press('Escape'); await go('#/film/2026-06-14'); },
    days: () => go('#/days'), settings: () => go('#/settings'), swarm: () => go('#/swarm'), create: async () => { await id(page, 'swarm-create').click(); },
    hangout: async () => { await page.keyboard.press('Escape'); await page.waitForTimeout(300); await go(`#/hangout/${code}`); }, invite: async () => { await id(page, 'swarm-invite').click(); },
    making: async () => { await page.keyboard.press('Escape'); await page.evaluate((k) => window.__dayfly.store.setJob(k, { state: 'running', progress: 0.42 }), KEY); await go(`#/film/${KEY}`); },
    failed: async () => { await page.evaluate((k) => window.__dayfly.store.setJob(k, { state: 'failed', progress: 0 }), KEY); },
    preview: async () => { await page.evaluate(async (k) => { const { store } = window.__dayfly; store.setJob(k, null); const c = store.get().clips[k][0]; store.set({ pending: { id: 'p', takenAt: c.takenAt + 9e6, facing: 'environment', rec: { blob: c.blob, mime: c.mime, durationMs: 3000, width: 720, height: 1280, poster: c.poster } } }); }, KEY); await seen(page, 'keep'); },
  };
  for (const [w, h] of sizes) {
    const size = `${w}x${h}`;
    await g.step(size, async () => {
      await page.setViewportSize({ width: w, height: h }); await fresh.setViewportSize({ width: w, height: h });
      for (const [name, open] of Object.entries(screens)) {
        await open(); await page.waitForTimeout(name === 'camera' ? 900 : 480);
        const bad = await page.evaluate(inspect); g.ok(!bad.length, `${size} ${name}:`, bad.join('; ')); await g.shot(page, `${size}-${name}`);
      }
      await page.evaluate(() => window.__dayfly.store.set({ pending: null }));
      await fresh.goto(`${url}/?test=1`); await ready(fresh);
      for (const step of [0, 1, 2, 3]) { await fresh.waitForTimeout(step ? 450 : 200); const bad = await fresh.evaluate(inspect); g.ok(!bad.length, `${size} onboarding ${step}:`, bad.join('; ')); await g.shot(fresh, `${size}-onboarding${step}`); if (step < 3) await id(fresh, 'onboard-next').click(); }
    });
  }
}
