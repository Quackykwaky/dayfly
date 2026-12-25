import { execFile, spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createServer } from '../../server/index.mjs';

vi.setConfig({ testTimeout: 20_000 }); // certificates and child processes are slow on a busy machine

const root = mkdtempSync(path.join(os.tmpdir(), 'dayfly-server-'));
const dist = path.join(root, 'dist');
const samples = path.join(root, 'samples');
const HOUR = 3_600_000;
let time = Date.now();
let server;
let base;

const mp4 = (size = 4000) => {
  const b = Buffer.alloc(size, 7);
  b.writeUInt32BE(24, 0);
  b.write('ftypisom', 4, 'latin1');
  return b;
};
const webm = () => Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.alloc(500, 1)]);

const options = (dataDir, extra = {}) => ({
  port: 0, httpsPort: null, host: '127.0.0.1', dataDir: path.join(root, dataDir), distDir: dist, sampleDirs: [samples],
  demoSpanMs: 200, presenceGraceMs: 50, heartbeatMs: 100, now: () => time, ...extra,
});

async function call(method, url, { token, body, headers = {}, raw } = {}, at = base) {
  const res = await fetch(at + url, {
    method, headers: { ...(token && { Authorization: `Bearer ${token}` }), ...headers },
    body: raw ?? (body && JSON.stringify(body)),
  });
  const data = raw === undefined && url.includes('/media') && res.ok ? Buffer.from(await res.arrayBuffer()) : await res.json().catch(() => null);
  return { status: res.status, data, code: data?.error?.code, headers: res.headers };
}
const person = async (name, at) => (await call('POST', '/api/identity', { body: { name } }, at)).data;
const swarmOf = async (who, title = 'Rooftop') => (await call('POST', '/api/swarms', { token: who.token, body: { title } })).data;
const join = (who, code) => call('POST', `/api/swarms/${code}/join`, { token: who.token });
const upload = (who, code, id, { ms = 3000, takenAt = time, raw = mp4(), type = 'video/mp4', width = 720, height = 1280 } = {}) =>
  call('PUT', `/api/swarms/${code}/clips/${id}?takenAt=${takenAt}&durationMs=${ms}&width=${width}&height=${height}`,
    { token: who.token, raw, headers: { 'Content-Type': type } });

/** Reads the live stream the way a browser would. */
function listen(who, code) {
  const abort = new AbortController();
  const seen = [];
  let text = '';
  const done = (async () => {
    const res = await fetch(`${base}/api/swarms/${code}/events`, { headers: { Authorization: `Bearer ${who.token}` }, signal: abort.signal });
    for await (const chunk of res.body) {
      text += Buffer.from(chunk).toString();
      let cut;
      while ((cut = text.indexOf('\n\n')) >= 0) {
        seen.push(text.slice(0, cut));
        text = text.slice(cut + 2);
      }
    }
  })().catch(() => {});
  const swarms = () => seen.filter((s) => s.startsWith('event: swarm')).map((s) => JSON.parse(s.split('data: ')[1]));
  return { seen, done, last: () => swarms().at(-1), stop: () => abort.abort() };
}
const until = (check, timeout = 4000) => expect.poll(check, { timeout, interval: 15 });

/** fetch tidies paths, so hostile ones go over a raw socket. */
const rawGet = (target) => new Promise((resolve, reject) => {
  const socket = net.connect(server.port, '127.0.0.1', () => socket.write(`GET ${target} HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n`));
  let out = '';
  socket.on('data', (d) => { out += d; }).on('close', () => resolve(out)).on('error', reject);
});

beforeAll(async () => {
  mkdirSync(path.join(dist, 'assets'), { recursive: true });
  mkdirSync(samples);
  writeFileSync(path.join(root, 'secret.txt'), 'TOP SECRET');
  writeFileSync(path.join(dist, 'index.html'), '<!doctype html><title>Dayfly</title>');
  writeFileSync(path.join(dist, 'sw.js'), '//sw');
  writeFileSync(path.join(dist, 'assets', 'a-123.js'), 'let a;');
  writeFileSync(path.join(dist, 'clip.mp4'), Buffer.from('0123456789'));
  server = await createServer(options('main'));
  base = `http://127.0.0.1:${server.port}`;
});
afterAll(async () => {
  await server.close();
  rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});

describe('static files', () => {
  it('serves the app, falls back for app routes, and 404s missing files', async () => {
    for (const url of ['/', '/index.html', '/swarm']) {
      const res = await fetch(base + url);
      expect(res.status).toBe(200);
      expect(res.headers.get('content-type')).toContain('text/html');
      expect(res.headers.get('cache-control')).toBe('no-cache');
      expect(await res.text()).toContain('Dayfly');
    }
    expect((await fetch(`${base}/nope.js`)).status).toBe(404);
    expect((await fetch(`${base}/sw.js`)).headers.get('cache-control')).toBe('no-cache');
    const asset = await fetch(`${base}/assets/a-123.js`);
    expect(asset.headers.get('cache-control')).toContain('immutable');
    expect(asset.headers.get('content-type')).toContain('text/javascript');
    const again = await fetch(`${base}/clip.mp4`, { headers: { 'If-None-Match': (await fetch(`${base}/clip.mp4`)).headers.get('etag') } });
    expect(again.status).toBe(304);
  });

  it('answers range requests', async () => {
    const get = (range) => fetch(`${base}/clip.mp4`, { headers: { Range: range } });
    const cases = [['bytes=2-4', 206, '234'], ['bytes=7-', 206, '789'], ['bytes=-2', 206, '89'], ['bytes=5-99', 206, '56789'], ['bytes=0-1,4-5', 200, '0123456789']];
    for (const [range, status, text] of cases) {
      const res = await get(range);
      expect([range, res.status, await res.text()]).toEqual([range, status, text]);
    }
    expect((await get('bytes=2-4')).headers.get('content-range')).toBe('bytes 2-4/10');
    const outside = await get('bytes=10-');
    expect(outside.status).toBe(416);
    expect(outside.headers.get('content-range')).toBe('bytes */10');
  });

  it('never leaves its folder', async () => {
    for (const p of ['/../secret.txt', '/assets/../../secret.txt', '/%2e%2e/secret.txt', '/..%2fsecret.txt', '/..%5csecret.txt',
      '/..\\secret.txt', '//../secret.txt', '/C:/Windows/win.ini', '/index.html::$DATA', '/%00', '/%', '/.env']) {
      const answer = await rawGet(p);
      expect([p, answer.slice(9, 12)]).toEqual([p, '400']);
      expect(answer).not.toContain('SECRET');
    }
  });

  it('explains when the app is not built', async () => {
    const bare = await createServer(options('bare', { distDir: path.join(root, 'none') }));
    const res = await fetch(`http://127.0.0.1:${bare.port}/`);
    expect(bare.built).toBe(false);
    expect(res.status).toBe(503);
    expect(await res.text()).toContain('npm run build');
    await bare.close();
  });
});

describe('identity', () => {
  it('stores only a hash, renames with the same token, and replaces unknown tokens', async () => {
    const ana = await person('  Ana\u202e \n B ');
    expect(ana.name).toBe('Ana B');
    const files = readdirSync(path.join(root, 'main')).filter((f) => f.startsWith('dayfly.sqlite'));
    for (const f of files) expect(readFileSync(path.join(root, 'main', f)).includes(ana.token)).toBe(false);
    const renamed = await call('POST', '/api/identity', { token: ana.token, body: { name: 'Anna' } });
    expect(renamed.data).toEqual({ ...ana, name: 'Anna' });
    const fresh = await call('POST', '/api/identity', { token: 'x'.repeat(43), body: { name: 'Eve' } });
    expect(fresh.status).toBe(201);
    expect(fresh.data.token).not.toBe('x'.repeat(43));
    expect((await call('POST', '/api/identity', { body: { name: ' ' } })).code).toBe('bad_request');
    expect((await call('POST', '/api/identity', { raw: '{oops' })).code).toBe('bad_request');
    expect((await call('POST', '/api/identity', { body: { name: 'a'.repeat(20_000) } })).status).toBe(413);
  });
});

describe('a whole swarm', () => {
  it('runs from create to a shared film with four people', async () => {
    const [ana, ben, cleo, dan] = await Promise.all(['Ana', 'Ben', 'Cleo', 'Dan'].map((n) => person(n)));
    const swarm = await swarmOf(ana);
    expect(swarm.code).toMatch(/^[BCDFGHJKMNPQRSTVWXYZ]{5}$/);
    expect(swarm).toMatchObject({ title: 'Rooftop', hostId: ana.id, status: 'live', shareMs: 15000, clips: [] });
    for (const p of [ben, cleo, dan]) expect((await join(p, swarm.code.toLowerCase())).status).toBe(200);
    expect((await join(ben, swarm.code)).data.members).toHaveLength(4);

    const later = await upload(ben, swarm.code, 'b1', { takenAt: time + 2, raw: webm(), type: 'video/webm;codecs=vp9,opus' });
    expect(later.status).toBe(201);
    time += 10;
    await upload(ana, swarm.code, 'a1', { takenAt: time - 5, ms: 1000 });
    await upload(cleo, swarm.code, 'c1', { takenAt: time - 6, ms: 5000 });
    // Same client id on two devices stays two clips
    await upload(dan, swarm.code, 'a1', { takenAt: time - 1 });

    const view = (await call('GET', `/api/swarms/${swarm.code}`, { token: dan.token })).data;
    expect(view.clips.map((c) => c.memberId)).toEqual([ben.id, cleo.id, ana.id, dan.id]);
    expect(view.members.map((m) => m.usedMs)).toEqual([1000, 3000, 5000, 3000]);
    expect(new Set(view.members.map((m) => m.color)).size).toBe(4);
    expect(later.data.mime).toBe('video/webm');

    const media = await call('GET', `/api/swarms/${swarm.code}/clips/${later.data.id}/media`, { token: dan.token });
    expect(media.data.equals(webm())).toBe(true);
    expect(media.headers.get('content-type')).toBe('video/webm');
    const part = await call('GET', `/api/swarms/${swarm.code}/clips/${later.data.id}/media`, { token: dan.token, headers: { Range: 'bytes=0-3' } });
    expect([part.status, part.data.length]).toEqual([206, 4]);

    expect(await call('POST', `/api/swarms/${swarm.code}/end`, { token: ben.token })).toMatchObject({ status: 403, code: 'unauthorized' });
    const own = view.clips.find((c) => c.memberId === ana.id).id;
    const remove = (who, id) => call('DELETE', `/api/swarms/${swarm.code}/clips/${id}`, { token: who.token });
    expect((await remove(ana, own)).code).toBe('bad_request');
    expect((await call('POST', `/api/swarms/${swarm.code}/end`, { token: ana.token })).data.status).toBe('ended');
    expect((await upload(ana, swarm.code, 'a2')).code).toBe('ended');
    expect((await upload(ben, swarm.code, 'b1')).data.id).toBe(later.data.id); // a late retry still succeeds
    expect((await join(await person('Late'), swarm.code)).code).toBe('ended');
    expect((await remove(ben, own)).code).toBe('unauthorized');
    expect((await remove(ana, own)).status).toBe(200);
    expect((await remove(ana, own)).code).toBe('not_found');
    expect(readdirSync(path.join(root, 'main', 'media', swarm.code))).toHaveLength(3);
  });

  it('holds at most eight people', async () => {
    const people = await Promise.all(Array.from({ length: 9 }, (_, i) => person(`P${i}`)));
    const { code } = await swarmOf(people[0]);
    const results = await Promise.all(people.slice(1).map((p) => join(p, code)));
    expect(results.filter((r) => r.status === 200)).toHaveLength(7);
    expect(results.filter((r) => r.code === 'full')).toHaveLength(1);
  });

  it('hands over when the host leaves, does not refill shares, and is deleted when empty', async () => {
    const [ana, ben] = [await person('Ana'), await person('Ben')];
    const { code } = await swarmOf(ana);
    await join(ben, code);
    await upload(ana, code, 'a1', { ms: 5000 });
    const leave = (who) => call('POST', `/api/swarms/${code}/leave`, { token: who.token });
    expect((await leave(ana)).status).toBe(200);
    const view = (await call('GET', `/api/swarms/${code}`, { token: ben.token })).data;
    expect(view.hostId).toBe(ben.id);
    expect(view.members.find((m) => m.id === ana.id)).toMatchObject({ name: 'Ana', online: false, usedMs: 5000 });
    expect((await call('GET', `/api/swarms/${code}`, { token: ana.token })).code).toBe('not_found');
    const back = (await join(ana, code)).data;
    expect(back.members.find((m) => m.id === ana.id).usedMs).toBe(5000);
    await leave(ana);
    await leave(ben);
    expect((await join(ben, code)).code).toBe('not_found');
    expect(existsSync(path.join(root, 'main', 'media', code))).toBe(false);
  });
});

describe('clip rules', () => {
  it('stores a repeated upload once, even when both arrive together', async () => {
    const ana = await person('Ana');
    const { code } = await swarmOf(ana);
    const both = await Promise.all([1, 2, 3].map(() => upload(ana, code, 'same')));
    expect(new Set(both.map((r) => r.data.id)).size).toBe(1);
    expect((await upload(ana, code, 'same')).status).toBe(200);
    expect((await call('GET', `/api/swarms/${code}`, { token: ana.token })).data.clips).toHaveLength(1);
  });

  it('never lets concurrent uploads exceed the share', async () => {
    const ana = await person('Ana');
    const { code } = await swarmOf(ana);
    const results = await Promise.all(Array.from({ length: 7 }, (_, i) => upload(ana, code, `r${i}`, { ms: 4000, raw: mp4(200_000) })));
    expect(results.filter((r) => r.status === 201)).toHaveLength(3);
    expect(results.filter((r) => r.code === 'over_budget')).toHaveLength(4);
    expect((await upload(ana, code, 'last', { ms: 3000 })).status).toBe(201); // exactly 15 s
    expect((await upload(ana, code, 'more', { ms: 1000 })).code).toBe('over_budget');
    expect(readdirSync(path.join(root, 'main', 'media', code))).toHaveLength(4);
    expect(readdirSync(path.join(root, 'main', 'tmp'))).toHaveLength(0);
  });

  it('refuses bad clips', async () => {
    const ana = await person('Ana');
    const { code } = await swarmOf(ana);
    const bad = [
      { ms: 999 }, { ms: 5001 }, { ms: 'NaN' }, { ms: -3000 }, { type: 'text/html' }, { type: 'video/quicktime' }, { width: 0 },
      { takenAt: 'x' }, { raw: Buffer.alloc(3000, 65) }, { raw: Buffer.from('x') }, { raw: webm() }, { raw: mp4(30 * 1024 * 1024 + 1) },
    ];
    for (const [i, b] of bad.entries()) expect([i, (await upload(ana, code, `bad${i}`, b)).code]).toEqual([i, 'bad_request']);
    expect((await upload(ana, code, '..%2f..%2fevil')).code).toBe('bad_request');
    expect((await call('GET', `/api/swarms/${code}`, { token: ana.token })).data.clips).toHaveLength(0);
  });

  it('stops a body that lies about its size', async () => {
    const ana = await person('Ana');
    const { code } = await swarmOf(ana);
    const status = await new Promise((resolve, reject) => {
      const req = http.request(`${base}/api/swarms/${code}/clips/big?takenAt=1&durationMs=2000&width=720&height=1280`, {
        method: 'PUT', headers: { Authorization: `Bearer ${ana.token}`, 'Content-Type': 'video/mp4', 'Transfer-Encoding': 'chunked' },
      }, (res) => { res.resume(); resolve(res.statusCode); });
      req.on('error', reject);
      for (let i = 0; i < 31; i++) req.write(mp4(1024 * 1024));
      req.end();
    });
    expect(status).toBe(413);
  });

  it('cleans up after an upload that breaks off', async () => {
    const ana = await person('Ana');
    const { code } = await swarmOf(ana);
    const req = http.request(`${base}/api/swarms/${code}/clips/cut?takenAt=1&durationMs=2000&width=720&height=1280`, {
      method: 'PUT', headers: { Authorization: `Bearer ${ana.token}`, 'Content-Type': 'video/mp4', 'Content-Length': 100_000 },
    });
    req.on('error', () => {});
    req.write(mp4(50_000));
    const tmp = () => readdirSync(path.join(root, 'main', 'tmp')).length;
    await until(tmp).toBe(1);
    req.destroy();
    await until(tmp).toBe(0);
    expect((await upload(ana, code, 'cut')).status).toBe(201);
  });

  it('keeps times inside the life of the swarm', async () => {
    const ana = await person('Ana');
    const { code, createdAt } = await swarmOf(ana);
    time += 5000;
    expect((await upload(ana, code, 'past', { takenAt: 5 })).data.takenAt).toBe(createdAt);
    expect((await upload(ana, code, 'future', { takenAt: time + 9e9 })).data.takenAt).toBe(time);
  });
});

describe('who may do what', () => {
  it('keeps outsiders out of everything', async () => {
    const [ana, eve] = [await person('Ana'), await person('Eve')];
    const { code } = await swarmOf(ana);
    const clip = (await upload(ana, code, 'a1')).data;
    const media = `/api/swarms/${code}/clips/${clip.id}/media`;
    for (const url of [`/api/swarms/${code}`, media, `/api/swarms/${code}/events`]) {
      expect([url, (await call('GET', url)).code]).toEqual([url, 'unauthorized']);
      expect([url, (await call('GET', url, { token: 'z'.repeat(43) })).status]).toEqual([url, 401]);
      expect([url, (await call('GET', url, { token: eve.token })).code]).toEqual([url, 'not_found']);
    }
    expect((await call('GET', `${media}?token=${ana.token}`)).status).toBe(401);
    expect((await upload(eve, code, 'e1')).code).toBe('not_found');
    // A member of another swarm cannot reach across with a known clip id
    const other = await swarmOf(eve);
    expect((await call('GET', `/api/swarms/${other.code}/clips/${clip.id}/media`, { token: eve.token })).code).toBe('not_found');
  });

  it('slows down guessing of codes, and only guessing', async () => {
    const eve = await person('Eve');
    const { code } = await swarmOf(await person('Ana'));
    const codes = [];
    for (let i = 0; i < 11; i++) codes.push((await join(eve, 'AAAAA')).status);
    expect(codes).toEqual([...Array(10).fill(404), 429]);
    expect((await join(eve, code)).status).toBe(429);
    time += 61_000;
    expect((await join(eve, code)).status).toBe(200);
  });

  it('allows only known origins', async () => {
    const preflight = (origin) => fetch(`${base}/api/swarms`, { method: 'OPTIONS', headers: { Origin: origin, 'Access-Control-Request-Method': 'POST' } });
    for (const origin of ['https://appassets.androidplatform.net', 'http://localhost:5173']) {
      const res = await preflight(origin);
      expect([res.status, res.headers.get('access-control-allow-origin')]).toEqual([204, origin]);
      expect(res.headers.get('access-control-allow-headers')).toContain('Authorization');
    }
    for (const origin of ['https://evil.example', 'http://localhost.evil.example', 'https://appassets.androidplatform.net.evil.example']) {
      expect((await preflight(origin)).headers.get('access-control-allow-origin')).toBeNull();
    }
  });
});

describe('live updates', () => {
  it('shares presence and changes, sends heartbeats, and closes when someone leaves', async () => {
    const [ana, ben] = [await person('Ana'), await person('Ben')];
    const { code } = await swarmOf(ana);
    const a = listen(ana, code);
    await until(() => a.last()?.members[0].online).toBe(true);
    await join(ben, code);
    await until(() => a.last().members.length).toBe(2);
    expect(a.last().members[1].online).toBe(false);
    const b = listen(ben, code);
    await until(() => a.last().members[1].online).toBe(true);
    await upload(ben, code, 'b1');
    await until(() => a.last().clips.length).toBe(1);
    await until(() => a.seen.some((s) => s.startsWith(':'))).toBe(true);
    b.stop();
    await until(() => a.last().members[1].online).toBe(false);
    await call('POST', `/api/swarms/${code}/end`, { token: ana.token });
    await until(() => a.last().status).toBe('ended');
    await call('POST', `/api/swarms/${code}/leave`, { token: ana.token });
    await a.done;
    expect(a.seen.at(-1)).toContain('event: gone');
  });
});

describe('expiry', () => {
  it('deletes swarms and media after 48 hours', async () => {
    const ana = await person('Ana');
    const { code } = await swarmOf(ana);
    await upload(ana, code, 'a1');
    const folder = path.join(root, 'main', 'media', code);
    const stream = listen(ana, code);
    await until(() => stream.seen.length).toBeGreaterThan(0);
    time += 47 * HOUR;
    server.sweep();
    expect(existsSync(folder)).toBe(true);
    time += HOUR;
    expect((await call('GET', `/api/swarms/${code}`, { token: ana.token })).code).toBe('not_found'); // before any sweep
    server.sweep();
    await stream.done;
    expect(existsSync(folder)).toBe(false);
  });
});

describe('demo friends (simulated)', () => {
  it('works without samples, then with them', async () => {
    const ana = await person('Ana');
    const quiet = await swarmOf(ana);
    const add = (code) => call('POST', `/api/swarms/${code}/demo`, { token: ana.token });
    const view = async (code) => (await call('GET', `/api/swarms/${code}`, { token: ana.token })).data;
    expect((await add(quiet.code)).status).toBe(200);
    expect((await view(quiet.code)).members.map((m) => m.name)).toEqual(['Ana', 'Maya', 'Theo', 'Ines']);

    writeFileSync(path.join(samples, 'one.mp4'), mp4());
    writeFileSync(path.join(samples, 'two.mp4'), mp4());
    writeFileSync(path.join(samples, 'manifest.json'), JSON.stringify({ samples: [
      { id: '1', file: 'samples/one.mp4', durationMs: 4000, orientation: 'landscape' },
      { id: '2', file: 'samples/two.mp4', durationMs: 9000, orientation: 'portrait' },
      { id: '3', file: '../../secret.txt', durationMs: 3000 }, { id: '4', file: 'gone.mp4', durationMs: 3000 },
    ] }));
    const { code } = await swarmOf(ana);
    await Promise.all([add(code), add(code)]);
    await until(async () => (await view(code)).clips.length).toBe(5);
    const done = await view(code);
    expect(done.members).toHaveLength(4);
    expect(done.clips.every((c) => c.durationMs <= 5000 && c.size === 4000)).toBe(true);
    expect(done.members.slice(1).every((m) => m.online && m.usedMs >= 1000 && m.usedMs <= 15000)).toBe(true);
    // Pretend people never become host
    await call('POST', `/api/swarms/${code}/leave`, { token: ana.token });
    expect((await join(ana, code)).code).toBe('not_found');
  });

  it('can be turned off', async () => {
    const off = await createServer(options('off', { demo: false }));
    const at = `http://127.0.0.1:${off.port}`;
    const ana = await person('Ana', at);
    const { code } = (await call('POST', '/api/swarms', { token: ana.token, body: {} }, at)).data;
    expect((await call('POST', `/api/swarms/${code}/demo`, { token: ana.token }, at)).code).toBe('bad_request');
    expect((await call('GET', '/api/health', {}, at)).data.demo).toBe(false);
    await off.close();
  });
});

describe('running it', () => {
  it('keeps data and certificate over a restart, and speaks HTTPS', async () => {
    const opts = options('restart', { httpsPort: 0 });
    const first = await createServer(opts);
    const ana = await person('Ana', `http://127.0.0.1:${first.port}`);
    const cert = readFileSync(path.join(root, 'restart', 'certificate.json'), 'utf8');
    await first.close();
    const second = await createServer(opts);
    expect(readFileSync(path.join(root, 'restart', 'certificate.json'), 'utf8')).toBe(cert);
    const again = await call('POST', '/api/identity', { token: ana.token, body: { name: 'Ana' } }, `http://127.0.0.1:${second.port}`);
    expect(again.data.id).toBe(ana.id);
    // Trusting only our own certificate also proves that it names 127.0.0.1 correctly
    const status = await new Promise((resolve, reject) => {
      https.get({ host: '127.0.0.1', port: second.httpsPort, path: '/api/health', ca: JSON.parse(cert).cert, agent: false },
        (res) => { res.resume(); resolve(res.statusCode); }).on('error', reject);
    });
    expect(status).toBe(200);
    await second.close();
  });

  const entry = path.resolve('server/index.mjs');
  it('says so when a port is busy', async () => {
    await expect(createServer(options('busy', { port: server.port }))).rejects.toThrow(`Port ${server.port} is already in use.`);
    const env = { ...process.env, PORT: String(server.port), HTTPS_PORT: '0', DATA_DIR: path.join(root, 'cli') };
    // The command listens on all addresses, so occupy that one too
    const blocker = net.createServer().listen(0);
    await new Promise((r) => blocker.once('listening', r));
    env.PORT = String(blocker.address().port);
    const { code, stderr } = await new Promise((resolve) => {
      execFile(process.execPath, [entry], { env }, (error, stdout, err) => resolve({ code: error?.code, stderr: err }));
    });
    blocker.close();
    expect(code).toBe(1);
    expect(stderr).toContain(`Port ${env.PORT} is already in use.`);
    expect(stderr).not.toMatch(/^\s+at /m);
  });

  it('prints addresses without clutter', async () => {
    const probe = net.createServer().listen(0);
    await new Promise((r) => probe.once('listening', r));
    const { port } = probe.address();
    await new Promise((r) => probe.close(r));
    const child = spawn(process.execPath, [entry], { env: { ...process.env, PORT: String(port), HTTPS_PORT: '0', DATA_DIR: path.join(root, 'cli') } });
    let out = '';
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { out += d; });
    await until(() => out, 10_000).toContain('Ctrl+C');
    child.kill();
    await new Promise((r) => child.once('exit', r));
    expect(out).toContain(`http://localhost:${port}`);
    expect(out).not.toMatch(/warning|experimental/i);
  });
});
