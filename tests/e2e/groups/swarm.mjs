// Three people, three separate browsers' worth of storage. Each camera shows one plain colour, so the finished films prove
// for themselves whose clip is where.
import path from 'node:path';
import { PHONE, cameraLive, checkFilm, distance, download, film, id, keep, pixels, ready, saveSettings, seen, still, tap } from '../lib.mjs';

export const options = { args: ['--autoplay-policy=no-user-gesture-required'] };
const PEOPLE = [['Hana', [220, 40, 40], 330], ['Bo', [40, 200, 60], 550], ['Cleo', [50, 70, 230], 880]];

/** A camera that is one colour with one tone. It goes through the same live recording path as a real one. */
export const paintedCamera = ([rgb, hz]) => {
  navigator.mediaDevices.getUserMedia = async () => {
    const c = document.createElement('canvas'); c.width = 360; c.height = 640; const x = c.getContext('2d'); let n = 0;
    const draw = () => { x.fillStyle = `rgb(${rgb})`; x.fillRect(0, 0, 360, 640); x.fillStyle = 'rgba(0,0,0,.25)'; x.fillRect((n += 3) % 360, 20, 24, 24); };
    draw(); const timer = setInterval(draw, 33);
    const s = c.captureStream(30), a = new AudioContext(), o = a.createOscillator(), d = a.createMediaStreamDestination();
    o.frequency.value = hz; o.connect(d); o.start(); s.addTrack(d.stream.getAudioTracks()[0]);
    const t = s.getVideoTracks()[0], stop = t.stop.bind(t); t.stop = () => { clearInterval(timer); void a.close(); stop(); };
    return s;
  };
};
export const swarmOf = (page, code) => page.evaluate((c) => { const { swarms } = window.__dayfly, s = swarms.get().swarms[c]; return s && { me: s.meId, status: s.swarm.status, members: s.swarm.members, clips: s.swarm.clips, host: s.swarm.hostId, film: s.film && { ms: s.film.durationMs }, uploads: swarms.get().uploads.length }; }, code);

export default async function ({ g, browser, url }) {
  const people = [];
  for (const [name, ...look] of PEOPLE) {
    const ctx = await browser.newContext({ ...PHONE, permissions: ['camera', 'microphone'] });
    const page = g.watch(await ctx.newPage(), name); await page.addInitScript(paintedCamera, look);
    people.push({ name, ctx, page, rgb: look[0] });
  }
  const [hana, bo, cleo] = people;
  let code;
  const addClip = async (p, ms = 1200) => { await tap(p.page, 'swarm-record'); await film(p.page, ms); await keep(p.page); await tap(p.page, 'swarmcam-close'); await seen(p.page, 'screen-hangout'); };
  const everyoneHas = (n) => Promise.all(people.map((p) => p.page.waitForFunction(([c, n]) => window.__dayfly.swarms.get().swarms[c]?.swarm.clips.length === n, [code, n], { timeout: 15_000 })));

  await g.step('host starts, one joins by code, one by link before ever using the app', async () => {
    for (const p of [hana, bo]) { await p.page.goto(`${url}/?test=1`); await ready(p.page); await saveSettings(p.page, { onboarded: true, countdownSec: 0 }); await cameraLive(p.page); await tap(p.page, 'nav-swarm'); }
    await tap(hana.page, 'swarm-create'); await id(hana.page, 'swarm-title').fill('Rooftop dinner'); await id(hana.page, 'swarm-name').fill('Hana'); await tap(hana.page, 'swarm-create-go');
    await seen(hana.page, 'swarm-invite'); await tap(hana.page, 'swarm-invite'); await seen(hana.page, 'invite-code'); await hana.page.waitForTimeout(400); await g.shot(hana.page, 'invite');
    code = await id(hana.page, 'invite-code').innerText(); const link = await id(hana.page, 'invite-link').innerText();
    g.ok(link.endsWith(`#/s/${code}`) && /^[A-Z0-9]{5}$/.test(code), 'code and link agree', link); await hana.page.keyboard.press('Escape');
    await tap(bo.page, 'swarm-join'); await id(bo.page, 'swarm-code').fill(code.toLowerCase()); await id(bo.page, 'swarm-name').fill('Bo'); await tap(bo.page, 'swarm-join-go'); await seen(bo.page, 'screen-hangout');
    await cleo.page.goto(`${url}/?test=1#/s/${code}`); await ready(cleo.page);
    for (let i = 0; i < 3; i++) { await tap(cleo.page, 'onboard-next'); await cleo.page.waitForTimeout(250); }
    await id(cleo.page, 'onboard-name').fill('Cleo'); await tap(cleo.page, 'onboard-next');
    await seen(cleo.page, 'swarm-join-go'); g.eq(await id(cleo.page, 'swarm-code').inputValue(), code, 'link survives onboarding'); await tap(cleo.page, 'swarm-join-go'); await seen(cleo.page, 'screen-hangout');
    await saveSettings(cleo.page, { countdownSec: 0 });
    await hana.page.waitForFunction((c) => window.__dayfly.swarms.get().swarms[c].swarm.members.length === 3, code);
    return code;
  });

  await g.step('clips from everyone reach everyone', async () => {
    await addClip(hana); await addClip(bo); await addClip(cleo); await addClip(bo, 1500); await everyoneHas(4);
    await cleo.page.waitForTimeout(500); await g.shot(cleo.page, 'hangout');
    g.eq(await id(bo.page, 'swarm-remaining').innerText(), '11', 'own seconds counted');
  });

  await g.step('offline: the clip waits on the phone, then goes by itself', async () => {
    await cleo.ctx.setOffline(true); await addClip(cleo); await seen(cleo.page, 'upload'); await cleo.page.waitForTimeout(900); await g.shot(cleo.page, 'waiting');
    g.eq((await swarmOf(cleo.page, code)).uploads, 1, 'held here'); g.eq((await swarmOf(hana.page, code)).clips.length, 4, 'not there yet');
    await cleo.page.reload().catch(() => {}); await ready(cleo.page); await cleo.page.waitForFunction(() => window.__dayfly.swarms.get().uploads.length === 1);
    await cleo.ctx.setOffline(false); await everyoneHas(5);
    await cleo.page.waitForFunction(() => window.__dayfly.swarms.get().uploads.length === 0);
  });

  await g.step('host ends; every phone makes its own film', async () => {
    await addClip(hana); await everyoneHas(6);
    await tap(hana.page, 'swarm-end'); await tap(hana.page, 'swarm-end-confirm');
    const t = Date.now(), took = [];
    await Promise.all(people.map(async (p) => { await seen(p.page, 'screen-film', 120_000); took.push(`${p.name} ${((Date.now() - t) / 1000).toFixed(0)} s`); }));
    return took.join(', ');
  });

  const masks = [];
  for (const p of people) await g.step(`${p.name}'s film has everyone, in order, with names`, async () => {
    const s = await swarmOf(p.page, code), clips = [...s.clips].sort((a, b) => a.takenAt - b.takenAt);
    g.eq(clips.length, 6, 'all six clips');
    const { file, suggested } = await download(p.page, g.dir, `${p.name}.mp4`, () => tap(p.page, 'film-save')); g.eq(suggested, `dayfly-swarm-${code.toLowerCase()}.mp4`, 'file name');
    const info = await checkFilm(g, file, 1080, 1920, clips.map((c) => c.durationMs));
    const who = (c) => s.members.find((m) => m.id === c.memberId).name;
    let from = 0; const seenOrder = [], names = [];
    for (const c of clips) {
      const mid = (from + c.durationMs / 2) / 1000; from += c.durationMs;
      const rgb = await pixels(file, mid, { crop: 'crop=600:600:240:600' });
      seenOrder.push(people.reduce((a, b) => (distance(b.rgb, rgb) < distance(a.rgb, rgb) ? b : a)).name);
      const strip = await pixels(file, mid, { crop: 'crop=340:64:190:1464', w: 340, h: 64 }); const mask = [];
      for (let i = 0; i < strip.length; i += 3) mask.push(strip[i] > 215 && strip[i + 1] > 215 && strip[i + 2] > 215 ? 1 : 0);
      names.push(mask);
    }
    g.eq(seenOrder, clips.map(who), 'the right person in every place');
    const alike = (a, b) => a.reduce((t, x, i) => t + (x & b[i]), 0) / Math.max(1, a.reduce((t, x, i) => t + (x | b[i]), 0));
    names.forEach((m) => g.ok(m.reduce((t, x) => t + x, 0) > 150, 'a name is written in the picture'));
    for (let i = 0; i < clips.length; i++) for (let j = 0; j < i; j++) { const a = alike(names[i], names[j]); g.ok(who(clips[i]) === who(clips[j]) ? a > 0.8 : a < 0.6, `label of clip ${i + 1} against clip ${j + 1}`, `${who(clips[i])} ${who(clips[j])} ${a.toFixed(2)}`); }
    masks.push(names);
    for (const [i, c] of clips.entries()) await still(file, clips.slice(0, i).reduce((t, x) => t + x.durationMs, 0) / 1000 + c.durationMs / 2000, path.join(g.dir, `${p.name}-${i}.png`), 200);
    return `${seenOrder.join(' ')}  ${info.v.duration}s`;
  });
  for (const p of people) await p.ctx.close();
}
