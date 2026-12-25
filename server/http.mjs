// Small HTTP helpers shared by the API and the static server.
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { pipeline } from 'node:stream/promises';

/** An error the client is allowed to see. `code` is a NetErrorCode from contracts.ts. */
export class ApiError extends Error {
  constructor(status, code, message, headers = {}) {
    super(message);
    this.status = status;
    this.code = code;
    this.headers = headers;
  }
}

export function sendJson(res, status, body, headers = {}) {
  const data = Buffer.from(JSON.stringify(body));
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': data.length,
    'Cache-Control': 'no-store',
    ...headers,
  });
  res.end(data);
}

const JSON_LIMIT = 16 * 1024;

export async function readJson(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > JSON_LIMIT) {
      await drain(req, 1024 * 1024);
      throw new ApiError(413, 'bad_request', 'That request is too large.', { Connection: 'close' });
    }
    chunks.push(chunk);
  }
  if (!size) return {};
  try {
    const value = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (value && typeof value === 'object' && !Array.isArray(value)) return value;
  } catch { /* reported below */ }
  throw new ApiError(400, 'bad_request', 'That request could not be read.');
}

/** Read and discard the rest of a body, so the client gets our answer and not a connection reset. */
export async function drain(req, maxBytes) {
  // After a `for await` loop stops early, the stream needs one turn before resume() works again.
  await new Promise(setImmediate);
  if (req.readableEnded || req.destroyed) return;
  return new Promise((resolve) => {
    let seen = 0;
    const done = () => {
      req.off('data', onData);
      req.off('end', done);
      req.off('close', done);
      req.off('error', done);
      resolve();
    };
    const onData = (chunk) => { if ((seen += chunk.length) > maxBytes) { req.pause(); done(); } };
    req.on('data', onData).on('end', done).on('close', done).on('error', done);
    req.resume();
  });
}

/** 'all' = no (usable) range, null = not satisfiable. Multiple ranges get the whole file, which is allowed. */
export function parseRange(header, size) {
  const m = /^bytes=(\d*)-(\d*)$/.exec(header ?? '');
  if (!m || (!m[1] && !m[2])) return 'all';
  let start;
  let end;
  if (!m[1]) {
    if (Number(m[2]) === 0) return null;
    start = Math.max(0, size - Number(m[2]));
    end = size - 1;
  } else {
    start = Number(m[1]);
    end = m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
    if (m[2] && Number(m[2]) < start) return 'all';
  }
  return start >= size ? null : { start, end };
}

/** Sends a file with ETag, Range and HEAD support. Returns false when it does not exist. */
export async function sendFile(req, res, file, headers) {
  const info = await stat(file).catch(() => null);
  if (!info?.isFile()) return false;
  const etag = `"${info.size.toString(36)}-${Math.floor(info.mtimeMs).toString(36)}"`;
  const base = { ...headers, ETag: etag, 'Accept-Ranges': 'bytes' };
  if (req.headers['if-none-match'] === etag) {
    res.writeHead(304, base).end();
    return true;
  }
  const usable = !req.headers['if-range'] || req.headers['if-range'] === etag;
  const range = usable ? parseRange(req.headers.range, info.size) : 'all';
  if (range === null) {
    res.writeHead(416, { ...base, 'Content-Range': `bytes */${info.size}` }).end();
    return true;
  }
  const partial = range !== 'all';
  const { start, end } = partial ? range : { start: 0, end: info.size - 1 };
  res.writeHead(partial ? 206 : 200, {
    ...base,
    'Content-Length': end - start + 1,
    ...(partial && { 'Content-Range': `bytes ${start}-${end}/${info.size}` }),
  });
  if (req.method === 'HEAD' || info.size === 0) {
    res.end();
    return true;
  }
  // Seeking and closing a video aborts requests all the time; that is not an error.
  await pipeline(createReadStream(file, { start, end }), res).catch(() => res.destroy());
  return true;
}

/** Sliding window limiter kept in memory. hit() records, over() only looks. */
export function createLimiter({ max, windowMs, now }) {
  const hits = new Map();
  const recent = (key) => {
    const list = (hits.get(key) ?? []).filter((t) => t > now() - windowMs);
    if (list.length) hits.set(key, list);
    else hits.delete(key);
    return list;
  };
  return {
    over: (key) => recent(key).length >= max,
    hit(key) { hits.set(key, [...recent(key), now()]); },
    prune() { for (const key of [...hits.keys()]) recent(key); },
  };
}
