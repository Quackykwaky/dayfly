// First launch, permissions and the phone's own camera.
import { adb, sh, shot, sleep, log, connect, allowAll, PKG } from './lib.mjs';
sh('pm', 'clear', PKG); await sleep(1500); sh('am', 'start', '-n', PKG + '/.MainActivity');
let code = 0; const a = await connect();
try {
  await a.waitFor('onboard-next');
  for (let i = 0; i < 6 && await a.has('onboard-next'); i++) {
    if (await a.has('onboard-name')) { await a.tap('onboard-name'); await sleep(900); sh('input', 'text', 'Sam'); shot('live-name'); sh('input', 'keyevent', '66'); await sleep(700); if (!await a.has('onboard-name')) continue; }
    await a.tap('onboard-next'); await sleep(700);
  }
  log('onboarded'); if (await a.has('camera-allow')) { shot('live-ask'); await a.tap('camera-allow'); }
  log('dialogs answered:', await allowAll()); await a.waitFor('shutter'); await sleep(2500); shot('live-camera');
  await a.tap('shutter'); await a.waitFor('.df-shutter[data-state=recording]', 15000); log('recording'); await sleep(1200); shot('live-recording');
  await a.waitFor('keep', 15000); await sleep(600); shot('live-preview'); await a.tap('keep'); await sleep(2000); shot('live-kept');
  await sleep(1500); log('reminder dialog:', await allowAll()); log('alarm set:', /app\.dayfly/.test(sh('dumpsys', 'alarm')));
  log('left:', await a.ev(`document.querySelector('.df-shutter')?.innerText`));
} catch (e) { code = 1; log('FAIL', e.message); shot('live-fail'); }
a.close(); process.exit(code);
