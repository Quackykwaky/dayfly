// node tests/video/run.mjs [camera] [film] [control] [realtime] [day]   (no argument: all of them)
// Real Chrome, real codecs. Outputs stay in %TEMP%/dayfly-video-tests for a look with your own eyes.
import { execFile } from 'node:child_process';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import ffmpeg from 'ffmpeg-static';
import ffprobe from 'ffprobe-static';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const ROOT = path.resolve(import.meta.dirname, '../..');
const OUT = path.join(tmpdir(), 'dayfly-video-tests');
const want = process.argv.slice(2);
const only = (g) => !want.length || want.includes(g);
rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });

// ---------- helpers ----------
const exec = promisify(execFile);
const ff = (...a) => exec(ffmpeg, ['-v', 'error', '-y', ...a.map(String)], { cwd: OUT, encoding: 'buffer', maxBuffer: 1 << 28 });
let failed = 0, passed = 0;
const ok = (cond, what, detail = '') => { cond ? passed++ : failed++; if (!cond) console.log(`   FAIL ${what} ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`); };
const near = (a, b, tol, what) => ok(Math.abs(a - b) <= tol, what, `${a} vs ${b} (±${tol})`);
const test = async (name, fn) => {
  const t = Date.now(), before = failed;
  let note = '';
  try { note = await fn() ?? ''; } catch (e) { failed++; console.log(`   FAIL ${name}: ${e.message.split('\n').slice(0, 4).join(' | ')}`); }
  console.log(`${failed === before ? 'ok  ' : 'BAD '} ${name}  ${((Date.now() - t) / 1000).toFixed(1)}s  ${note}`);
};
const probe = async (file) => {
  const { stdout } = await exec(ffprobe.path, ['-v', 'error', '-count_packets', '-show_streams', '-show_format', '-of', 'json', path.join(OUT, file)]);
  const j = JSON.parse(stdout);
  return { v: j.streams.find((s) => s.codec_type === 'video'), a: j.streams.find((s) => s.codec_type === 'audio'), format: j.format };
};
/** Mean colour of the whole picture for every frame. */
const colours = async (file, crop = 'null') => {
  const { stdout: d } = await ff('-i', file, '-vf', `${crop},scale=1:1:flags=area,format=rgb24`, '-f', 'rawvideo', '-');
  return Array.from({ length: d.length / 3 }, (_, i) => [d[i * 3], d[i * 3 + 1], d[i * 3 + 2]]);
};
const pcm = async (file) => { const { stdout: d } = await ff('-i', file, '-vn', '-ac', 1, '-ar', 48000, '-f', 's16le', '-'); return new Int16Array(d.buffer, d.byteOffset, d.length >> 1); };
const rms = (x, a, b) => { let s = 0; const from = Math.round(a * 48000), to = Math.round(b * 48000); for (let i = from; i < to; i++) s += (x[i] / 32768) ** 2; return Math.sqrt(s / (to - from)); };
/** The standard every fast film has to meet. */
const checkFilm = async (file, r, w, h, seconds) => {
  const p = await probe(file);
  ok(r.engine === 'webcodecs', 'engine', r.engine);
  ok(p.v.codec_name === 'h264' && p.v.pix_fmt === 'yuv420p', 'H.264 4:2:0', p.v.codec_name + p.v.pix_fmt);
  ok(p.a?.codec_name === 'aac' && p.a.sample_rate === '48000', 'AAC 48 kHz', p.a?.codec_name);
  ok(p.v.width === w && p.v.height === h, 'size', [p.v.width, p.v.height]);
  ok(p.v.avg_frame_rate === '30/1', 'fps', p.v.avg_frame_rate);
  near(+p.v.nb_read_packets, seconds * 30, 1, 'frame count');
  near(+p.v.duration, seconds, 0.04, 'video length');
  near(+p.a.duration, +p.v.duration, 0.1, 'audio length matches video');
  near(r.film.durationMs, p.v.duration * 1000, 40, 'reported length');
  ok(r.progressOk, 'progress rises to 1');
  return p;
};
const at = (h, m) => new Date(2026, 5, 17, h, m).getTime();
const url = (f) => `/@fs/${path.join(OUT, f).replaceAll('\\', '/')}`;

// ---------- fixtures ----------
const X264 = ['-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p'];
const solid = (name, colour, size, fps, secs, freq, ...codec) => ff('-f', 'lavfi', '-i', `color=${colour}:s=${size}:r=${fps}:d=${secs}`,
  '-f', 'lavfi', '-i', `sine=f=${freq}:d=${secs}:r=${name.endsWith('webm') ? 48000 : 44100}`, ...codec, name);
// A white flash and a beep, both exactly from 1.0 to 1.2 s
const flash = (name, size, fps, rate, ...codec) => ff('-f', 'lavfi', '-i', `color=black:s=${size}:r=${fps}:d=2`, '-f', 'lavfi', '-i', `aevalsrc='0.6*sin(2*PI*1000*t)*between(t,1,1.2)':s=${rate}:d=2`,
  '-vf', "drawbox=c=white:t=fill:enable='gte(t,0.999)*lt(t,1.199)'", ...codec, name);
const VP9 = ['-c:v', 'libvpx-vp9', '-deadline', 'realtime', '-cpu-used', '8', '-b:v', '1M', '-c:a', 'libopus'];
const VP8 = ['-c:v', 'libvpx', '-deadline', 'realtime', '-cpu-used', '8', '-b:v', '1M', '-c:a', 'libopus'];
if (only('film') || only('control')) {
  await Promise.all([
    solid('red.mp4', 'red', '360x640', 30, 2, 300, ...X264, '-c:a', 'aac'),
    solid('green.webm', '0x00ff00', '360x640', 24, 2, 500, ...VP9),
    solid('blue.webm', 'blue', '360x640', 25, 2, 700, ...VP8),
    // Stored lying down with a rotation flag, as phones do. Upright: red above, blue below.
    ff('-f', 'lavfi', '-i', 'color=red:s=360x640:r=30:d=2', '-vf', 'drawbox=y=320:h=320:c=blue:t=fill,transpose=2', ...X264, 'flat.mp4')
      .then(() => ff('-display_rotation', -90, '-i', 'flat.mp4', '-c', 'copy', 'rotated.mp4')),
    flash('flash1.mp4', '360x640', 30, 44100, ...X264, '-c:a', 'aac'),
    flash('flash2.webm', '640x360', 24, 48000, ...VP9),
    flash('flash3.mp4', '360x640', 60, 22050, ...X264, '-c:a', 'aac', '-ac', 1),
  ]);
  await ff('-i', 'red.mp4', '-an', '-c', 'copy', 'silent.mp4');
}

// ---------- browser ----------
const server = await createServer({
  configFile: false, root: import.meta.dirname, publicDir: path.join(ROOT, 'app/public'), logLevel: 'error',
  cacheDir: path.join(ROOT, 'node_modules/.vite-video'), optimizeDeps: { include: ['mediabunny'] },
  server: { port: 5183, strictPort: true, hmr: false, watch: null, fs: { allow: [ROOT, OUT] } },
  plugins: [{ name: 'save', configureServer: (s) => { s.middlewares.use('/save', (req, res) => {
    const parts = [];
    req.on('data', (d) => parts.push(d)).on('end', () => { writeFileSync(path.join(OUT, path.basename(req.url)), Buffer.concat(parts)); res.end(); });
  }); } }],
});
await server.listen();
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--mute-audio', '--autoplay-policy=document-user-activation-required'] });
const open = async (init) => {
  const page = await browser.newPage();
  page.on('pageerror', (e) => { failed++; console.log('   FAIL uncaught in page:', e.message); });
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !m.location().url.includes('favicon')) console.log('   page:', m.text().slice(0, 200)); });
  if (init) await page.addInitScript(init);
  await page.goto('http://localhost:5183/');
  await page.waitForFunction(() => document.title === 'ready');
  return page;
};
const film = (page, name, segs, opts = {}) => page.evaluate(([n, s, o]) => window.T.film(n, s, o), [name, segs, opts]);

try {
  if (only('camera')) {
    const page = await open();
    await test('first clip on a cold encoder, before any tap', async () => {
      const r = await page.evaluate(async () => {
        const list = await T.V.samples();
        window.cam = T.V.createSimCamera(() => list.find((s) => s.id === 'dog'));
        const s = await cam.open('environment');
        return { n: list.length, tracks: T.tracks(s), rec: await T.take('first.mp4', s, 1000) };
      });
      ok(r.n >= 14, 'samples', r.n);
      const p = await probe('first.mp4');
      ok(+p.v.nb_read_packets > 20, 'the picture is there from the first clip', p.v.nb_read_packets);
      ok(r.rec.durationMs >= 900 && r.rec.durationMs <= 1000, 'a one second clip is legal even on a cold start', r.rec.durationMs);
      return `${r.tracks.join(' ')} ${p.v.nb_read_packets} frames`;
    });
    await test('sim camera with blocked audio: video only, still records', async () => {
      const r = await page.evaluate(async () => {
        const Real = window.AudioContext;
        window.AudioContext = class extends Real { get state() { return 'suspended'; } resume() { return new Promise(() => {}); } };
        const s = await cam.open('environment'); const tracks = T.tracks(s), rec = await T.take('blocked.mp4', s, 1000);
        window.AudioContext = Real;
        return { tracks, rec };
      });
      ok(r.tracks.join() === 'video:live', 'tracks', r.tracks); near(r.rec.durationMs, 1000, 100, 'length');
    });
    await page.click('#tap');
    await test('sim camera: record to the limit, with sound', async () => {
      const r = await page.evaluate(async () => {
        const s = await cam.open('environment'); await T.sleep(300);
        return { tracks: T.tracks(s), rec: await T.take('sim.mp4', s, 3000) };
      });
      ok(r.tracks.join() === 'audio:live,video:live', 'tracks', r.tracks);
      near(r.rec.durationMs, 3000, 50, 'stops itself at maxMs'); ok(r.rec.durationMs <= 3000, 'never above maxMs', r.rec.durationMs);
      ok(r.rec.width === 720 && r.rec.height === 1280, 'portrait size', r.rec);
      ok(r.rec.poster.startsWith('data:image/jpeg') && r.rec.posterSize > 3000, 'poster', r.rec.posterSize);
      ok(r.rec.ticks > 20 && r.rec.last <= 3000, 'ticks', r.rec);
      const p = await probe('sim.mp4');
      ok(p.v.codec_name === 'h264' && p.a.codec_name === 'aac', 'mp4 in Chrome', r.rec.mime);
      ok(rms(await pcm('sim.mp4'), 0.5, 2.5) > 0.002, 'sound was recorded');
      return `${r.rec.mime} ${r.rec.durationMs} ms ${(r.rec.size / 1e6).toFixed(1)} MB ${p.v.nb_read_packets} frames`;
    });
    await test('sim camera: early stop, flip to landscape, cancel', async () => {
      const r = await page.evaluate(async () => {
        const early = await T.take('early.mp4', await cam.open('environment'), 5000, 1400), least = await T.take('least.mp4', await cam.open('environment'), 5000, 1000);
        const list = await T.V.samples(); let i = 0;
        const c2 = T.V.createSimCamera(() => list.filter((s) => s.id === 'pool' || s.id === 'dog')[i++ % 2]);
        const a = await c2.open('environment'); const b = await c2.flip();
        const old = T.tracks(a), facing = c2.facing, set = b.getVideoTracks()[0].getSettings();
        const r1 = T.V.record(b, { maxMs: 5000 }); await T.sleep(300); r1.cancel();
        const cancelled = await T.outcome(r1.done);
        const r2 = T.V.record(b, { maxMs: 5000 }); await T.sleep(600); r2.stop(); r2.cancel();
        const late = await T.outcome(r2.done);
        c2.close(); cam.close();
        return { early, least, old, facing, w: set.width, h: set.height, cancelled, late, closed: T.tracks(b) };
      });
      near(r.early.durationMs, 1400, 120, 'early stop'); near(r.least.durationMs, 1000, 100, 'shortest clip');
      ok(r.old.every((t) => t.endsWith('ended')), 'old stream stopped by flip', r.old);
      ok(r.facing === 'user', 'facing', r.facing);
      ok(r.cancelled.name === 'AbortError' && r.late.name === 'AbortError', 'cancel, also just after stop', [r.cancelled, r.late]);
      ok(r.closed.every((t) => t.endsWith('ended')), 'close stops tracks', r.closed);
    });
    await test('live camera (Chrome fake device): record, flip, camera lost, close', async () => {
      const r = await page.evaluate(async () => {
        const c = T.V.createLiveCamera();
        const s = await c.open('user');
        const set = s.getVideoTracks()[0].getSettings();
        const rec = await T.take('live.mp4', s, 2000);
        const mic = s.getAudioTracks()[0];
        const s2 = await c.flip();
        const flipped = { old: s.getVideoTracks()[0].readyState, sameMic: s2.getAudioTracks()[0] === mic && mic.readyState === 'live', now: T.tracks(s2) };
        const lost = T.V.record(s2, { maxMs: 5000 }); await T.sleep(400);
        s2.getTracks().forEach((t) => { t.stop(); t.dispatchEvent(new Event('ended')); });
        const taken = await T.outcome(lost.done);
        const dead = await T.outcome(T.V.record(s2, { maxMs: 1000 }).done);
        const pending = T.outcome(c.open('user')); c.close(); // closed while opening
        return { set: [set.width, set.height], rec, flipped, taken, dead, raced: await pending };
      });
      near(r.rec.durationMs, 2000, 60, 'length');
      ok(r.rec.width === r.set[0] && r.rec.height === r.set[1], 'true size', [r.set, r.rec.width, r.rec.height]);
      ok(r.flipped.old === 'ended' && r.flipped.sameMic && r.flipped.now.length === 2, 'flip', r.flipped);
      ok(r.taken.code === 'busy' && r.dead.code === 'busy', 'camera lost', [r.taken, r.dead]);
      ok(r.raced.name === 'CameraError', 'close wins over a pending open', r.raced);
      const p = await probe('live.mp4'); ok(!!p.a, 'live clip has sound');
      return `${r.set.join('x')} ${r.rec.durationMs} ms`;
    });
    await test('live camera errors (getUserMedia stubbed)', async () => {
      const r = await page.evaluate(async () => {
        const real = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices); const got = {};
        for (const n of ['NotAllowedError', 'NotFoundError', 'NotReadableError', 'WeirdError']) {
          navigator.mediaDevices.getUserMedia = async () => { throw new DOMException('x', n); };
          got[n] = (await T.outcome(T.V.createLiveCamera().open('user'))).code;
        }
        navigator.mediaDevices.getUserMedia = async (c) => { if (c.audio) throw new DOMException('no mic', 'NotFoundError'); return real(c); };
        const c = T.V.createLiveCamera(); got.noMic = T.tracks(await c.open('user')); c.close();
        navigator.mediaDevices.getUserMedia = real;
        return got;
      });
      ok(r.NotAllowedError === 'denied' && r.NotFoundError === 'missing' && r.NotReadableError === 'busy' && r.WeirdError === 'unknown', 'codes', r);
      ok(r.noMic.join() === 'video:live', 'no microphone: video only', r.noMic);
    });
    await test('round trip: recorded clips into a film', async () => {
      const r = await film(page, 'roundtrip.mp4', [{ take: 'live.mp4', ms: 2000, at: at(9, 5) }, { take: 'sim.mp4', ms: 3000, at: at(8, 30) }], { title: 'Wednesday' });
      ok(!r.skipped.length, 'nothing skipped', r.skipped);
      await checkFilm('roundtrip.mp4', r, 1080, 1920, 5);
    });
    await page.close();
  }

  if (only('film')) {
    const page = await open();
    const mixed = [
      { url: '/samples/coffee.mp4', ms: 1000, at: at(7, 10), label: 'Maya' },
      { url: '/samples/pool.mp4', ms: 1000, at: at(15, 50), label: 'Jonah' },
      { url: url('green.webm'), ms: 700, at: at(9, 0) },
      { url: url('rotated.mp4'), ms: 1000, at: at(10, 0) },
      { url: '/samples/skater.mp4', ms: 1000, at: at(14, 40) },
      { url: '/samples/cyclist.mp4', ms: 1000, at: at(9, 15) },
      { url: url('silent.mp4'), ms: 1000, at: at(12, 0) },
    ];
    for (const [format, w, h] of [['9:16', 1080, 1920], ['1:1', 1080, 1080], ['16:9', 1920, 1080]]) {
      await test(`seven mixed clips to ${format}`, async () => {
        const name = `mixed-${w}x${h}.mp4`;
        const r = await film(page, name, mixed, { format, title: 'Wednesday' });
        ok(!r.skipped.length, 'nothing skipped', r.skipped);
        await checkFilm(name, r, w, h, 6.7);
        await ff('-i', name, '-vf', `select='eq(n,20)+eq(n,40)+eq(n,65)+eq(n,95)+eq(n,170)+eq(n,195)',scale=-2:480,tile=6x1`, '-frames:v', 1, name.replace('mp4', 'jpg'));
        return `${(r.tookMs / 1000).toFixed(1)} s for a 6.7 s film, ${(r.film.size / 1e6).toFixed(1)} MB`;
      });
    }
    await test('shuffled input: right order, exact cuts, corrupt clip skipped, silence stays silent', async () => {
      const r = await film(page, 'order.mp4', [
        { url: url('blue.webm'), ms: 1000, at: 3000 }, { bytes: 50_000, ms: 2000, at: 1500 },
        { url: url('red.mp4'), ms: 1500, at: 1000 }, { url: url('silent.mp4'), ms: 1000, at: 4000 }, { url: url('green.webm'), ms: 700, at: 2000 },
      ], { timestamps: false });
      await checkFilm('order.mp4', r, 1080, 1920, 4.2);
      ok(r.skipped.length === 1 && r.skipped[0].index === 1 && r.skipped[0].reason, 'skipped names the input index', r.skipped);
      const seq = (await colours('order.mp4')).map((c) => 'rgb'[c.indexOf(Math.max(...c))]).join('');
      ok(seq === 'r'.repeat(45) + 'g'.repeat(21) + 'b'.repeat(30) + 'r'.repeat(30), 'cuts on the exact frame', seq);
      const x = await pcm('order.mp4');
      ok(rms(x, 0.2, 1.4) > 0.05 && rms(x, 1.7, 2.1) > 0.05, 'clips are audible'); ok(rms(x, 3.3, 4.1) < 0.001, 'clip without sound is silent', String(rms(x, 3.3, 4.1)));
      return r.skipped[0].reason;
    });
    await test('sound stays with picture across codecs, frame rates and sample rates', async () => {
      const files = ['flash1.mp4', 'flash2.webm', 'flash3.mp4', 'flash1.mp4', 'flash2.webm'];
      const r = await film(page, 'sync.mp4', files.map((f, i) => ({ url: url(f), ms: 1500, at: i })), { timestamps: false });
      await checkFilm('sync.mp4', r, 1080, 1920, 7.5);
      const c = await colours('sync.mp4', 'crop=200:200'), x = await pcm('sync.mp4'); const offs = [];
      for (let i = 0; i < files.length; i++) {
        const from = i * 45, f = c.slice(from, from + 45).findIndex((p) => p[1] > 128);
        let n = Math.round((from / 30 + 0.5) * 48000); while (n < x.length && Math.abs(x[n]) < 3000) n++;
        offs.push(Math.round(n / 48 - (from + f) * 1000 / 30));
      }
      ok(offs.every((o) => Math.abs(o) <= 40), 'offset within 40 ms', offs);
      ok(Math.abs(offs[0] - offs[3]) <= 10, 'no drift', offs);
      return `sound minus picture, ms: ${offs.join(' ')}`;
    });
    await test('durationMs longer than the file: cut at the real end, no freeze, no black, no drift', async () => {
      const r = await film(page, 'long.mp4', [{ url: url('red.mp4'), ms: 2100, at: 1 }, { url: url('green.webm'), ms: 2090, at: 2 }, { url: url('flash1.mp4'), ms: 2000, at: 3 }], { timestamps: false });
      ok(!r.skipped.length, 'nothing skipped', r.skipped);
      await checkFilm('long.mp4', r, 1080, 1920, 6);
      const c = await colours('long.mp4');
      ok(c.slice(0, 118).every((p) => p[0] + p[1] > 150), 'no black before the last clip');
      const f = c.findIndex((p, i) => i > 125 && p[0] > 128 && p[2] > 128), x = await pcm('long.mp4');
      let n = Math.round(4.5 * 48000); while (n < x.length && Math.abs(x[n]) < 3000) n++;
      near(n / 48, f * 1000 / 30, 40, 'still in sync afterwards');
      return `${r.film.durationMs} ms`;
    });
    await page.close();
  }

  if (only('control')) {
    const page = await open();
    await test('abort, nothing readable, nothing given', async () => {
      const r = await page.evaluate(async () => {
        const list = await T.V.samples();
        const blob = await (await fetch(list[0].file)).blob(), seg = { blob, durationMs: 5000, takenAt: 1 };
        const ac = new AbortController(); let p = 0, late = 0, aborted = false;
        const t = performance.now();
        const job = T.outcome(T.V.compile([seg, { ...seg, takenAt: 2 }], { format: '9:16', timestamps: true, signal: ac.signal, onProgress: (x) => { p = x; if (aborted) late++; if (x > 0.05) { aborted = true; ac.abort(); } } }));
        const a = await job; const took = performance.now() - t;
        const before = await T.outcome(T.V.compile([seg], { format: '1:1', timestamps: true, signal: ac.signal }));
        const junk = () => new Blob([crypto.getRandomValues(new Uint8Array(9000))]);
        const bad = await T.outcome(T.V.compile([{ blob: junk(), durationMs: 1000, takenAt: 1 }, { blob: blob.slice(0, 900), durationMs: 1000, takenAt: 2 }, { blob: new Blob([]), durationMs: 1000, takenAt: 3 }], { format: '9:16', timestamps: true }));
        const none = await T.outcome(T.V.compile([], { format: '9:16', timestamps: true }));
        return { a, took, p, late, before, bad, none };
      });
      ok(r.a.name === 'AbortError' && r.before.name === 'AbortError' && r.p < 0.5 && !r.late, 'abort', r);
      ok(r.bad.name === 'NothingToFilm' && r.none.name === 'NothingToFilm', 'nothing to film', [r.bad, r.none]);
      return `aborted at ${Math.round(r.p * 100)}% after ${Math.round(r.took)} ms`;
    });
    await page.close();
  }

  if (only('realtime')) {
    const page = await open(() => { delete window.VideoEncoder; delete window.AudioEncoder; });
    await page.click('#tap');
    await test('no WebCodecs encoder: recorded in real time, and says so', async () => {
      const r = await film(page, 'realtime.mp4', [{ url: '/samples/pool.mp4', ms: 2000, at: at(15, 50) }, { bytes: 5000, ms: 1000, at: at(12, 0) }, { url: '/samples/coffee.mp4', ms: 2000, at: at(7, 10) }], { title: 'Wednesday' });
      ok(r.engine === 'realtime', 'honest engine', r.engine);
      ok(r.skipped.length === 1 && r.skipped[0].index === 1, 'corrupt clip skipped', r.skipped);
      ok(r.progressOk, 'progress');
      const p = await probe('realtime.mp4');
      ok(p.v.width === 720 && p.v.height === 1280 && r.film.width === 720, 'size, truthfully reported', [p.v.width, p.v.height, r.film.width]);
      near(+p.format.duration, 4, 0.35, 'length'); near(+p.v.duration, +p.a?.duration, 0.1, 'audio length matches video'); near(r.film.durationMs, p.format.duration * 1000, 100, 'reported length');
      ok(!!p.a && rms(await pcm('realtime.mp4'), 0.3, 3.5) > 0.002, 'sound');
      await ff('-i', 'realtime.mp4', '-vf', `select='eq(n,10)+gte(t,3.2)*not(mod(n,10))',scale=-2:480,tile=2x1`, '-frames:v', 1, 'realtime.jpg');
      return `${r.film.mime} ${p.v.codec_name}/${p.a?.codec_name}, ${p.v.nb_read_packets} frames, picture ${(+p.v.duration).toFixed(2)} s, sound ${(+p.a.duration).toFixed(2)} s, took ${(r.tookMs / 1000).toFixed(1)} s`;
    });
    await page.close();
  }

  if (only('day')) {
    const page = await open();
    await test('a whole 30 s day, 9:16', async () => {
      const names = ['coffee', 'morning', 'cyclist', 'cafe-selfie', 'skater', 'pool', 'bus', 'dancing'];
      const r = await film(page, 'day.mp4', names.map((n, i) => ({ url: `/samples/${n}.mp4`, ms: i < 6 ? 4000 : 3000, at: at(7 + i * 2, 10 + i * 5) })), { title: 'Wednesday' });
      await checkFilm('day.mp4', r, 1080, 1920, 30);
      ok(r.tookMs < 30_000, 'faster than real time', String(r.tookMs));
      await ff('-i', 'day.mp4', '-vf', "fps=1/4,scale=-2:480,tile=8x1", '-frames:v', 1, 'day.jpg');
      return `made in ${(r.tookMs / 1000).toFixed(1)} s (${(30_000 / r.tookMs).toFixed(1)}x real time), ${(r.film.size / 1e6).toFixed(1)} MB`;
    });
    await page.close();
  }
} finally {
  await browser.close();
  await server.close();
}
console.log(`${passed} checks passed, ${failed} failed. Files: ${OUT}`);
process.exit(failed ? 1 : 0);
