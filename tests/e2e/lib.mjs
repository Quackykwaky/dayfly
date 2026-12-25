// Shared helpers: one server on its own data folder, real Chrome with a FAKE camera, ffprobe and ffmpeg.
import { execFile } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import ffmpeg from 'ffmpeg-static';
import ffprobe from 'ffprobe-static';
import { chromium } from 'playwright-core';
import { createServer } from '../../server/index.mjs';

export const ROOT = path.resolve(import.meta.dirname, '../..');
export const OUT = path.join(tmpdir(), 'dayfly-e2e');
export const DIST = process.env.E2E_DIST || path.join(ROOT, 'app/dist');
const exec = promisify(execFile);

export async function startServer(opts = {}) {
  const dataDir = path.join(OUT, 'data', String(Date.now()));
  mkdirSync(dataDir, { recursive: true });
  return createServer({ port: 0, httpsPort: null, dataDir, distDir: DIST, demoSpanMs: 3000, ...opts });
}

/** The fake device flags are what keep the real webcam closed. Nothing here may launch Chrome without them. */
export const launch = (args = []) => chromium.launch({
  channel: 'chrome', headless: true,
  args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--mute-audio', ...args],
});

export class Group {
  passed = 0; failed = 0; shots = [];
  constructor(name) { this.name = name; this.dir = path.join(OUT, name); rmSync(this.dir, { recursive: true, force: true }); mkdirSync(this.dir, { recursive: true }); }
  ok(cond, what, detail = '') {
    if (cond) this.passed++; else { this.failed++; console.log(`   FAIL ${what} ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`); }
    return !!cond;
  }
  eq(a, b, what) { return this.ok(JSON.stringify(a) === JSON.stringify(b), what, `got ${JSON.stringify(a)}, wanted ${JSON.stringify(b)}`); }
  near(a, b, tol, what) { return this.ok(Math.abs(a - b) <= tol, what, `got ${a}, wanted ${b} (within ${tol})`); }
  /** One named step. A thrown error (a timeout, say) fails it and the group goes on. */
  async step(name, fn) {
    const t = Date.now(), before = this.failed;
    let note = '';
    try { note = await fn() ?? ''; } catch (e) { this.failed++; console.log(`   FAIL ${name}: ${String(e.message).split('\n').slice(0, 5).join(' | ')}`); }
    console.log(`  ${this.failed === before ? 'ok ' : 'BAD'} ${name}  ${((Date.now() - t) / 1000).toFixed(1)}s  ${note}`);
    return this.failed === before;
  }
  /** Fails the group on uncaught errors in the page. `expect` lists messages a test provokes on purpose. */
  watch(page, who = 'page', expect = []) {
    page.setDefaultTimeout(12_000);
    page.on('pageerror', (e) => { if (!expect.some((x) => e.message.includes(x))) this.ok(false, `uncaught error in ${who}:`, e.message); });
    page.on('console', (m) => { if (m.type() === 'error' && process.env.E2E_VERBOSE) console.log(`   ${who}:`, m.text().slice(0, 300)); });
    return page;
  }
  async shot(page, name) { const file = path.join(this.dir, `${name}.png`); await page.screenshot({ path: file }); return file; }
}

export const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, hasTouch: true, locale: 'en-GB' };
export const id = (page, testid) => page.locator(`[data-testid="${testid}"]`).last();
export const tap = (page, testid, opts) => id(page, testid).click(opts);
export const seen = (page, testid, timeout = 10_000) => id(page, testid).waitFor({ state: 'visible', timeout });
export const ready = (page) => page.waitForFunction(() => window.__dayfly?.store.get().phase === 'ready', null, { timeout: 15_000, polling: 100 });
export const shutter = (page) => page.locator('.df-shutter').last().getAttribute('data-state');
export const shutterIs = (page, state, timeout = 12_000) => page.waitForFunction((s) => [...document.querySelectorAll('.df-shutter')].at(-1)?.dataset.state === s, state, { timeout, polling: 30 });
export const cameraLive = (page, timeout = 15_000) => page.waitForFunction(() => {
  const v = [...document.querySelectorAll('[data-testid=viewfinder]')].at(-1), b = [...document.querySelectorAll('[data-testid=shutter]')].at(-1);
  return v?.videoWidth > 0 && !b?.disabled;
}, null, { timeout, polling: 100 });
export const hash = (page) => page.evaluate(() => location.hash);
export const at = (h, m = 0, day = 15) => new Date(2026, 5, day, h, m).getTime();
export const setClock = (page, ms) => page.evaluate((t) => window.__dayfly.clock.set(t), ms);

/** What the app believes about today, or another day. */
export const day = (page, key) => page.evaluate((k) => {
  const s = window.__dayfly.store.get(), d = k ?? s.today, list = s.clips[d] ?? [];
  return {
    key: d, status: s.days[d]?.status, budgetMs: s.days[d]?.budgetMs, film: s.days[d]?.film && { size: s.days[d].film.blob.size, durationMs: s.days[d].film.durationMs, format: s.days[d].film.format },
    clips: list.map((c) => ({ id: c.id, takenAt: c.takenAt, durationMs: c.durationMs, width: c.width, height: c.height, removed: !!c.removed, size: c.blob.size, facing: c.facing })),
    usedMs: list.reduce((t, c) => t + c.durationMs, 0), pending: s.pending && { id: s.pending.id, durationMs: s.pending.rec.durationMs, takenAt: s.pending.takenAt },
    job: s.jobs[d] ?? null, capturing: s.capturing,
  };
}, key);
export const saveSettings = (page, patch) => page.evaluate((p) => window.__dayfly.store.updateSettings(p), patch);

/** Presses the shutter, optionally stops after `ms`, and waits for the preview. */
export async function film(page, ms) {
  await cameraLive(page);
  await tap(page, 'shutter');
  await shutterIs(page, 'recording');
  if (ms) { await page.waitForTimeout(ms); await tap(page, 'shutter'); }
  await seen(page, 'preview', 20_000);
}
/** What the shutter shows: seconds left, and how many of its ticks are painted. */
export const dial = (page) => page.evaluate(() => {
  const s = [...document.querySelectorAll('.df-shutter')].at(-1), ticks = [...s.querySelectorAll('.df-ring g')];
  const words = s.querySelector('button').ariaLabel;
  return { left: Number(/(\d+) (of \d+ )?seconds? left/.exec(words)?.[1] ?? 0), painted: ticks.filter((l) => +getComputedStyle(l.lastElementChild).opacity > 0.9).length, total: ticks.length };
});
/** Every Keep in every test also checks the arithmetic people see: "Uses n" is what the number loses and the ring gains. */
export async function keep(page) {
  const uses = Number(/Uses (\d+) second/.exec(await id(page, 'preview').innerText())?.[1]);
  const before = await dial(page);
  await tap(page, 'keep');
  await id(page, 'preview').waitFor({ state: 'detached', timeout: 10_000 });
  await page.waitForFunction((n) => [...document.querySelectorAll('.df-shutter .df-ring g')].filter((l) => +getComputedStyle(l.lastElementChild).opacity > 0.9).length === n, before.painted + uses, { timeout: 4000 }).catch(() => {});
  const after = await dial(page);
  if (before.left - after.left !== uses || after.painted - before.painted !== uses || after.left + after.painted !== after.total) {
    throw new Error(`Uses ${uses}, but the dial went from ${JSON.stringify(before)} to ${JSON.stringify(after)}`);
  }
  return uses;
}

/** Puts finished clips straight into storage, for tests about what happens after filming. */
export async function seed(page, days) {
  await page.evaluate(async (days) => {
    const { store } = window.__dayfly;
    const list = (await (await fetch('samples/manifest.json')).json()).samples;
    const dataUrl = (b) => new Promise((ok) => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(b); });
    for (const d of days) {
      const clips = [];
      for (const [i, c] of d.clips.entries()) {
        const s = list.find((x) => x.id === c.sample);
        const raw = c.broken ? new Blob([new Uint8Array(4000).fill(7)]) : await (await fetch(s.file)).blob();
        const wide = s.orientation === 'landscape';
        clips.push({ id: `${d.key}-${i}`, dayKey: d.key, takenAt: c.at, durationMs: c.ms, width: wide ? 1280 : 720, height: wide ? 720 : 1280, facing: s.facing,
          mime: 'video/mp4', blob: new Blob([raw], { type: 'video/mp4' }), poster: await dataUrl(await (await fetch(s.poster)).blob()), removed: c.removed });
      }
      await store.db.tx(['days', 'clips'], 'readwrite', async (t) => {
        t.put('days', { key: d.key, budgetMs: d.budgetMs ?? 30000, status: d.status ?? 'open' });
        for (const old of await t.byDay(d.key)) t.del('clips', old.id);
        clips.forEach((c) => t.put('clips', c));
      });
    }
  }, days);
}

// ---------- files ----------
export async function download(page, dir, name, act) {
  const [d] = await Promise.all([page.waitForEvent('download', { timeout: 20_000 }), act()]);
  const file = path.join(dir, name ?? d.suggestedFilename());
  await d.saveAs(file);
  return { file, suggested: d.suggestedFilename() };
}
export async function probe(file) {
  const { stdout } = await exec(ffprobe.path, ['-v', 'error', '-count_packets', '-show_streams', '-show_format', '-of', 'json', file]);
  const j = JSON.parse(stdout);
  return { v: j.streams.find((s) => s.codec_type === 'video'), a: j.streams.find((s) => s.codec_type === 'audio'), format: j.format };
}
const ff = (...a) => exec(ffmpeg, ['-v', 'error', '-y', ...a.map(String)], { encoding: 'buffer', maxBuffer: 1 << 28 });
/** One frame, scaled to w x h, as raw RGB. */
export async function pixels(file, sec, { crop = 'null', w = 1, h = 1 } = {}) {
  const { stdout } = await ff(...(sec ? ['-ss', sec.toFixed(3)] : []), '-i', file, '-frames:v', 1, '-vf', `${crop},scale=${w}:${h}:flags=area,format=rgb24`, '-f', 'rawvideo', '-');
  return [...stdout];
}
export const still = (file, sec, out, width = 360) => ff('-ss', sec.toFixed(3), '-i', file, '-frames:v', 1, '-vf', `scale=${width}:-2`, out);
export const distance = (a, b) => Math.sqrt(a.reduce((t, x, i) => t + (x - b[i]) ** 2, 0) / a.length);

/** The standard a saved film has to meet: codec, size, and a length equal to the kept clips. */
export async function checkFilm(g, file, w, h, clipMs, what = 'film') {
  const p = await probe(file);
  const total = clipMs.reduce((t, x) => t + x, 0) / 1000;
  g.ok(p.v?.codec_name === 'h264' && p.v.pix_fmt === 'yuv420p', `${what}: H.264 4:2:0`, `${p.v?.codec_name} ${p.v?.pix_fmt}`);
  g.ok(p.a?.codec_name === 'aac', `${what}: AAC sound`, p.a?.codec_name ?? 'none');
  g.eq([p.v?.width, p.v?.height], [w, h], `${what}: size`);
  g.near(+p.v.duration, total, 0.05 + clipMs.length / 30, `${what}: length equals the kept clips`);
  g.near(+p.a.duration, +p.v.duration, 0.1, `${what}: sound as long as picture`);
  return { ...p, total };
}
