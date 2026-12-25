// Drives the installed Android app on a running emulator: real taps through adb, state read over the WebView's debug socket.
// Needs a DEBUG=1 build (see android/build.sh).
import { execFileSync } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
export const ADB = join(process.env.ANDROID_HOME ?? join(process.env.LOCALAPPDATA, 'Android/Sdk'), 'platform-tools', process.platform === 'win32' ? 'adb.exe' : 'adb');
export const OUT = join(tmpdir(), 'dayfly-android'); mkdirSync(OUT, { recursive: true });
export const PKG = 'app.dayfly';
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const adb = (...a) => execFileSync(ADB, ['-e', ...a], { maxBuffer: 2e8, timeout: 30000 });
export const sh = (...a) => adb('shell', ...a).toString();
export const shot = (n) => { const f = join(OUT, n + '.png'); writeFileSync(f, adb('exec-out', 'screencap', '-p')); return f; };
const t0 = Date.now();
export const log = (...a) => console.log(((Date.now() - t0) / 1000).toFixed(1).padStart(6), ...a);
/** The app may still be restarting, so keep trying until it answers. */
export async function connect() {
  for (let i = 0; i < 6; i++) { const a = await tryConnect().catch(() => null); if (a && (await a.ev('1').catch(() => 0)) === 1) return a; a?.close(); await sleep(1000); }
  throw new Error('The app does not answer');
}
async function tryConnect() {
  let t;
  for (let i = 0; i < 50 && !t; i++) {
    try {
      adb('forward', 'tcp:9333', `localabstract:webview_devtools_remote_${sh('pidof', PKG).trim()}`);
      t = (await Promise.race([fetch('http://127.0.0.1:9333/json').then((r) => r.json()), sleep(3000).then(() => { throw new Error('slow'); })])).find((x) => x.type === 'page' && x.url.includes('appassets'));
    } catch { /* still starting */ }
    if (!t) await sleep(400);
  }
  if (!t) throw new Error('No WebView to talk to');
  const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((r, j) => { ws.onopen = r; ws.onerror = ws.onclose = j; setTimeout(j, 5000); });
  let id = 0; const wait = new Map();
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data);
    if (d.id) { wait.get(d.id)?.(d); wait.delete(d.id); }
    else if (d.method === 'Runtime.exceptionThrown') log('PAGE ERROR', d.params.exceptionDetails.exception?.description?.slice(0, 300));
    else if (d.method === 'Runtime.consoleAPICalled' && d.params.type === 'error') log('CONSOLE', d.params.args.map((a) => a.value ?? a.description).join(' ').slice(0, 300));
  };
  ws.onclose = () => { for (const r of wait.values()) r({ closed: true }); wait.clear(); };
  const send = (method, params = {}) => new Promise((r) => { if (ws.readyState !== 1) return r({ closed: true }); const i = ++id; const t = setTimeout(() => { wait.delete(i); r({ closed: true }); }, method === 'Runtime.enable' ? 4000 : 60000); wait.set(i, (d) => { clearTimeout(t); r(d); }); ws.send(JSON.stringify({ id: i, method, params })); });
  await send('Runtime.enable');
  const ev = async (expression) => { const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description); return r.result?.result?.value; };
  const q = (s) => JSON.stringify(s.startsWith('.') || s.startsWith('[') ? s : `[data-testid="${s}"]`);
  const has = (s) => ev(`!!document.querySelector(${q(s)})`);
  const waitFor = async (s, ms = 15000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await has(s)) return; await sleep(150); } throw new Error('Timed out waiting for ' + s); };
  /** A real finger tap on the element. The web view starts below the status bar. */
  const tap = async (s) => {
    await waitFor(s);
    const r = await ev(`(()=>{let e=document.querySelector(${q(s)});while(!e.getBoundingClientRect().width&&e.firstElementChild)e=e.firstElementChild;e.scrollIntoView({block:'nearest'});const r=e.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2,d:devicePixelRatio,h:innerHeight}})()`);
    sh('input', 'tap', String(Math.round(r.x * r.d)), String(Math.round(r.y * r.d + inset())));
  };
  return { ev, has, waitFor, tap, close: () => ws.close() };
}
/** Height above the web view: the taller of the status bar and the camera cutout. */
let top; const inset = () => top ??= Math.max(0, ...[...sh('dumpsys', 'window').matchAll(/type=(?:statusBars|displayCutout) frame=\[0,0\]\[\d+,(\d+)\]/g)].map((m) => +m[1]));
/** Answers Android's own permission dialogs until none is left. Returns what was asked. */
export async function allowAll(firstWaitMs = 6000) {
  const asked = new Set(), open = () => /mCurrentFocus=.*permissioncontroller/.test(sh('dumpsys', 'window'));
  const end = Date.now() + firstWaitMs; while (!open() && Date.now() < end) await sleep(300);
  for (let i = 0; i < 12; i++) {
    await sleep(900);
    if (!open()) { await sleep(900); if (!open()) break; }
    let x = ''; try { sh('uiautomator', 'dump', '/sdcard/u.xml'); x = sh('cat', '/sdcard/u.xml'); } catch { continue; }
    const b = x.match(/text="(While using the app|Allow)"[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/);
    if (!b) continue;
    const what = x.match(/text="(Allow [^"]{10,})"/)?.[1]; if (what) asked.add(what);
    sh('input', 'tap', String((+b[2] + +b[4]) >> 1), String((+b[3] + +b[5]) >> 1));
  }
  return [...asked];
}
