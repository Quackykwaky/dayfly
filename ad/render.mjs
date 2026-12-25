// Dayfly film renderer.
//   node ad/render.mjs                         full film  -> ad/dayfly-film.mp4 (1080p30)
//   node ad/render.mjs --draft                 half size, 15 fps -> ad/draft.mp4
//   node ad/render.mjs --stills 0,16,88        stills -> ad/frames/stills
//   options: --from 0 --to 840  --workers 2  --keep (reuse finished frames)  --out file.mp4
import { chromium } from 'playwright-core'; import ff from 'ffmpeg-static'; import { spawnSync, spawn } from 'node:child_process'; import fs from 'node:fs'; import { fileURLToPath } from 'node:url';
const A = process.argv.slice(2), has = k => A.includes('--' + k), opt = (k, d) => has(k) ? A[A.indexOf('--' + k) + 1] : d;
const dir = fileURLToPath(new URL('.', import.meta.url)).replaceAll('\\', '/'), TL = JSON.parse(fs.readFileSync(dir + 'timeline.json', 'utf8'));
const draft = has('draft'), step = draft ? 2 : 1, scale = draft ? .5 : 1, from = +opt('from', 0), to = +opt('to', TL.frames), out = `${dir}frames/${draft ? 'draft' : 'out'}/`, name = f => String(f).padStart(4, '0');
async function open() {
  const b = await chromium.launch({ channel: 'chrome', args: ['--allow-file-access-from-files', '--force-color-profile=srgb', '--disable-lcd-text'] }), p = await b.newPage({ viewport: { width: 1920 * scale, height: 1080 * scale } });
  p.on('pageerror', e => { console.error('page error', e.message); process.exit(1); }); const S = Object.fromEntries(['coffee', 'cafe'].map(n => [n, JSON.parse(fs.readFileSync(`${dir}screens/${n}/times.json`, 'utf8'))])); await p.addInitScript(([t, s]) => { window.TL = t; window.SCREENS = s; }, [TL, S]); await p.goto('file:///' + dir + 'film/index.html'); await p.evaluate(() => window.ready);
  await p.evaluate(s => { document.getElementById('stage').style.transform = s === 1 ? '' : `scale(${s})`; }, scale); return [b, p];
}
if (has('stills')) {
  const [b, p] = await open(); fs.rmSync(dir + 'frames/stills', { recursive: true, force: true }); fs.mkdirSync(dir + 'frames/stills', { recursive: true });
  for (const f of opt('stills').split(',').map(Number)) { await p.evaluate(f => window.frame(f), f); await p.screenshot({ path: `${dir}frames/stills/${name(f)}.jpg`, type: 'jpeg', quality: 94 }); } await b.close();
} else if (has('worker')) {
  const [b, p] = await open(), cdp = await p.context().newCDPSession(p);
  for (let f = from; f < to; f += step) {
    const file = `${out}${name(f)}`; if (has('keep') && (fs.existsSync(file + '.jpg') || fs.existsSync(file + '.done'))) continue;
    const n = draft ? 1 : await p.evaluate(f => window.samples(f), f);
    for (let s = 0; s < n; s++) { await p.evaluate(f => window.frame(f), f + (n > 1 ? (s / n - .5) * .55 : 0));
      const { data } = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: draft ? 90 : 97 }); fs.writeFileSync(n > 1 ? `${file}_${s}.sub` : `${file}.jpg`, Buffer.from(data, 'base64')); }
    if (n > 1) fs.writeFileSync(file + '.done', '');
  } await b.close();
} else {
  const t0 = Date.now(), n = +opt('workers', 2); fs.mkdirSync(out, { recursive: true }); if (!has('keep')) for (const f of fs.readdirSync(out)) fs.unlinkSync(out + f);
  const size = Math.ceil((to - from) / n / step) * step, jobs = Array.from({ length: n }, (_, i) => [from + i * size, Math.min(to, from + (i + 1) * size)]);
  const codes = await Promise.all(jobs.map(([a, z]) => new Promise(r => spawn(process.execPath, [fileURLToPath(import.meta.url), '--worker', '--from', a, '--to', z, ...(draft ? ['--draft'] : []), ...(has('keep') ? ['--keep'] : [])], { stdio: 'inherit' }).on('exit', r))));
  if (codes.some(Boolean)) { console.error('a worker failed: run again with --keep to continue'); process.exit(1); }
  if (!draft && spawnSync('python', [dir + 'average.py', out], { stdio: 'inherit' }).status) process.exit(1);
  const file = opt('out', draft ? dir + 'draft.mp4' : dir + 'dayfly-film.mp4'), list = out + 'list.txt', fr = [], fps = TL.fps / step; for (let f = from; f < to; f += step) fr.push(`file '${out}${name(f)}.jpg'\nduration ${1 / fps}`); fs.writeFileSync(list, fr.join('\n'));
  const r = spawnSync(ff, ['-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', list, '-ss', String(from / TL.fps), '-i', dir + 'audio/master.wav', '-map', '0:v', '-map', '1:a', '-vf', `scale=in_range=pc:out_range=tv:in_color_matrix=bt601:out_color_matrix=bt709:flags=lanczos+accurate_rnd,format=yuv420p,noise=c0s=2:c0f=t,setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709`, '-r', String(fps), '-c:v', 'libx264', '-preset', draft ? 'fast' : 'slow', '-crf', draft ? '21' : '16', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', '-c:a', 'aac', '-b:a', '320k', '-t', String((to - from) / TL.fps), '-movflags', '+faststart', file], { stdio: 'inherit' });
  if (r.status) process.exit(1); console.log(`${file} in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
}
