// Renders every brand asset from the one logo geometry (app/src/design/logo.svg). Run: node brand/build.mjs
import { chromium } from 'playwright-core';
import { inflateSync } from 'node:zlib';
import fs from 'node:fs';
const root = new URL('..', import.meta.url), at = p => new URL(p, root);
const L = 'M36.04 26.78A6.2 6.2 0 0 1 33.08 37.1L12.2 42.3A6.2 6.2 0 0 1 4.74 34.58L10.67 13.89A6.2 6.2 0 0 1 21.09 11.29Z';
const R = 'M27.96 26.78A6.2 6.2 0 0 0 30.92 37.1L51.8 42.3A6.2 6.2 0 0 0 59.26 34.58L53.33 13.89A6.2 6.2 0 0 0 42.91 11.29Z';
const B = 'M29.8 24.2a2.2 2.2 0 0 1 4.4 0L33 56a1 1 0 0 1-2 0Z';
const src = fs.readFileSync(at('app/src/design/logo.svg'), 'utf8');
for (const p of [L, R, B]) if (!src.includes(p)) throw new Error('logo geometry changed in app/src/design/logo.svg: update brand/build.mjs');
const mark = `<clipPath id="l"><path d="${L}"/></clipPath><path fill="#FFC531" d="${L}"/><path fill="#2FBFEF" d="${R}"/><path fill="#8BD450" clip-path="url(#l)" d="${R}"/><path fill="#101514" d="${B}"/>`;
const mono = `<g fill="currentColor"><path fill-opacity=".5" d="${L}"/><path fill-opacity=".5" d="${R}"/><path d="${B}"/></g>`;
const svg = (vb, body, label = 'Dayfly') => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}" role="img" aria-label="${label}">${body}</svg>\n`;
fs.writeFileSync(at('brand/logo.svg'), svg('0 0 64 64', mark));
fs.writeFileSync(at('brand/logo-mono.svg'), svg('0 0 64 64', mono));

// the mark's own box is 4.5..59.5 by 9.1..57; centre it optically in the icon
const icon = (size, { r = 0, k = .7 } = {}) => {
  const s = size * k / 55, x = size / 2 - 32 * s, y = size / 2 - 31.6 * s;
  return svg(`0 0 ${size} ${size}`, `<rect width="${size}" height="${size}" rx="${r}" fill="#fff"/><g transform="translate(${x.toFixed(3)} ${y.toFixed(3)}) scale(${s.toFixed(4)})">${mark}</g>`);
};
fs.writeFileSync(at('brand/icon-master.svg'), icon(1024, { k: .74 }));

const b = await chromium.launch({ channel: 'chrome' }); const pg = await b.newPage();
const png = async (file, size, html) => {
  await pg.setViewportSize({ width: size, height: size });
  await pg.setContent(`<style>*{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${html}`);
  await pg.screenshot({ path: at(file).pathname.slice(1), omitBackground: true });
};
await png('app/public/icons/icon-192.png', 192, icon(192, { r: 44, k: .76 }));
await png('app/public/icons/icon-512.png', 512, icon(512, { r: 117, k: .76 }));
await png('app/public/icons/maskable-512.png', 512, icon(512, { k: .6 }));
await png('app/public/icons/apple-touch-180.png', 180, icon(180, { k: .74 }));
for (const s of [48, 72, 96, 144, 192]) await png(`brand/android/ic_launcher_${s}.png`, s, icon(s, { r: s * .225, k: .86 }));

// Outline the wordmark: Chrome prints the variable font to PDF, the glyph paths are read back out of it
const font = fs.readFileSync(at('node_modules/@fontsource-variable/geist/files/geist-latin-wght-normal.woff2')).toString('base64');
await pg.setContent(`<style>@font-face{font-family:G;src:url(data:font/woff2;base64,${font});font-weight:100 900}body{margin:0;font:600 100px/1 G;letter-spacing:-4.5px}</style>dayfly`);
await pg.evaluate(() => document.fonts.ready);
const w = await pg.evaluate(() => { const r = document.createRange(); return [...'dayfly'].map((_, i) => { r.setStart(document.body.lastChild, i); r.setEnd(document.body.lastChild, i + 1); return r.getBoundingClientRect().left; }); });
const pdf = await pg.pdf({ width: '600px', height: '200px', printBackground: true }); await b.close();
const s = pdf.toString('latin1'), objs = {};
for (const m of s.matchAll(/(\d+) 0 obj\s([\s\S]*?)endobj/g)) objs[m[1]] = m[2];
const stream = id => { const o = objs[id], i = o.indexOf('stream') + 6, j = i + (o[i] === '\r' ? 2 : 1), raw = Buffer.from(o.slice(j, o.lastIndexOf('endstream')), 'latin1'); return /FlateDecode/.test(o) ? inflateSync(raw).toString('latin1') : raw.toString('latin1'); };
const t3 = Object.values(objs).find(o => /\/Subtype\s*\/Type3/.test(o));
if (!t3) { fs.writeFileSync(at('brand/_dump.txt'), Object.values(objs).map(o => o.slice(0, 300)).join('\n---\n')); throw new Error('no Type3 font in PDF'); }
const ref = (o, k) => { const m = o.match(new RegExp(`/${k}\\s+(\\d+) 0 R`)); return m ? objs[m[1]] : o; };
const procs = Object.fromEntries([...ref(t3, 'CharProcs').matchAll(/\/(g[0-9A-F]+|\w+)\s+(\d+) 0 R/g)].map(m => [m[1], stream(m[2])]));
const matrix = t3.match(/FontMatrix\s*\[([^\]]+)\]/)[1].trim().split(/\s+/).map(Number);
const cmap = stream(t3.match(/ToUnicode\s+(\d+)/)[1]), glyph = {};
for (const m of cmap.matchAll(/<([0-9A-F]+)>\s+<([0-9A-F]{4})>/g)) glyph[String.fromCharCode(parseInt(m[2], 16))] = m[1];
for (const m of cmap.matchAll(/<([0-9A-F]+)>\s+<([0-9A-F]+)>\s+<([0-9A-F]{4})>/g)) for (let i = parseInt(m[1], 16); i <= parseInt(m[2], 16); i++) glyph[String.fromCharCode(parseInt(m[3], 16) + i - parseInt(m[1], 16))] = i.toString(16).toUpperCase().padStart(2, '0');
let d = '';
[...'dayfly'].forEach((ch, i) => {
  const p = Object.entries(procs).find(([k]) => k.replace(/^g/, '').replace(/^0+/, '') === glyph[ch].replace(/^0+/, ''))[1];
  const X = v => (w[i] + v * matrix[0] * 100).toFixed(2), Y = v => (76 - v * matrix[3] * 100).toFixed(2);
  let st = [];
  for (const t of p.split(/\s+/)) {
    if (/^-?[\d.]+$/.test(t)) { st.push(+t); continue; }
    if (t === 'm' || t === 'l') d += (t === 'm' ? 'M' : 'L') + X(st[0]) + ' ' + Y(st[1]);
    else if (t === 'c') d += `C${X(st[0])} ${Y(st[1])} ${X(st[2])} ${Y(st[3])} ${X(st[4])} ${Y(st[5])}`;
    else if (t === 'h') d += 'Z';
    st = [];
  }
});
const width = Math.ceil(w[5] + 60);
fs.writeFileSync(at('brand/wordmark.svg'), svg(`0 0 ${width} 104`, `<path fill="#101514" fill-rule="nonzero" d="${d}"/>`));
fs.writeFileSync(at('brand/lockup.svg'), svg(`0 0 ${width + 132} 120`, `<g transform="translate(0 -6) scale(1.9)">${mark}</g><path transform="translate(130 6)" fill="#101514" d="${d}"/>`));
console.log('brand assets written; wordmark width', width);
