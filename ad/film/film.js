/* Dayfly launch film. frame(f) paints one frame from its number alone: no clocks, no state between frames. */
'use strict';
const TL = window.TL, FPB = TL.framesPerBeat, SEC = FPB / TL.fps, $ = id => document.getElementById(id), W = 1920, H = 1080;
const back = $('back').getContext('2d'), front = $('front').getContext('2d'), HOUR = TL.hours, CAP = TL.captures;
const INK = '#101514', GREY = '#b7c0bd', PATHS = {
  L: 'M36.04 26.78A6.2 6.2 0 0 1 33.08 37.1L12.2 42.3A6.2 6.2 0 0 1 4.74 34.58L10.67 13.89A6.2 6.2 0 0 1 21.09 11.29Z',
  R: 'M27.96 26.78A6.2 6.2 0 0 0 30.92 37.1L51.8 42.3A6.2 6.2 0 0 0 59.26 34.58L53.33 13.89A6.2 6.2 0 0 0 42.91 11.29Z',
  B: 'M29.8 24.2a2.2 2.2 0 0 1 4.4 0L33 56a1 1 0 0 1-2 0Z' }, P = Object.fromEntries(Object.entries(PATHS).map(([k, v]) => [k, new Path2D(v)]));
// ---------- maths
const cl = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), mix = (a, b, t) => a + (b - a) * t, seg = (x, a, b) => cl((x - a) / (b - a));
const out = t => 1 - (1 - t) ** 4, inn = t => t ** 3, io = t => t < .5 ? 8 * t ** 4 : 1 - 8 * (1 - t) ** 4;
const spring = (t, w = 9, z = .62) => t <= 0 ? 0 : 1 - Math.exp(-z * w * t) * (Math.cos(w * Math.sqrt(1 - z * z) * t) + z / Math.sqrt(1 - z * z) * Math.sin(w * Math.sqrt(1 - z * z) * t));
const rnd = i => { const s = Math.sin(i * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const lerpC = (a, b, t) => { const A = hex(a), B = hex(b); return '#' + A.map((v, i) => Math.round(mix(v, B[i], cl(t))).toString(16).padStart(2, '0')).join(''); };
const TICK = []; for (const c of CAP) for (let k = 0; k < c.ticks; k++) TICK.push({ c, k, col: HOUR[c.hour], paint: c.paint[k] });
const painted = b => TICK.filter(t => b >= t.paint).length;
// ---------- footage
const cache = new Map(); let missing = [];
function img(clip, t) {
  const n = cl(Math.round(t * 30) + 1, 1, 268), k = `${clip}/${String(n).padStart(4, '0')}`, e = cache.get(k);
  if (e) { cache.delete(k); cache.set(k, e); return e; } if (!missing.includes(k)) missing.push(k); return null;
}
const load = k => new Promise((res, rej) => { const i = new Image(); i.onload = () => i.decode().then(() => { cache.set(k, i); while (cache.size > 18) cache.delete(cache.keys().next().value); res(); }, rej); i.onerror = () => rej(new Error('missing footage ' + k)); i.src = k.startsWith('screens/') ? '../' + k : `../frames/src/${k}.jpg`; });
const FOCUS = { 236: .47, 1552: .47, 43249: .55, 34388: .2, 52497: .56, 42583: .3, 4640: .52, 4823: .5 };
function cover(g, im, x, y, w, h, fx = .5, z = 1) {
  if (!im) return; const s = Math.max(w / 1920, h / 1080) * z, sw = w / s, sh = h / s;
  g.drawImage(im, cl(fx * 1920 - sw / 2, 0, 1920 - sw), (1080 - sh) / 2, sw, sh, x, y, w, h);
}
// ---------- drawing helpers
function pill(g, x, y, w, h, r, col, a = 1) { if (a <= 0 || w <= 0 || h <= 0) return; g.globalAlpha = a; g.fillStyle = col; g.beginPath(); g.roundRect(x, y, w, h, Math.min(r, w / 2, h / 2)); g.fill(); g.globalAlpha = 1; }
function tickLine(g, x0, y0, x1, y1, w, col, a = 1) { if (a <= 0) return; g.globalAlpha = a; g.strokeStyle = col; g.lineWidth = w; g.lineCap = 'round'; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); g.globalAlpha = 1; }
function font(g, px, w = 600, ls = -.04) { g.font = `${w} ${px}px Geist`; g.letterSpacing = `${px * ls}px`; }
function words(g, text, x, y, px, t, tOut, { align = 'center', col = INK, w = 600, gap = .11, lh = 1.08 } = {}) {   // t, tOut in beats since entry / exit
  font(g, px, w); g.textAlign = 'left'; g.textBaseline = 'alphabetic'; let n = 0;
  text.split('\n').forEach((line, li) => {
    const ws = line.split(' '), sp = g.measureText(' ').width, tot = g.measureText(line).width; let X = align === 'center' ? x - tot / 2 : x;
    for (const q of ws) {
      const p = out(seg(t - n * gap, 0, .8)), o = inn(seg(tOut - n * .04, 0, .4)); n++;
      if (p > 0 && o < 1) { const bl = (1 - p) * 14 + o * 12; g.filter = bl > .3 ? `blur(${bl.toFixed(2)}px)` : 'none'; g.globalAlpha = cl(p * 1.4) * (1 - o); g.fillStyle = col; g.fillText(q, X, y + li * px * lh + (1 - p) * px * .45 - o * px * .3); }
      X += g.measureText(q).width + sp;
    }
  }); g.filter = 'none'; g.globalAlpha = 1;
}
function label(g, s, x, y, px, col, a, align) { font(g, px, 600, -.02); g.textAlign = align; g.textBaseline = 'middle'; g.fillStyle = col; g.globalAlpha = a; g.fillText(s, x, y); g.globalAlpha = 1; }
const mins = s => { const [h, m] = s.split(':').map(Number); return h * 60 + m; };
function rollClock(g, m, x, y, px, col, blur, a = 1) {        // odometer with fixed-width figures
  if (a <= 0) return; font(g, px, 600, 0); const cw = g.measureText('0').width * .965, co = px * .27, X0 = x - (4 * cw + co) / 2;
  const hh = Math.floor(m / 60 + 1e-6), mm = m - hh * 60, late = v => cl((v - .9) / .1);
  const last = Math.floor(mm % 10 + 1e-6), roll = blur > .02 ? mm % 10 - last : 0, tens = Math.floor(mm / 10 + 1e-6), T = blur > .02 ? late((mm / 10) % 1) : 0, Hc = T * (tens === 5 ? 1 : 0);
  const pos = [Math.floor(hh / 10) + (hh % 10 === 9 ? Hc : 0), hh % 10 + Hc, tens + T, last + roll], mod = [3, 10, 6, 10];
  g.save(); g.beginPath(); g.rect(x - 1000, y - px * .84, 2000, px * .98); g.clip(); g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.fillStyle = col;
  pos.forEach((p, i) => { const cx = X0 + cw * (i + .5) + (i > 1 ? co : 0), n = Math.floor(p), r = p - n, reps = i === 3 && blur > .2 ? 11 : 1;
    g.filter = reps > 1 ? `blur(${(9 * blur).toFixed(1)}px)` : 'none'; for (let q = 0; q < reps; q++) { const v = n + (q > 5 ? 1 : 0), off = reps > 1 ? (q / 10 - .5) * px * .55 * blur : 0; g.globalAlpha = a * (reps > 1 ? .13 : 1);
      g.fillText(v % mod[i], cx, y - r * px + off); if (r > 0) g.fillText((v + 1) % mod[i], cx, y + (1 - r) * px + off); } g.filter = 'none'; });
  g.globalAlpha = a; g.fillText(':', X0 + 2 * cw + co / 2, y - px * .06); g.restore(); g.globalAlpha = 1;
}
// 30 ticks along a line that bends into a ring. bend 0 = line, 1 = closed ring, tick 0 at the top, clockwise
function bent(i, bend, cx, cy, spacing, R, rot) {
  if (bend < .002) return { x: cx + (i - 14.5) * spacing, y: cy, a: 0 };
  const L = mix(30 * spacing, 2 * Math.PI * R, bend), rho = L / (2 * Math.PI * bend), th = bend * 2 * Math.PI * (i - 14.5) / 30;
  const dx = Math.sin(th) * rho, dy = mix(0, -R, bend) + rho - Math.cos(th) * rho, ca = Math.cos(rot), sa = Math.sin(rot);
  return { x: cx + dx * ca - dy * sa, y: cy + dx * sa + dy * ca, a: th + rot };
}
function bentTick(g, p, l, w, bend, col, a = 1) { const ux = Math.sin(p.a), uy = -Math.cos(p.a), o = -(1 - bend) * l / 2; tickLine(g, p.x + ux * o, p.y + uy * o, p.x + ux * (o + l), p.y + uy * (o + l), w, col, a); }
const pop = (b, t0) => b < t0 ? 0 : spring((b - t0) * SEC + .02, 15, .45);
const HUD = { sp: 36, h: 92, w: 14, px: 60, y: 950 };
// the budget: thirty ticks, always in the same place
function hud(g, b, y, a, onFilm, time, { cx = W / 2, sp = HUD.sp, h = HUD.h, w = HUD.w, played = null, side = true } = {}) {
  if (a <= 0) return; const base = onFilm ? '#ffffff' : GREY, col = onFilm ? '#ffffff' : INK, n = played ?? painted(b);
  g.save(); if (onFilm) { g.shadowColor = 'rgba(0,0,0,.45)'; g.shadowBlur = 16; }
  for (let i = 0; i < 30; i++) { const T = TICK[i], p = played === null ? pop(b, T.paint) : i < played ? 1 : 0, x = cx + (i - 14.5) * sp;
    if (p <= .5) tickLine(g, x, y - h * .3, x, y + h * .3, w * .55, base, a * (onFilm ? .7 : .9)); if (p > 0) tickLine(g, x, y - h / 2 * p, x, y + h / 2 * p, w * Math.min(1.25, p), T.col, a); }
  if (side) { if (time) label(g, time, cx - 15 * sp - 24, y + 2, HUD.px, col, a, 'right'); label(g, `${n} of 30`, cx + 15 * sp + 24, y + 2, HUD.px, col, a, 'left'); }
  g.restore(); g.globalAlpha = 1;
}
// ---------- phone
for (let i = 0; i < 13; i++) { const e = document.createElement('i'); e.style.transform = `translateZ(${-i * 4 - 1}px)`; if (i) e.style.filter = `brightness(${i === 12 ? .9 : .84})`; $('walls').appendChild(e); }
$('nlogo').innerHTML = `<g transform="translate(8 8) scale(.75)"><path fill="#FFC531" d="${PATHS.L}"/><path fill="#2FBFEF" d="${PATHS.R}"/><clipPath id="nl"><path d="${PATHS.L}"/></clipPath><path fill="#8BD450" clip-path="url(#nl)" d="${PATHS.R}"/><path fill="#101514" d="${PATHS.B}"/></g>`;
function phone(o) {      // o: x y s rx ry rz screen
  const v = o ? 'visible' : 'hidden'; $('phone').style.visibility = $('shadow').style.visibility = v; if (!o) return;
  $('phone').style.transform = `translate3d(${o.x}px,${o.y}px,0) rotateX(${o.rx || 0}deg) rotateY(${o.ry || 0}deg) rotateZ(${o.rz || 0}deg) scale(${o.s})`;
  $('shadow').style.transform = `translate3d(${o.x - (o.ry || 0) * 2.4}px,${o.y + 90 * o.s}px,-160px) rotateY(${o.ry || 0}deg) rotateZ(${o.rz || 0}deg) scale(${o.s * .97})`; $('shadow').style.opacity = o.shadow ?? .8;
  const g = cl(50 + (o.ry || 0) * 2.2 + (o.rx || 0), -40, 140); $('glare').style.background = `linear-gradient(112deg,transparent ${g - 26}%,rgba(255,255,255,.13) ${g - 9}%,rgba(255,255,255,.05) ${g + 5}%,transparent ${g + 6}%)`;
}
const SH = { box: 134, R: 50.6, idle: 6.2, len: 11.9, w: 3, W: 4.87 };       // the app's Shutter at size 84
const show = (id, on) => { $(id).style.display = on ? '' : 'none'; };
// what the phone shows: a real capture of the app. o: file, time, dark, clip + t (footage laid under the finder), touch [x, y, p]
let shotKey = null;
function app(o) {
  const k = 'screens/' + o.file, e = cache.get(k); if (!e) missing.push(k); else { cache.delete(k); cache.set(k, e); if ($('shot').getAttribute('src') !== e.getAttribute('src')) $('shot').src = e.getAttribute('src'); } shotKey = k;
  $('shot').style.mixBlendMode = o.clip ? 'screen' : 'normal'; $('shot').style.filter = o.lift ? `brightness(${o.lift})` : 'none'; show('under', !!o.clip);
  if (o.clip) { const g = $('under').getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, 780, 1688); g.save(); g.beginPath(); g.roundRect(16, 88, 748, 1292, 60); g.clip(); cover(g, img(o.clip, o.t), 16, 88, 748, 1292, FOCUS[o.clip], 1.02);
    const q = g.createLinearGradient(0, 88, 0, 330); q.addColorStop(0, 'rgba(11,14,13,.5)'); q.addColorStop(1, 'rgba(11,14,13,0)'); g.fillStyle = q; g.fillRect(16, 88, 748, 242); if (o.shade) { g.fillStyle = `rgba(11,14,13,${o.shade})`; g.fillRect(16, 88, 748, 1292); } g.restore(); }
  $('stime').textContent = o.time; $('st').style.color = o.dark ? '#fff' : INK;
  show('touch', !!o.touch); if (o.touch) { const [x, y, p] = o.touch, s = Math.sin(Math.PI * p); $('touch').style.left = x + 'px'; $('touch').style.top = y + 'px'; $('touch').style.opacity = cl(s * 1.6); $('touch').style.transform = `scale(${mix(1.5, .8, s)})`; }
  show('fly', !!o.fly); if (o.fly) { const g = $('fly').getContext('2d'), p = io(o.fly.p), x = mix(0, 80, p), y = mix(0, 1478, p) - Math.sin(Math.PI * p) * 90, w = mix(780, 112, p), h = mix(1688, 112, p); g.clearRect(0, 0, 780, 1688); g.save(); g.shadowColor = 'rgba(16,21,20,.35)'; g.shadowBlur = 40 * Math.sin(Math.PI * p); g.fillStyle = '#000'; g.beginPath(); g.roundRect(x, y, w, h, mix(100, 36, p)); g.fill(); g.clip(); g.shadowBlur = 0; cover(g, img(o.fly.clip, o.fly.t), x, y, w, h, FOCUS[o.fly.clip], 1.02); g.restore(); }
  show('note', !!o.note); if (o.note) $('note').style.transform = `translateY(${mix(-330, 0, o.note)}px)`;
}
const castFile = (name, sec) => { const T = window.SCREENS[name].t; let i = 0; T.forEach((t, k) => { if (t <= sec && (T[i] > sec || t >= T[i])) i = k; }); return `${name}/r${String(i + 1).padStart(4, '0')}.jpg`; };
const along = (map, b) => { let v = map[0][1]; for (let i = 1; i < map.length; i++) if (b >= map[i - 1][0]) v = mix(map[i - 1][1], map[i][1], seg(b, map[i - 1][0], map[i][0])); return v; };
const rectOf = id => { const k = 1920 / $('stage').getBoundingClientRect().width, r = $(id).getBoundingClientRect(); return { x: (r.left + r.width / 2) * k, y: (r.top + r.height / 2) * k, w: Math.max(r.width, r.height) * k }; };
// ---------- scenes
function wash(col, a) { if (a <= 0) return; const g = back.createRadialGradient(960, 1250, 100, 960, 1100, 1500); g.addColorStop(0, col); g.addColorStop(1, '#ffffff'); back.globalAlpha = a; back.fillStyle = g; back.fillRect(0, 0, W, H); back.globalAlpha = 1; }
const FIELD = []; for (let r = 0; r < 64; r++) for (let c = -46; c <= 46; c++) { const i = r * 200 + c + 50; FIELD.push({ x: (c + rnd(i) * 1.6) * 92, z: r * 74 + (rnd(i + .5) - .5) * 40, h: 60 + rnd(i + .2) * 34, d: rnd(i + .8) }); }
const LINE = { y: 640, sp: 46, h: 132, w: 11 };
const sinus = t => .5 - .5 * Math.cos(Math.PI * t);
function sField(b) {
  const fl = seg(b, .5, 4.7), travel = 260 * b + 9500 * fl ** 2.3, D = 64 * 74, camY = mix(150, 560, sinus(fl)), f = mix(1050, 760, fl), hor = mix(480, 375, sinus(fl)), roll = Math.sin(fl * Math.PI * 1.5) * .035;      // low over the field, then up and away, faster and faster
  back.save(); back.translate(960, 540); back.rotate(roll); back.scale(1.06, 1.06); back.translate(-960, -540);
  for (const t of FIELD) {
    const z = ((t.z - travel) % D + D) % D + 90, s = f / z, x = W / 2 + t.x * s, y = hor + camY * s; if (x < -60 || x > W + 60 || y > H + 700) continue;
    const birth = b < 2.6 ? cl(spring((b * 1.05 - .35 - Math.hypot(t.x / 3200, (z - 700) / 5200) * 1.9) * .9, 9, .6), 0, 1.3) : 1, die = 1 - inn(seg(b, 4.35 + t.d * .3, 4.72 + t.d * .3)), h = t.h * s * birth * die;
    if (h < .5) continue; const fog = cl(1.15 - z / D) ** 1.25 * cl((z - 90) / 160); tickLine(back, x, y, x, y - h, Math.max(.8, 6.4 * s), INK, fog * .62);
  } back.restore();
  if (b < 1.9) { const p = 1 - seg(b, 1.2, 1.9), s = spring(b * .6 + .05, 14, .4); tickLine(back, 960, LINE.y + 66 * s, 960, LINE.y - 66 * s, LINE.w, INK, p); }
  words(front, TL.text[0].text, 960, 268, 118, b - TL.text[0].from, b - 4.3);
}
const ringRot = Math.PI * 174 / 180, COF = CAP[0];
const K = TL.keep;
function cofApp(b) {
  const m = window.SCREENS.coffee.marks, rec = TL.countdown, map = [[7, -.3], [rec[0] - .15, 0], [rec[0], .43], [rec[1] - .12, 1.2], [rec[1], 1.44], [rec[2] - .12, 2.2], [rec[2], 2.44], [COF.at - .08, 3], [COF.at, m.rec + .1], [K.record[1], m.stop], [K.preview, m.preview + .15], [K.tap, m.keep - .05], [K.tap + .05, m.keep + .18], [13.65, m.keep + .245], [13.75, m.keep + .295], [14, m.keep + .355], [14.25, m.keep + .425], [14.6, m.keep + .6]];
  const pre = b >= K.preview && b < K.tap + .05, t = 1 + (b - 7) * SEC;
  return { file: castFile('coffee', pre ? m.preview + .3 + (b - K.preview) * SEC : b >= 14.6 ? m.keep + .2 : along(map, b)), time: '07:12', dark: b >= K.preview && b < 13.5, ...(pre ? { lift: 1.25 } : { clip: COF.clip, t, shade: .28 * seg(b, 7.9, 8.2) * (1 - seg(b, 10.7, 11)) }),
    touch: b > 7.55 && b < 8.05 ? [390, 1518, seg(b, 7.55, 8.05)] : b > 12.95 && b < 13.5 ? [570, 1586, seg(b, 12.95, 13.5)] : null, fly: b >= K.tap + .05 && b < K.land ? { clip: COF.clip, t, p: seg(b, K.tap + .05, K.land) } : null };
}
function phoneIn(b) {
  if (b < 6.6) return null; const e = spring((b - 6.6) * SEC, 6.4, .82), push = io(seg(b, 10.2, 11.2)), leave = seg(b, 14.75, 15.7) ** 2.2, s = mix(.8, .93, push);
  return { x: 0, y: mix(1700, mix(-140, -238, push), e) + leave * 1700, s: s * (1 - leave * .25), rx: mix(38, mix(8, 10, push), e) + leave * 60, ry: mix(-14, mix(-7 + (b - 8) * 1.7, 5 - (b - 11) * 2.2, push), e), rz: mix(6, mix(1.5, -1.5, push), e) + leave * 9, shadow: .8 * (1 - leave) };
}
function sThirty(b) {   // thirty fly out of the field into a line, breathe, then curl into the shutter
  const bend = io(seg(b, 5.85, 7)), rot = ringRot * io(seg(b, 6, 7.3)), dive = io(seg(b, 6.5, 7.45)), pose = phoneIn(b);
  phone(phoneIn(7.6)); const rest = rectOf('shut'); phone(pose);       // the ring goes where the shutter will be; the phone comes up to meet it
  if (pose) app(cofApp(b)); const live = pose ? rectOf('shut') : rest, near = seg(b, 7.1, 7.5), r = { x: mix(rest.x, live.x, near), y: mix(rest.y, live.y, near), w: mix(rest.w, live.w, near) }, sc = r.w / SH.box, cx = mix(960, r.x, dive), cy = mix(mix(LINE.y, 560, bend), r.y, dive), R = mix(210, SH.R * sc, dive);
  for (let i = 0; i < 30; i++) {
    const h = (i * 7 % 30) / 30, a = out(seg(b, 4.3 + h * .4, 5 + h * .25)); if (a <= 0) continue;
    const p = bent(i, bend, cx, cy, LINE.sp, R, rot), wv = bend ? 1 : 1 + .16 * Math.sin(b * 5 - i * .45) * seg(b, 5.2, 5.5) * (1 - seg(b, 5.65, 5.85));
    p.x = mix(960 + (rnd(i) - .5) * 2600, p.x, a); p.y = mix(470 + rnd(i + 9) * 90, p.y, a);
    bentTick(front, p, mix(LINE.h * mix(1, .42, bend), SH.idle * sc, dive) * a * wv, mix(mix(LINE.w, 13, bend), SH.w * sc, dive), bend, lerpC(INK, GREY, seg(b, 7.2, 7.6)));
  }
  words(front, TL.text[1].text, 960, 420, 168, b - TL.text[1].from, b - 6.1);
}
function sPhone(b) {
  const lift = io(seg(b, 14.6, 15.5)); phone(phoneIn(b)); app(cofApp(b)); wash(HOUR.dawn, .42 * seg(b, 11, 12));
  if (b >= 14.6) {        // the three seconds kept lift off the ring and wait on the line as the phone drops away
    const q = phoneIn(14.6); phone(q); const r = rectOf('shut'), sc = r.w / SH.box; phone(phoneIn(b));
    stream(back, b, seg(b, 15.1, 15.9)); hud(front, b, HUD.y, seg(b, 15.45, 15.95), false, null); rollClock(front, mins('07:12'), 960, 430, 300, INK, 0, out(seg(b, 15.35, 15.95)));
    for (let i = 0; i < 3; i++) { const a = i * Math.PI / 15 * (1 - lift), R = (SH.R + SH.len / 2) * sc, l = mix(SH.len * sc, 119, lift) / 2, x = mix(r.x + Math.sin(a) * R, 960 + (i - 1) * STR.sp, lift), y = mix(r.y - Math.cos(a) * R, STR.y, lift);
      tickLine(front, x - Math.sin(a) * l, y + Math.cos(a) * l, x + Math.sin(a) * l, y - Math.cos(a) * l, mix(SH.W * sc, 13, lift), HOUR.dawn); }
  }
}
// ---------- the ride
const STR = { y: 655, sp: 46 }, GAP = 9200;
const move = j => [CAP[j - 1].end - .12, CAP[j].at + .12];           // travel window into capture j
function camX(b) { let x = 0; for (let j = 1; j < CAP.length; j++) { const [a, z] = move(j); x += GAP * io(seg(b, a, z)); } return x + GAP * .4 * inn(seg(b, 31.85, 33)); }
let tintAt = GREY;
const speed = b => (camX(b + .02) - camX(b - .02)) / .04 / FPB * .55;
function stream(g, b, a) {
  if (a <= 0) return; const x0 = camX(b), s = Math.abs(speed(b)), al = 1 / (1 + s / 90);
  for (let n = Math.floor((x0 - 1200 - s) / STR.sp); n <= (x0 + 1200 + s) / STR.sp; n++) {
    const j = cl(Math.round(n * STR.sp / GAP), 0, CAP.length - 1); if (Math.abs(n * STR.sp - j * GAP) < (CAP[j].ticks / 2 + .3) * STR.sp) continue;
    const q = cl((s - 12) / 130), w = 5 + s * 1.5, x = 960 + n * STR.sp - x0 - w / 2;                  // at speed each second becomes a fine streak of light
    if (q < 1) pill(g, x, STR.y - 26 - rnd(n) * 13, w, 52 + rnd(n) * 26, 3, GREY, a * (1 - q) * cl(al * 1.5));
    if (q > 0) for (let m = 0; m < 3; m++) { const h = 1.5 + 6 * rnd(n * 3 + m) ** 3, y = STR.y + (rnd(n * 3 + m + .5) + rnd(n * 3 + m + .2) - 1) * 125; pill(g, x + rnd(n + m * .37) * 90, y, w * (.5 + rnd(n + m)), h, h, m === 2 ? tintAt : '#8b9693', a * q * (.25 + .55 * rnd(n * 3 + m + .8))); } }
}
function slots(b, j) {       // a clip opens out of its own ticks, and closes back into them
  const c = CAP[j], N = c.ticks, open = spring((b - c.at + .12) * SEC, 11, .8), close = io(seg(b, c.end - .62, c.end - .06)), k = open * (1 - close), dx = 960 + j * GAP - camX(b), col = HOUR[c.hour], v = Math.abs(speed(b)), t = c.in + (b - c.at) * SEC;
  if (Math.abs(dx - 960) > 1500 + v) return 0;
  for (let i = 0; i < N; i++) {
    const o = i - (N - 1) / 2, w = mix(13, W / N + 1.2, k), h = mix(132, H + 60, k), x = dx + o * mix(STR.sp, W / N, k), y = mix(STR.y, 540, k), r = mix(7, 0, cl((k - .7) / .3)) + (k > .02 && k < .98 ? Math.sin(k * Math.PI) * 60 : 0);
    if (k < .02) { pill(front, x - w / 2 - v / 2, y - h / 2, w + v, h, 7, col, 1 / (1 + v / 40)); continue; }
    front.save(); front.beginPath(); front.roundRect(x - w / 2, y - h / 2, w, h, Math.max(0, Math.min(r, w / 2, h / 2))); front.clip();
    const z = mix(1.18, 1.03, cl(open)) + .007 * (b - c.at), im = img(c.clip, t + o * .22 * (1 - cl(k)));
    if (im) front.drawImage(im, 960 - 960 * z + (dx - 960) * .5 + (x - (dx + o * W / N)) * .55, 540 - 540 * z, W * z, H * z);
    const tint = cl(1 - (k - .05) / .55); if (tint > 0) { front.globalAlpha = tint; front.fillStyle = col; front.fillRect(x - w / 2, y - h / 2, w, h); } front.restore();
  } return k;
}
function sRide(b) {
  let j = 0; for (let i = 1; i < CAP.length; i++) if (b >= move(i)[0]) j = i; const c = CAP[j], [a, z] = j ? move(j) : [15, 16], prev = CAP[Math.max(0, j - 1)];
  tintAt = HOUR[c.hour]; wash(HOUR[c.hour], .42); stream(back, b, b > 19.9 && b < 22.8 ? 1 - seg(b, 19.9, 20.2) + seg(b, 22.6, 22.8) : 1); let k = 0;
  for (const i of j ? [j - 1, j] : [0]) if (i === 0 || i === 2) { const n = CAP[i].ticks, v = Math.abs(speed(b)), x = 960 + i * GAP - camX(b), al = i === 2 ? 0 : 1; if (Math.abs(x - 960) < 1500 + v) for (let q = 0; q < n; q++) pill(front, x + (q - (n - 1) / 2) * STR.sp - 6.5 - v / 2, STR.y - 66, 13 + v, 132, 7, HOUR[CAP[i].hour], al / (1 + v / 40)); } else k = Math.max(k, slots(b, i));
  const m = mix(mins(prev.time), mins(c.time), io(seg(b, a, z))), bl = Math.sin(Math.PI * seg(b, a, z)), hide = cl(k * 4), film = k > .93;
  if (j === 2 || (j === 3 && b < 22.95)) return sCafe(b, m, bl, j);
  rollClock(front, m, 960, 430 - hide * 60, 300, INK, bl, 1 - hide); if (film) { const g = front.createLinearGradient(0, 700, 0, H); g.addColorStop(0, 'rgba(11,14,13,0)'); g.addColorStop(1, 'rgba(11,14,13,.5)'); front.globalAlpha = cl((k - .93) / .06); front.fillStyle = g; front.fillRect(0, 700, W, 380); front.globalAlpha = 1; }
  hud(front, b, HUD.y, 1, film, film ? c.time : null, { side: film || k < .12 });
}
function sCafe(b, m, bl, j) {          // the budget, close up: phone right, thirty big ticks left
  const c = CAP[2], e = spring((b - 19.55) * SEC, 7.4, .78), o = inn(seg(b, 22.3, 22.85)), q = j === 2 ? out(seg(b, 19.6, 20.2)) : 1 - io(seg(b, 22.4, 22.9)), mk = window.SCREENS.cafe.marks;
  if (b > 19.52 && b < 22.9) { phone({ x: mix(1500, 545, e) - o * 2400, y: mix(300, 0, e), s: .585, rx: 5, ry: mix(-60, -22 + (b - 20) * 5, e) - o * 30, rz: mix(10, 2.5, e) });
    app({ file: castFile('cafe', along([[19.5, mk.rec - .1], [20, mk.rec + .12], [22.45, mk.rec + 4.95]], b)), time: '12:38', clip: c.clip, t: c.in + (b - c.at) * SEC }); }
  const cx = mix(960, 590, q); rollClock(front, m, cx, mix(400, 420, q), 290, INK, bl);
  hud(front, b, mix(950, 610, q), 1, false, null, { cx, sp: mix(HUD.sp, 32, q), h: mix(HUD.h, 150, q), w: mix(HUD.w, 15, q), side: false });
  label(front, `${painted(b)} of 30`, mix(960 + 15 * HUD.sp + 24, cx - 14.7 * 32, q), mix(951, 780, q), mix(HUD.px, 92, q), INK, Math.abs(q * 2 - 1) ** 2, 'left');
}
// ---------- evening
function dayPose(b) { const e = spring((b - 32.1) * SEC, 4.6, .8), o = inn(seg(b, 36, 36.9)), n = 1 - io(seg(b, 33.9, 35.2)); return { x: 430 + 130 * n, y: mix(1500, 265 * n, e) + o * 1500, s: .59 + .25 * n, rx: mix(30, 5, e) + o * 30, ry: mix(-40, -17 + (b - 33) * 3, e), rz: mix(8, 2, e) }; }
function sLived(b) {
  wash(HOUR.night, .4 * (1 - seg(b, 32, 34))); stream(back, b, 1 - seg(b, 32, 32.5)); phone(dayPose(b));
  const sc = io(seg(b, 33.95, 35.3)) * 60; app({ file: b < 33.2 ? 'today/noring.jpg' : `today/s${String(Math.round(sc)).padStart(2, '0')}.jpg`, time: '23:00', note: b > 32.9 ? spring((b - 32.95) * SEC, 9.5, .72) * (1 - io(seg(b, 34.2, 34.6))) : 0, touch: b > 35.2 && b < 35.8 ? [390, 1598, seg(b, 35.2, 35.8)] : null });
  if (b < 33.2) { const r = rectOf('dring'), p = io(seg(b, 32, 33.2)), bend = io(seg(b, 32, 33)), u = r.w / 600; for (let i = 0; i < 30; i++) bentTick(front, bent(i, bend, mix(960, r.x, p), mix(HUD.y, r.y, p), HUD.sp, mix(206, 226 * u, p), ringRot * bend), mix(HUD.h, 53 * u, p), mix(HUD.w, 21.7 * u, p), bend, TICK[i].col); }
  words(front, TL.text[2].text, 190, 520, 118, b - TL.text[2].from, b - TL.text[2].to, { align: 'left' });
}
const SP = 56, HS = 420;
function sStrip(b) {      // the button gives up its thirty ticks; they widen into frames and slide shut
  phone(dayPose(36)); const r = rectOf('cta'); if (b < 37) { phone(dayPose(b)); app({ file: 'today/s60.jpg', time: '23:00' }); } else phone(null);
  const p = io(seg(b, 36, 36.85)), grow = spring((b - 36.7) * SEC, 8, .72), zoom = io(seg(b, 39.05, 40.02));
  if (grow <= .001) { for (let i = 0; i < 30; i++) { const d = cl(p * 1.25 - Math.abs(i - 14.5) / 14.5 * .25), l = mix(20, 150, d) / 2, x = mix(r.x + (i - 14.5) * r.w / 40, 960 + (i - 14.5) * SP, d), y = mix(r.y, 540, d) - Math.sin(Math.PI * d) * 60; tickLine(front, x, y - l, x, y + l, mix(5, 14, d), TICK[i].col, seg(b, 36, 36.1)); } return; }
  const closed = i => i < 0 ? 0 : spring((b - TL.stripSnaps[i] + .1) * SEC, 22, .7), gaps = CAP.map((_, i) => 26 * (1 - closed(i)) * cl(grow)), xs = []; let tot = 0;
  CAP.forEach((c, i) => { xs.push(tot); tot += c.ticks * SP + (i < CAP.length - 1 ? gaps[i] : 0); });
  const w0 = 3 * SP, Z = Math.exp(Math.log(H / HS * 1.06) * zoom), left = 960 - tot / 2, fw = mix(1, W / (w0 * H / HS), zoom);      // dive until the first frame is the screen
  front.save(); front.translate(960, 540); front.scale(Z, Z); front.translate(-mix(960, left + w0 / 2, zoom ** .6), -540);
  CAP.forEach((c, i) => {
    const w = c.ticks * SP * (i ? 1 : fw), h = mix(150, HS, grow), x = left + xs[i] + (i ? 1 : -1) * (fw - 1) * w0 / 2, y = 540 - h / 2, f = seg(b, 36.95 + i * .07, 37.4 + i * .07), L = i === 0 || gaps[i - 1] > 3 ? 20 : 0, R = i === CAP.length - 1 || gaps[i] > 3 ? 20 : 0;
    if (f < 1) for (let k = 0; k < c.ticks; k++) { const tw = mix(14, SP + 1, cl(grow)); pill(front, x + k * SP + SP / 2 - tw / 2, y, tw, h, mix(7, 2, cl(grow)), HOUR[c.hour]); }
    if (f > 0) { const lift = Math.sin(Math.PI * seg(b, TL.stripSnaps[i] - .02, TL.stripSnaps[i] + .4)) * 9 * (1 - zoom); front.save(); front.beginPath(); front.roundRect(x, y - lift, w + (gaps[i] < 3 && i < CAP.length - 1 ? 1 : 0), h, [L, R, R, L]); front.clip(); front.globalAlpha = f;
      cover(front, img(c.clip, i ? c.in + 1 + (b - 36) * SEC : TL.filmCuts[0].in + (b - 40) * SEC), x, y - lift, w + 1, h, FOCUS[c.clip]); front.globalAlpha = f * (1 - zoom); front.fillStyle = HOUR[c.hour]; front.fillRect(x, y - lift + h - 10, w + 1, 10); front.restore(); }
  }); front.restore();
  const a = seg(b, 38.75, 39) * (1 - seg(b, 39.1, 39.4)); if (a > 0) { label(front, 'Thursday', 122, 540 + HS / 2 + 56, 40, INK, a, 'left'); label(front, '30 seconds', 1798, 540 + HS / 2 + 56, 40, INK, a, 'right'); }
}
function sFilm(b) {
  let i = 0; TL.filmCuts.forEach((c, k) => { if (b >= c.at) i = k; }); const c = TL.filmCuts[i], cp = CAP[i], z = 1.05 - .035 * out(seg(b, c.at, c.at + 1)), im = img(cp.clip, c.in + (b - c.at) * SEC);
  if (im) front.drawImage(im, 960 - 960 * z, 540 - 540 * z, W * z, H * z); const g = front.createLinearGradient(0, 700, 0, H); g.addColorStop(0, 'rgba(11,14,13,0)'); g.addColorStop(1, 'rgba(11,14,13,.62)'); front.fillStyle = g; front.fillRect(0, 700, W, 380);
  let done = 0; for (let k = 0; k < i; k++) done += CAP[k].ticks; const next = TL.filmCuts[i + 1]?.at ?? 44; hud(front, b, HUD.y, 1, true, cp.time, { played: done + Math.max(1, Math.ceil(cp.ticks * seg(b, c.at, next - .1))) });
}
// ---------- ticks to wings
function mark(g, cx, cy, s, flap, a) {
  g.save(); g.globalAlpha = a; g.translate(cx, cy); g.scale(s, s);
  g.save(); g.scale(flap, 1); g.translate(-32, -32); g.fillStyle = '#FFC531'; g.fill(P.L); g.fillStyle = '#2FBFEF'; g.fill(P.R); g.clip(P.L); g.fillStyle = '#8BD450'; g.fill(P.R); g.restore();
  g.translate(-32, -32); g.fillStyle = INK; g.fill(P.B); g.restore();
}
function sLogo(b) {
  const hit = TL.logoHit, im = b < 44.6 ? img(CAP.at(-1).clip, TL.filmCuts.at(-1).in + (b - TL.filmCuts.at(-1).at) * SEC) : null, split = out(seg(b, 44, 44.75)), fly = io(seg(b, 44.5, 45.95)), slide = io(seg(b, hit + .2, hit + 1.1)), cx = 960, cy = 500, s = 8.2;
  wash('#dfeae7', .8 * seg(b, 45, 47));
  if (b < hit) for (let i = 0; i < 30; i++) {
    const w = mix(64.6, 14, split), h = mix(1140, 150, io(seg(b, 44.12, 44.85))), x = 32 + i * 64, y = 540 + Math.sin(i * .7 + b * 6) * 26 * split * (1 - fly), f = seg(b, 44, 44.4), side = i < 15 ? -1 : 1, q = (i % 15) / 14, qq = side < 0 ? q : 1 - q;
    const E = [cx + (side < 0 ? mix(6.6, 15.6, qq) - 32 : mix(57.4, 48.4, qq) - 32) * s, cy + (mix(38.5, 12.5, qq) - 32) * s], S = [cx + (side * 1.5 - .4) * s, cy - .5 * s];     // fan from the body to the outer edge
    const d = cl(fly * 1.25 - rnd(i) * .25), arc = Math.sin(Math.PI * d) * 190 * (rnd(i + 4) - .65), beat = Math.sin(b * 9 + i) * 30 * Math.sin(Math.PI * d), ww = mix(w, 15, d);
    if (f < 1 && im) { front.save(); front.beginPath(); front.roundRect(x - w / 2, y - h / 2, w, h, Math.min(w / 2, 40 * split)); front.clip(); front.drawImage(im, 0, 0, W, H); front.globalAlpha = f; front.fillStyle = TICK[i].col; front.fillRect(x - w / 2, y - h / 2, w, h); front.restore(); }
    else tickLine(front, mix(x, S[0], d) + arc, mix(y + h / 2 - ww / 2, S[1], d) + beat, mix(x, E[0], d) + arc * .6, mix(y - h / 2 + ww / 2, E[1], d) - beat, ww, lerpC(TICK[i].col, side < 0 ? '#FFC531' : '#2FBFEF', seg(d, .45, 1)));
  }
  if (b >= hit - .12) {
    const t = Math.max(0, b - hit) * SEC, sz = mix(s, 5, slide), flap = 1 - .5 * Math.exp(-t * 4.2) * Math.sin(t * 19) - .22 * Math.sin(Math.PI * seg(b, 51.4, 51.9)) - .1 * Math.sin(Math.PI * seg(b, 49.4, 49.8)), X = mix(cx, 600, slide), Y = mix(cy, 430, slide);
    mark(front, X, Y, sz * (1 + .06 * Math.exp(-Math.max(0, t) * 6)), flap, seg(b, hit - .12, hit + .02));
    const wp = out(seg(b, hit + .6, hit + 1.45)); if (wp > 0) { front.save(); front.beginPath(); front.rect(X + 27.5 * sz + 14, 0, 1400, H); front.clip(); font(front, 252, 600, -.045); front.textAlign = 'left'; front.textBaseline = 'alphabetic'; front.fillStyle = INK; front.globalAlpha = cl(wp * 1.6); front.fillText('dayfly', X + 172 - (1 - wp) * 260, 516); front.restore(); }
    words(front, TL.text[3].text, 960, 800, 88, b - TL.text[3].from, -9, { w: 500, gap: .09 });
  }
}
// ---------- frame
function draw(f) {
  const b = f / FPB; for (const g of [back, front]) { g.setTransform(1, 0, 0, 1, 0, 0); g.filter = 'none'; g.globalAlpha = 1; g.clearRect(0, 0, W, H); } back.fillStyle = '#fff'; back.fillRect(0, 0, W, H); phone(null); shotKey = null;
  if (b < 5.05) sField(b); if (b >= 4.25 && b < 7.6) sThirty(b); if (b >= 7.6 && b < 16) sPhone(b); if (b >= 16 && b < 32) sRide(b); if (b >= 32 && b < 36) sLived(b); if (b >= 36 && b < 40) sStrip(b); if (b >= 40 && b < 44) sFilm(b); if (b >= 44) sLogo(b);
}
window.frame = async f => { for (let n = 0; n < 4; n++) { missing = []; draw(f); if (!missing.length) { if (shotKey) await $('shot').decode(); return; } await Promise.all([...new Set(missing)].map(load)); } throw new Error('footage would not settle at frame ' + f); };
// how many shutter samples a frame deserves
window.samples = f => { const b = f / FPB, r = [[1.6, 4.3, 8], [4.3, 5.2, 8], [6.6, 7.7, 12], [10.4, 11.1, 5], [13.3, 13.9, 8], [14.75, 15.7, 14], [19.4, 20.3, 12], [22.2, 22.95, 14], [32.1, 33, 8], [36, 36.9, 12], [39.2, 40, 10], [44.1, 45.9, 8], [46, 46.8, 5]]; for (const [a, z, n] of r) if (b >= a && b < z) return n;
  for (let j = 1; j < CAP.length; j++) { const c = CAP[j]; if ((b >= c.at - .12 && b < c.at + .4) || (b >= c.end - .6 && b < c.end)) return 8; } return 1; };
window.ready = Promise.all([document.fonts.load('600 100px Geist'), document.fonts.load('500 60px Geist')]).then(() => true);
