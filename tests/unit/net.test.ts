import { mkdtempSync, rmSync } from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createSwarmApi, NetError } from '../../app/src/net/index';
import type { Recording, Swarm } from '../../app/src/contracts';
// @ts-expect-error plain JavaScript module
import { createServer } from '../../server/index.mjs';

const root = mkdtempSync(path.join(os.tmpdir(), 'dayfly-net-'));
const start = (port = 0, dataDir = 'data') => createServer({
  port, httpsPort: null, host: '127.0.0.1', dataDir: path.join(root, dataDir), distDir: root, sampleDirs: [],
  presenceGraceMs: 50, heartbeatMs: 100,
});
let server: Awaited<ReturnType<typeof start>>;
let base: string;

const storage = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
};
const device = (at = base, extra = {}) => createSwarmApi({ base: at, storage: storage(), retryDelaysMs: [20, 40, 80], ...extra });
const recording = (durationMs = 3000, text = 'x'): Recording => {
  const blob = new Blob([new Uint8Array([0, 0, 0, 24]), 'ftypisom', text.repeat(2000)], { type: 'video/mp4' });
  return { blob, mime: 'video/mp4', durationMs, width: 720, height: 1280, poster: '' };
};
const codeOf = async (p: Promise<unknown>) => p.then(() => 'ok', (e) => (e instanceof NetError ? e.code : `not a NetError: ${e}`));
const until = (check: () => unknown) => expect.poll(check, { timeout: 5000, interval: 15 });

beforeAll(async () => {
  server = await start();
  base = `http://127.0.0.1:${server.port}`;
});
afterEach(() => vi.restoreAllMocks());
afterAll(async () => {
  await server.close();
  rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});

describe('swarm client', () => {
  it('takes three friends through a hangout', async () => {
    const [ana, ben, cleo] = [device(), device(), device()];
    const me = await ana.identify('Ana');
    await ben.identify('Ben');
    await cleo.identify('Cleo');
    expect((await ana.identify('Ana')).id).toBe(me.id);

    const { code } = await ana.create('Beach');
    await ben.join(` ${code.slice(0, 2).toLowerCase()}-${code.slice(2)} `);
    await cleo.join(code);
    let seen: Swarm | undefined;
    const states: string[] = [];
    const stop = ana.subscribe(code, (s) => { seen = s; }, (s) => states.push(s));
    await until(() => seen?.members[0]?.online).toBe(true);

    const clip = await ben.addClip(code, recording(4000, 'b'), Date.now(), 'b1');
    expect((await ben.addClip(code, recording(4000, 'b'), Date.now(), 'b1')).id).toBe(clip.id);
    await cleo.addClip(code, recording(2000.4), Date.now(), 'c1');
    await until(() => seen?.clips.length).toBe(2);
    const blob = await ana.media(code, clip.id);
    expect(blob.type).toBe('video/mp4');
    expect(await blob.text()).toBe(await recording(4000, 'b').blob.text());

    expect((await ana.end(code)).status).toBe('ended');
    await until(() => seen?.status).toBe('ended');
    await ben.removeClip(code, clip.id);
    await until(() => seen?.clips.length).toBe(1);
    await ben.leave(code);
    expect((await ana.get(code)).members.map((m) => m.name)).toEqual(['Ana', 'Cleo']);
    expect(states).toEqual(['live']);
    stop();
  });

  it('adds demo friends', async () => {
    const ana = device();
    await ana.identify('Ana');
    const { code } = await ana.create('');
    await ana.addDemoFriends(code);
    expect((await ana.get(code)).members).toHaveLength(4);
  });

  it('gives every failure its code', async () => {
    const [ana, eve] = [device(), device()];
    expect(await codeOf(ana.create('x'))).toBe('unauthorized');
    expect(await codeOf(ana.identify(''))).toBe('bad_request');
    await ana.identify('Ana');
    await eve.identify('Eve');
    const { code } = await ana.create('x');
    expect(await codeOf(eve.get(code))).toBe('not_found');
    expect(await codeOf(eve.join(''))).toBe('not_found');
    expect(await codeOf(eve.join('../../identity'))).toBe('not_found');
    for (let i = 0; i < 7; i++) {
      const p = device();
      await p.identify(`P${i}`);
      await p.join(code);
    }
    expect(await codeOf(eve.join(code))).toBe('full');
    for (let i = 0; i < 3; i++) await ana.addClip(code, recording(5000), Date.now(), `a${i}`);
    expect(await codeOf(ana.addClip(code, recording(1000), Date.now(), 'a9'))).toBe('over_budget');
    expect(await codeOf(ana.addClip(code, recording(900), Date.now(), 'a8'))).toBe('bad_request');
    await ana.end(code);
    expect(await codeOf(ana.addClip(code, recording(1000), Date.now(), 'a7'))).toBe('ended');
    expect(await codeOf(device('http://127.0.0.1:1').identify('Ana'))).toBe('offline');
  });

  it('retries uploads through trouble, but not refusals', async () => {
    const ana = device();
    await ana.identify('Ana');
    const { code } = await ana.create('x');
    const real = globalThis.fetch;
    let calls = 0;
    const spy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (...args) => {
      calls++;
      if (calls === 1) throw new TypeError('Failed to fetch');
      if (calls === 2) return new Response('<h1>Bad gateway</h1>', { status: 502 });
      if (calls === 3) { await (await real(...args)).text(); throw new TypeError('lost the answer'); }
      return real(...args);
    });
    await ana.addClip(code, recording(), Date.now(), 'a1');
    expect(calls).toBe(4);
    expect((await ana.get(code)).clips).toHaveLength(1);

    calls = 10;
    await codeOf(ana.addClip(code, recording(9000), Date.now(), 'a2'));
    expect(calls).toBe(11);
    spy.mockImplementation(async () => { throw new TypeError('Failed to fetch'); });
    expect(await codeOf(ana.addClip(code, recording(), Date.now(), 'a3'))).toBe('offline');
  });

  it('reconnects after a server restart and stops for good after leaving', async () => {
    let own = await start(0, 'restart');
    const { port } = own;
    const ana = device(`http://127.0.0.1:${port}`);
    await ana.identify('Ana');
    const { code } = await ana.create('x');
    let seen: Swarm | undefined;
    const states: string[] = [];
    ana.subscribe(code, (s) => { seen = s; }, (s) => states.push(s));
    await until(() => states.at(-1)).toBe('live');
    await own.close();
    await until(() => states.at(-1)).toBe('reconnecting');
    own = await start(port, 'restart');
    await until(() => states.at(-1)).toBe('live');
    await ana.addClip(code, recording(), Date.now(), 'a1');
    await until(() => seen?.clips.length).toBe(1);
    const spy = vi.spyOn(globalThis, 'fetch');
    await ana.leave(code);
    await new Promise((r) => setTimeout(r, 700));
    expect(spy).toHaveBeenCalledTimes(1); // only the leave itself
    await own.close();
  });

  it('introduces itself again when the server has forgotten it', async () => {
    let own = await start(0, 'before');
    const { port } = own;
    const ana = device(`http://127.0.0.1:${port}`);
    const old = await ana.identify('Ana');
    await own.close();
    own = await start(port, 'after');
    const swarm = await ana.create('x');
    expect(swarm.members[0]!.name).toBe('Ana');
    expect(swarm.hostId).not.toBe(old.id);
    await own.close();
  });

  it('notices a silent connection', async () => {
    let connections = 0;
    const mute = http.createServer((_req, res) => { connections++; res.writeHead(200).flushHeaders(); }).listen(0, '127.0.0.1');
    await new Promise((r) => mute.once('listening', r));
    const { port } = mute.address() as { port: number };
    const stop = device(`http://127.0.0.1:${port}`, { silenceMs: 80 }).subscribe('BCDFG', () => {});
    await until(() => connections).toBeGreaterThan(1);
    stop();
    mute.closeAllConnections();
    mute.close();
  });
});
