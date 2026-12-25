// Swarm rules and mishaps: fifteen seconds each, simulated friends, wrong code, full, leaving, ended.
import { PHONE, cameraLive, checkFilm, dial, download, film, hash, id, keep, ready, saveSettings, seen, shutter, tap } from '../lib.mjs';
import { paintedCamera, swarmOf } from './swarm.mjs';

export const options = { args: ['--autoplay-policy=no-user-gesture-required'] };
export default async function ({ g, browser, url }) {
  const person = async (name, look) => {
    const ctx = await browser.newContext({ ...PHONE, permissions: ['camera', 'microphone'] }), page = g.watch(await ctx.newPage(), name);
    await page.addInitScript(paintedCamera, look); await page.goto(`${url}/?test=1`); await ready(page); await saveSettings(page, { onboarded: true, countdownSec: 0, name }); return { ctx, page };
  };
  const api = async (path, token, method = 'POST', body = '{}') => { const r = await fetch(`${url}/api${path}`, { method, body: method === 'GET' ? undefined : body, headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) } }); return { status: r.status, json: await r.json() }; };
  const robot = async (name) => (await api('/identity', null, 'POST', JSON.stringify({ name }))).json;
  const join = async (page, code) => { await page.evaluate(() => { location.hash = '#/swarm'; }); await tap(page, 'swarm-join'); await id(page, 'swarm-code').fill(code); await tap(page, 'swarm-join-go'); };
  const { ctx, page } = await person('Hana', [[220, 40, 40], 330]);
  let code;

  await g.step('own budget of fifteen seconds, the day is not touched', async () => {
    await page.evaluate(() => { location.hash = '#/swarm'; }); await tap(page, 'swarm-create'); await tap(page, 'swarm-create-go'); await seen(page, 'screen-hangout');
    code = (await hash(page)).split('/').pop();
    await tap(page, 'swarm-record'); await cameraLive(page); g.eq((await dial(page)).left, 15, 'fifteen to start');
    for (const ms of [0, 1300, 0, 0]) { await film(page, ms); await keep(page); } // 5 + 2 + 5 + the last 3
    g.eq([await shutter(page), (await dial(page)).left], ['full', 0], 'full at fifteen'); await g.shot(page, 'share-spent');
    await tap(page, 'swarmcam-back'); await page.waitForFunction((c) => window.__dayfly.swarms.get().swarms[c].swarm.clips.length === 4, code);
    g.eq((await swarmOf(page, code)).members[0].usedMs, 15000, 'server agrees'); g.ok(!(await id(page, 'swarm-record').isEnabled()), 'no more clips');
    g.eq(await page.evaluate(() => { const s = window.__dayfly.store.get(); return (s.clips[s.today] ?? []).length; }), 0, 'nothing taken from the day');
  });
  await g.step('simulated friends join and film', async () => {
    await seen(page, 'swarm-demo'); await tap(page, 'swarm-demo'); await page.waitForFunction((c) => window.__dayfly.swarms.get().swarms[c].swarm.clips.length === 9, code, { timeout: 15_000 });
    await page.waitForTimeout(700); await g.shot(page, 'friends'); g.eq((await swarmOf(page, code)).members.length, 4, 'three friends');
  });
  let bo;
  await g.step('wrong code, code of a full swarm', async () => {
    bo = await person('Bo', [[40, 200, 60], 550]);
    await join(bo.page, 'ZZZZZ'); await seen(bo.page, 'swarm-error'); g.ok(/No swarm with that code/.test(await id(bo.page, 'swarm-error').innerText()), 'wrong code'); await g.shot(bo.page, 'wrong-code');
    const fourMore = await Promise.all(['A', 'B', 'C', 'D'].map(robot)); for (const r of fourMore) g.eq((await api(`/swarms/${code}/join`, r.token)).status, 200, 'robot joins');
    await bo.page.keyboard.press('Escape'); await bo.page.waitForTimeout(400); await join(bo.page, code); await seen(bo.page, 'swarm-error'); g.ok(/full/i.test(await id(bo.page, 'swarm-error').innerText()), 'full');
    await api(`/swarms/${code}/leave`, fourMore[0].token);
    await tap(bo.page, 'swarm-join-go'); await seen(bo.page, 'screen-hangout');
    await page.waitForTimeout(500); await g.shot(page, 'eight');
  });
  await g.step('a guest leaves; their clip stays; coming back works', async () => {
    await tap(bo.page, 'swarm-record'); await film(bo.page, 1200); await keep(bo.page); await tap(bo.page, 'swarmcam-close'); await page.waitForFunction((c) => window.__dayfly.swarms.get().swarms[c].swarm.clips.length === 10, code);
    await tap(bo.page, 'swarm-leave'); await tap(bo.page, 'swarm-leave-confirm'); await seen(bo.page, 'screen-swarm');
    await page.waitForFunction((c) => window.__dayfly.swarms.get().swarms[c].swarm.members.every((m) => m.name !== 'Bo' || !m.online), code);
    g.eq((await swarmOf(page, code)).clips.length, 10, 'the clip stays');
    await join(bo.page, code); await seen(bo.page, 'screen-hangout'); g.eq((await swarmOf(bo.page, code)).clips.length, 10, 'back in');
  });
  await g.step('the host ends while a guest is recording', async () => {
    await tap(bo.page, 'swarm-record'); await cameraLive(bo.page); await tap(bo.page, 'shutter'); await bo.page.waitForTimeout(1500);
    await tap(page, 'swarm-end'); await tap(page, 'swarm-end-confirm'); await seen(bo.page, 'preview', 15_000);
    await tap(bo.page, 'keep'); await seen(bo.page, 'rescue-save'); await bo.page.waitForTimeout(400); await g.shot(bo.page, 'too-late');
    g.ok(/closed|ended/i.test(await bo.page.locator('[role=dialog]').last().innerText()), 'told why, and can save it');
    await tap(bo.page, 'rescue-discard'); await seen(bo.page, 'swarmcam-back'); await tap(bo.page, 'swarmcam-back'); await seen(bo.page, 'swarm-film');
    await bo.ctx.close(); // one long film at a time is enough for this machine
    const late = await person('Zoe', [[9, 9, 9], 200]); await join(late.page, code); await seen(late.page, 'swarm-error'); g.ok(/ended/i.test(await id(late.page, 'swarm-error').innerText()), 'nobody joins afterwards'); await late.ctx.close();
  });
  await g.step('the film with simulated friends', async () => {
    await seen(page, 'screen-film', 150_000); const clips = (await swarmOf(page, code)).clips;
    const { file } = await download(page, g.dir, 'friends.mp4', () => tap(page, 'film-save')); const p = await checkFilm(g, file, 1080, 1920, clips.map((c) => c.durationMs)); await g.shot(page, 'film');
    return `${clips.length} clips, ${p.v.duration}s`;
  });
  await ctx.close();
}
