// The JSON API under /api. Implements SwarmApi from app/src/contracts.ts.
import { open, rm } from 'node:fs/promises';
import { CODE_PATTERN, SHARE_MS } from './store.mjs';
import { ApiError, createLimiter, drain, readJson, sendFile, sendJson } from './http.mjs';

export const MAX_UPLOAD_BYTES = 30 * 1024 * 1024;
const MAX_PARALLEL_UPLOADS = 8; // per device
const MIME_ALLOWED = new Set(['video/mp4', 'video/webm']);
const MINUTE = 60_000;

const ANDROID_ORIGIN = 'https://appassets.androidplatform.net';
const isAllowedOrigin = (origin) =>
  origin === ANDROID_ORIGIN || /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(origin);

/** This machine or a private network. A forwarded request came through a proxy, so it does not count. */
function isLocalRequest(req) {
  if (req.headers['x-forwarded-for'] || req.headers.forwarded) return false;
  const ip = (req.socket.remoteAddress ?? '').replace(/^::ffff:/, '');
  return ip === '::1' || /^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip) || /^(fe80|f[cd])/i.test(ip);
}

function cleanText(value, max) {
  if (typeof value !== 'string') return '';
  // Control, zero-width and text-direction characters could be used to garble or imitate names.
  const text = value.replace(/[\p{Cc}\u200b\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/gu, ' ').replace(/\s+/g, ' ').trim();
  return [...text].slice(0, max).join('').trim();
}

const looksLike = {
  'video/mp4': (head) => head.subarray(4, 8).toString('latin1') === 'ftyp',
  'video/webm': (head) => head.readUInt32BE(0) === 0x1a45dfa3,
};

export function createApi({ store, live, demo, demoMode, now, lanUrls }) {
  const failedByDevice = createLimiter({ max: 10, windowMs: MINUTE, now });
  const failedByIp = createLimiter({ max: 40, windowMs: MINUTE, now });
  const identitiesByIp = createLimiter({ max: 120, windowMs: MINUTE, now });
  const createdByDevice = createLimiter({ max: 20, windowMs: MINUTE, now });
  const uploading = new Map(); // device id -> uploads in progress
  const tooMany = () => new ApiError(429, 'bad_request', 'Too many tries. Wait a minute, then try again.', { 'Retry-After': '60' });
  const demoAllowed = (req) => demoMode === true || (demoMode === undefined && isLocalRequest(req));

  const bearer = (req) => /^Bearer ([\w-]{20,100})$/.exec(req.headers.authorization ?? '')?.[1];
  function requireDevice(req) {
    const token = bearer(req);
    const device = token && store.deviceByToken(token);
    if (!device) throw new ApiError(401, 'unauthorized', 'This device is not known here yet.');
    return device;
  }
  /** Outsiders get the same answer as for a code that does not exist, so codes cannot be probed here. */
  function requireMember(device, code) {
    const swarm = store.swarm(code);
    const member = swarm && store.member(code, device.id);
    if (!member || member.left_at !== null) throw new ApiError(404, 'not_found', 'No swarm with that code.');
    return swarm;
  }

  async function identity(req, res) {
    const name = cleanText((await readJson(req)).name, 24);
    if (!name) throw new ApiError(400, 'bad_request', 'Tell us your name first.');
    const token = bearer(req);
    const known = token && store.deviceByToken(token);
    if (known) {
      if (known.name !== name) {
        store.renameDevice(known.id, name);
        store.swarmsOf(known.id).forEach(live.broadcast);
      }
      return sendJson(res, 200, { id: known.id, name, token });
    }
    const ip = req.socket.remoteAddress;
    if (identitiesByIp.over(ip)) throw tooMany();
    identitiesByIp.hit(ip);
    sendJson(res, 201, store.addDevice(name));
  }

  async function create(req, res, device) {
    const title = cleanText((await readJson(req)).title, 40) || 'Hangout';
    if (createdByDevice.over(device.id)) throw tooMany();
    createdByDevice.hit(device.id);
    sendJson(res, 201, live.snapshot(store.createSwarm(title, device.id)));
  }

  function join(req, res, device, code) {
    const ip = req.socket.remoteAddress;
    if (failedByDevice.over(device.id) || failedByIp.over(ip)) throw tooMany();
    const fail = (status, errorCode, message) => {
      failedByDevice.hit(device.id);
      failedByIp.hit(ip);
      return new ApiError(status, errorCode, message);
    };
    const swarm = store.swarm(code);
    if (!swarm) throw fail(404, 'not_found', 'No swarm with that code.');
    const member = store.member(code, device.id);
    if (!member || member.left_at !== null) {
      if (swarm.status !== 'live') throw fail(410, 'ended', 'This swarm has ended.');
      if (!store.addMember(code, device.id)) throw fail(409, 'full', 'This swarm is full.');
      live.broadcast(code);
    }
    sendJson(res, 200, live.snapshot(code));
  }

  function leave(req, res, device, code) {
    requireMember(device, code);
    const result = store.leave(code, device.id);
    live.forget(code, device.id);
    if (result === 'deleted') live.closeRoom(code);
    else live.broadcast(code);
    sendJson(res, 200, {});
  }

  function end(req, res, device, code) {
    if (requireMember(device, code).host_id !== device.id) {
      throw new ApiError(403, 'unauthorized', 'Only the host can end this swarm.');
    }
    store.endSwarm(code);
    live.broadcast(code);
    sendJson(res, 200, live.snapshot(code));
  }

  function readClipMeta(req, url) {
    const number = (key) => {
      const raw = url.searchParams.get(key);
      return raw && /^\d+(\.\d+)?$/.test(raw) ? Math.round(Number(raw)) : NaN;
    };
    const meta = {
      mime: (req.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase(),
      durationMs: number('durationMs'), width: number('width'), height: number('height'), takenAt: number('takenAt'),
    };
    const bad = (message, status = 400) => new ApiError(status, 'bad_request', message);
    if (!MIME_ALLOWED.has(meta.mime)) throw bad('Clips must be MP4 or WebM video.', 415);
    if (!(meta.durationMs >= 1000 && meta.durationMs <= 5000)) throw bad('Clips are 1 to 5 seconds long.');
    if (![meta.width, meta.height].every((n) => n >= 16 && n <= 8192)) throw bad('That clip size is not supported.');
    if (!Number.isSafeInteger(meta.takenAt)) throw bad('That clip has no time.');
    if (Number(req.headers['content-length'] ?? 0) > MAX_UPLOAD_BYTES) throw bad('That clip is too large.', 413);
    return meta;
  }

  /** Streams the body to a temporary file with a hard size cap. Returns size and the first bytes. */
  async function receive(req, tmp) {
    const file = await open(tmp, 'wx');
    let size = 0;
    let head = Buffer.alloc(0);
    try {
      for await (const chunk of req.iterator({ destroyOnReturn: false })) {
        size += chunk.length;
        if (size > MAX_UPLOAD_BYTES) throw new ApiError(413, 'bad_request', 'That clip is too large.');
        if (head.length < 16) head = Buffer.concat([head, chunk.subarray(0, 16)]);
        await file.write(chunk);
      }
    } finally {
      await file.close();
    }
    return { size, head };
  }

  async function addClip(req, res, device, code, clientId, url) {
    const swarm = requireMember(device, code);
    const repeat = store.clipByClientId(code, device.id, clientId);
    if (repeat) {
      await drain(req, MAX_UPLOAD_BYTES);
      return sendJson(res, 200, repeat);
    }
    if (swarm.status !== 'live') throw new ApiError(410, 'ended', 'This swarm has ended.');
    const meta = readClipMeta(req, url);
    const overBudget = () => new ApiError(409, 'over_budget', 'That is more than your share of this swarm.');
    if (store.usedMs(code, device.id) + meta.durationMs > SHARE_MS) throw overBudget();
    const active = uploading.get(device.id) ?? 0;
    if (active >= MAX_PARALLEL_UPLOADS) throw new ApiError(429, 'server', 'One moment, still sending.', { 'Retry-After': '1' });
    uploading.set(device.id, active + 1);

    const tmp = store.tmpFile();
    try {
      const { size, head } = await receive(req, tmp);
      if (size < 16 || !looksLike[meta.mime](head)) throw new ApiError(415, 'bad_request', 'That file is not a video.');
      // The world may have changed while the bytes came in. No await from here until the clip is stored.
      const current = requireMember(device, code);
      const twin = store.clipByClientId(code, device.id, clientId);
      if (twin) return sendJson(res, 200, twin);
      // An upload that started before the host ended still counts: nobody loses a moment to bad timing.
      const takenAt = Math.min(Math.max(meta.takenAt, current.created_at), current.ended_at ?? now());
      const clip = store.commitClip(code, device.id, clientId, tmp, { ...meta, size, takenAt });
      if (!clip) throw overBudget();
      live.broadcast(code);
      sendJson(res, 201, clip);
    } finally {
      const left = uploading.get(device.id) - 1;
      if (left) uploading.set(device.id, left);
      else uploading.delete(device.id);
      await rm(tmp, { force: true });
    }
  }

  function removeClip(req, res, device, code, clipId) {
    const swarm = requireMember(device, code);
    const clip = store.clip(code, clipId);
    if (!clip) throw new ApiError(404, 'not_found', 'That clip is not here any more.');
    if (clip.member_id !== device.id) throw new ApiError(403, 'unauthorized', 'You can only remove your own clips.');
    if (swarm.status !== 'ended') throw new ApiError(409, 'bad_request', 'Clips stay until the swarm ends.');
    store.removeClip(clip);
    live.broadcast(code);
    sendJson(res, 200, {});
  }

  async function media(req, res, device, code, clipId) {
    requireMember(device, code);
    const clip = store.clip(code, clipId);
    const headers = clip && { 'Content-Type': clip.mime, 'Cache-Control': 'private, no-store' };
    if (!clip || !(await sendFile(req, res, store.clipFile(clip), headers))) {
      throw new ApiError(404, 'not_found', 'That clip is not here any more.');
    }
  }

  async function demoFriends(req, res, device, code) {
    if (requireMember(device, code).status !== 'live') throw new ApiError(410, 'ended', 'This swarm has ended.');
    if (!demoAllowed(req)) throw new ApiError(403, 'bad_request', 'Demo friends are turned off on this server.');
    if (!(await demo.addFriends(code))) throw new ApiError(409, 'full', 'This swarm is full.');
    sendJson(res, 200, {});
  }

  // Method + shape of the path after /api -> handler. Everything except identity and health needs a device.
  const routes = [
    ['POST', /^\/swarms$/, create],
    ['GET', /^\/swarms\/([^/]+)$/, (req, res, device, code) => {
      requireMember(device, code);
      sendJson(res, 200, live.snapshot(code));
    }],
    ['POST', /^\/swarms\/([^/]+)\/join$/, join],
    ['POST', /^\/swarms\/([^/]+)\/leave$/, leave],
    ['POST', /^\/swarms\/([^/]+)\/end$/, end],
    ['POST', /^\/swarms\/([^/]+)\/demo$/, demoFriends],
    ['GET', /^\/swarms\/([^/]+)\/events$/, (req, res, device, code) => {
      requireMember(device, code);
      live.open(req, res, code, device.id);
    }],
    ['PUT', /^\/swarms\/([^/]+)\/clips\/([\w.-]{1,100})$/, addClip],
    ['DELETE', /^\/swarms\/([^/]+)\/clips\/([\w-]{1,100})$/, removeClip],
    ['GET', /^\/swarms\/([^/]+)\/clips\/([\w-]{1,100})\/media$/, media],
  ];

  async function dispatch(req, res, url) {
    const path = url.pathname.slice('/api'.length);
    if (path === '/health' && req.method === 'GET') {
      return sendJson(res, 200, { ok: true, demo: demoAllowed(req), lanUrls: isLocalRequest(req) ? lanUrls() : [] });
    }
    if (path === '/identity' && req.method === 'POST') return identity(req, res);
    for (const [method, pattern, handler] of routes) {
      const match = method === req.method && pattern.exec(path);
      if (!match) continue;
      const device = requireDevice(req);
      const [, rawCode, id] = match;
      const code = rawCode?.toUpperCase();
      if (code !== undefined && !CODE_PATTERN.test(code)) throw new ApiError(404, 'not_found', 'No swarm with that code.');
      return handler(req, res, device, code, id, url);
    }
    throw new ApiError(404, 'bad_request', 'There is nothing at this address.');
  }

  async function handle(req, res, url) {
    const { origin } = req.headers;
    res.setHeader('Vary', 'Origin');
    if (origin && isAllowedOrigin(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Expose-Headers', 'Content-Range, Retry-After');
      if (req.method === 'OPTIONS') {
        res.writeHead(204, {
          'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE',
          'Access-Control-Allow-Headers': 'Authorization, Content-Type, Range',
          'Access-Control-Allow-Private-Network': 'true',
          'Access-Control-Max-Age': '600',
        }).end();
        return;
      }
    }
    try {
      await dispatch(req, res, url);
    } catch (error) {
      if (res.headersSent || req.destroyed && !req.readableEnded) return void res.destroy();
      const known = error instanceof ApiError;
      if (!known) console.error('Request failed:', req.method, url.pathname, error);
      await drain(req, MAX_UPLOAD_BYTES * 2);
      const { status, code, message, headers } = known ? error
        : new ApiError(500, 'server', 'Something went wrong on our side.');
      sendJson(res, status, { error: { code, message } }, req.readableEnded ? headers : { ...headers, Connection: 'close' });
    }
  }

  return {
    handle,
    prune() { for (const l of [failedByDevice, failedByIp, identitiesByIp, createdByDevice]) l.prune(); },
  };
}
