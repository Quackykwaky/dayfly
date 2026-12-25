// The simulated day inside the Android app: capture, review, film, save to the phone's gallery, share, back button.
// node tests/android/sim.mjs capture | film
import { sh, adb, shot, sleep, log, connect, OUT, PKG } from './lib.mjs';
import { writeFileSync } from 'node:fs'; import { join } from 'node:path';
const part = process.argv[2] ?? 'capture'; let code = 0;
if (part === 'capture') { sh('am', 'force-stop', PKG); await sleep(1500); sh('am', 'start', '-n', PKG + '/.MainActivity'); }
let a = await connect();
try {
  if (part === 'capture') {
    await a.ev(`location.href='index.html?sim=1'`); await sleep(2500); a.close(); a = await connect();
    await a.waitFor('sim-bar', 20000); if (await a.ev(`!!__dayfly.store.get().clips[__dayfly.store.get().today]?.length`)) { await a.tap('sim-tomorrow'); await sleep(1500); } await a.waitFor('shutter'); await a.ev(`__dayfly.store.updateSettings({countdownSec:0})`); await sleep(1500);
    for (let k = 0; k < 4; k++) {
      if (k) { await a.tap('sim-next'); await sleep(1500); }
      const t = Date.now(); await a.tap('shutter'); await a.waitFor('.df-shutter[data-state=recording]', 15000); log('clip', k + 1, 'recording after', Date.now() - t, 'ms');
      if (k === 1) { await sleep(1500); shot('sim-rec'); }
      await a.waitFor('keep', 20000); await a.tap('keep'); await sleep(1300);
      log('  left', await a.ev(`document.querySelector('.df-shutter')?.innerText`)); if (k === 1) shot('sim-kept');
    }
  } else {
    if (await a.ev(`!__dayfly.store.get().days[__dayfly.store.get().today]?.film`)) {
      if (await a.ev(`!document.querySelector('[data-testid=sim-evening]').disabled`)) await a.tap('sim-evening');
      await a.ev(`location.hash='#/today'`); await sleep(1500); shot('film-today');
      await a.tap('finish-day'); await sleep(1500); shot('film-review'); await a.tap('make-film'); await sleep(900);
      const t = Date.now(); await a.tap('confirm-make'); await sleep(2500); shot('film-making'); await a.waitFor('screen-film', 60000); log('film made in', Date.now() - t, 'ms');
    }
    await sleep(1500); shot('film-done');
    log('film', await a.ev(`(()=>{const s=__dayfly.store.get(),f=s.days[s.today].film;return JSON.stringify({mime:f.mime,w:f.width,h:f.height,ms:f.durationMs,size:f.blob.size})})()`));
    await a.tap('film-save'); await sleep(3000); shot('film-saved');
    const q = sh('content', 'query', '--uri', 'content://media/external/video/media', '--projection', '_display_name:_size:relative_path:_data'); log('gallery:', q.trim());
    const f = q.match(/_data=(\S+Dayfly\S*\.(?:mp4|webm))/)?.[1]; if (f) { writeFileSync(join(OUT, 'saved.mp4'), adb('exec-out', 'cat', f)); }
    await a.tap('film-share'); await sleep(3500); shot('film-share'); log('front window:', sh('dumpsys', 'window').match(/mCurrentFocus=.*/)?.[0]);
    sh('input', 'keyevent', '4'); await sleep(1200); const h = await a.ev('location.hash'); sh('input', 'keyevent', '4'); await sleep(1200); log('back button:', h, '->', await a.ev('location.hash'));
  }
} catch (e) { code = 1; log('FAIL', e.message); shot(part + '-fail'); }
a.close(); process.exit(code);
