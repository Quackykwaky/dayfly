import { chromium } from 'playwright-core'; import fs from 'node:fs';
export const URL0 = 'http://localhost:4830/?sim=1#/';
// status bar space, simulated-day bar and nudges out of the picture; the film draws its own status bar
export const CSS = `[data-testid=sim-bar]{display:none!important}:root,.view[data-sim]{--safe-t:44px!important}[data-testid=nudge],[data-testid=toast]{display:none!important}*{caret-color:transparent!important;scrollbar-width:none!important}:focus,:focus-visible{outline:none!important}h1:focus-visible,h2:focus-visible{box-shadow:none!important}
html{display:block!important;background:#fff!important}body{width:390px!important;height:844px!important;border-radius:0!important;box-shadow:none!important;transform:none!important;zoom:2;--gutter:19.5px!important}.cam{padding-bottom:var(--cam-pb,0px)}.flyer{display:none!important}`;
export async function open() {
  const b = await chromium.launch({ channel: 'chrome', args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--mute-audio', '--force-color-profile=srgb', '--autoplay-policy=no-user-gesture-required'] });
  const p = await b.newPage({ viewport: { width: 780, height: 1688 }, deviceScaleFactor: 1 }); p.on('pageerror', e => console.log('page error', e.message));
  await p.goto(URL0); await p.waitForFunction(() => window.__dayfly?.store.get().phase === 'ready'); await p.addStyleTag({ content: CSS }); return [b, p];
}
export const at = (h, m) => new Date(2026, 11, 24, h, m, 0).getTime();
export const DAY = [['coffee', 7, 12, 3], ['dog', 9, 4, 4], ['cafe-selfie', 12, 38, 5], ['skater', 14, 20, 3], ['pool', 16, 5, 4], ['headphones', 17, 48, 3], ['bus', 19, 31, 4], ['party', 22, 47, 4]];
export const point = (p, id, ms) => p.evaluate(([id, ms]) => { const { store, clock } = window.__dayfly; clock.set(ms); store.set({ simSample: id }); }, [id, ms]);
export async function seed(p, list) {        // keeps clips through the app's own store, exactly as the Keep button does
  for (const [id, h, m, s] of list) await p.evaluate(async ([id, ms, s]) => {
    const { store, clock } = window.__dayfly; clock.set(ms); await store.tick();
    const blob = await (await fetch(`samples/${id}.mp4`)).blob(), j = await (await fetch(`samples/${id}.jpg`)).blob();
    const poster = await new Promise(r => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(j); }), im = new Image(); im.src = poster; await im.decode();
    store.offerTake({ id: crypto.randomUUID(), rec: { blob, mime: 'video/mp4', durationMs: s * 1000, width: im.naturalWidth, height: im.naturalHeight, poster }, takenAt: ms, facing: 'environment' });
    const r = await store.keepTake(); if (!r.ok) throw new Error('keep failed: ' + JSON.stringify(r)); store.set({ nudge: null });
  }, [id, at(h, m), s]);
}
export async function cast(p, dir) {        // every painted frame with its time
  fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true }); const c = await p.context().newCDPSession(p), T = [];
  c.on('Page.screencastFrame', e => { c.send('Page.screencastFrameAck', { sessionId: e.sessionId }).catch(() => {}); T.push(e.metadata.timestamp); fs.writeFileSync(`${dir}/r${String(T.length).padStart(4, '0')}.jpg`, Buffer.from(e.data, 'base64')); });
  await c.send('Page.startScreencast', { format: 'jpeg', quality: 95, everyNthFrame: 1, maxWidth: 780, maxHeight: 1688 }); return { T, stop: () => c.send('Page.stopScreencast') };
}
