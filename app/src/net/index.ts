/** Client for the Swarm API. See server/README.md for the endpoints. */
import type { Identity, NetErrorCode, Recording, Swarm, SwarmApi, SwarmClip } from '../contracts';

export class NetError extends Error {
  readonly code: NetErrorCode;
  /** HTTP status, 0 when the server was not reached */
  readonly status: number;
  constructor(code: NetErrorCode, message: string, status = 0) {
    super(message);
    this.name = 'NetError';
    this.code = code;
    this.status = status;
  }
}

export interface SwarmApiOptions {
  /** '' = same origin, otherwise e.g. 'https://192.168.1.20:4831' */
  base: string;
  /** waits between tries of uploads and downloads */
  retryDelaysMs?: number[];
  /** reconnect when a live stream has been silent this long (the server sends a heartbeat every 15 s) */
  silenceMs?: number;
  storage?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
}

const MAX_UPLOAD_BYTES = 30 * 1024 * 1024; // same cap as the server
const CODES: readonly NetErrorCode[] = [
  'offline', 'not_found', 'full', 'ended', 'over_budget', 'unauthorized', 'bad_request', 'server',
];
const OFFLINE = 'Could not reach the swarm. Check your connection.';

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
/** a little randomness, so a room full of phones does not reconnect in lockstep */
const jitter = (ms: number) => ms * (0.75 + Math.random() * 0.5);

function normaliseBase(base: string): string {
  const trimmed = base.trim().replace(/\/+$/, '');
  if (!trimmed || /^https?:\/\//i.test(trimmed)) return trimmed;
  return `${globalThis.location?.protocol === 'https:' ? 'https' : 'http'}://${trimmed}`;
}

function defaultStorage(): NonNullable<SwarmApiOptions['storage']> {
  const memory = new Map<string, string>();
  const fallback = {
    getItem: (k: string) => memory.get(k) ?? null,
    setItem: (k: string, v: string) => void memory.set(k, v),
    removeItem: (k: string) => void memory.delete(k),
  };
  try {
    return globalThis.localStorage ?? fallback;
  } catch {
    return fallback; // storage blocked by the browser
  }
}

async function toNetError(res: Response): Promise<NetError> {
  const fallback: NetErrorCode = res.status === 401 || res.status === 403 ? 'unauthorized'
    : res.status === 404 ? 'not_found' : res.status >= 500 ? 'server' : 'bad_request';
  const body = await res.json().catch(() => null) as { error?: { code?: NetErrorCode; message?: string } } | null;
  const code = body?.error?.code;
  return new NetError(code && CODES.includes(code) ? code : fallback, body?.error?.message ?? 'Something went wrong.', res.status);
}

const worthRetrying = (e: unknown) =>
  e instanceof NetError && (e.code === 'offline' || e.status >= 500 || e.status === 429);

/** Splits an event stream into events. Comments (heartbeats) are dropped. */
async function readEvents(body: ReadableStream<Uint8Array>, onBytes: () => void, onEvent: (event: string, data: string) => void) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return;
    onBytes();
    buffer += decoder.decode(value, { stream: true });
    let cut: number;
    while ((cut = buffer.indexOf('\n\n')) >= 0) {
      const lines = buffer.slice(0, cut).split('\n');
      buffer = buffer.slice(cut + 2);
      const field = (name: string) => lines.filter((l) => l.startsWith(`${name}: `)).map((l) => l.slice(name.length + 2)).join('\n');
      const data = field('data');
      if (data) onEvent(field('event') || 'message', data);
    }
  }
}

export function createSwarmApi(options: SwarmApiOptions): SwarmApi {
  const base = normaliseBase(options.base);
  const retryDelays = options.retryDelaysMs ?? [500, 1500, 4000, 8000];
  const silenceMs = options.silenceMs ?? 40_000;
  const storage = options.storage ?? defaultStorage();
  const storageKey = `dayfly.identity:${base}`; // a token only ever goes to the server that issued it

  const loadIdentity = (): Identity | null => {
    try {
      const saved = JSON.parse(storage.getItem(storageKey) ?? 'null') as Identity | null;
      return saved?.token ? saved : null;
    } catch {
      return null;
    }
  };

  async function send(path: string, init: RequestInit = {}, timeoutMs = 12_000): Promise<Response> {
    const headers = new Headers(init.headers);
    const token = loadIdentity()?.token;
    if (token) headers.set('Authorization', `Bearer ${token}`);
    let res: Response;
    try {
      res = await fetch(`${base}/api${path}`, { ...init, headers, cache: 'no-store', signal: AbortSignal.timeout(timeoutMs) });
    } catch {
      throw new NetError('offline', OFFLINE);
    }
    if (!res.ok) throw await toNetError(res);
    return res;
  }

  /** Reading the body can fail half way too, for example when the phone loses its network. */
  async function body<T>(res: Response, kind: 'json' | 'blob'): Promise<T> {
    try {
      return await res[kind]() as T;
    } catch {
      throw new NetError('offline', OFFLINE);
    }
  }
  const json = async <T>(path: string, init?: RequestInit) => body<T>(await send(path, init), 'json');
  const post = <T>(path: string, data: object = {}) =>
    json<T>(path, { method: 'POST', body: JSON.stringify(data), headers: { 'Content-Type': 'application/json' } });

  async function withRetry<T>(run: () => Promise<T>): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      try {
        return await run();
      } catch (error) {
        if (attempt >= retryDelays.length || !worthRetrying(error)) throw error;
        await sleep(jitter(retryDelays[attempt]!));
      }
    }
  }

  async function identify(name: string): Promise<Identity> {
    const identity = await post<Identity>('/identity', { name });
    try { storage.setItem(storageKey, JSON.stringify(identity)); } catch { /* storage full or blocked */ }
    return identity;
  }

  /** If the server no longer knows this device (its data was cleared), introduce ourselves again, once. */
  async function introduced<T>(run: () => Promise<T>): Promise<T> {
    try {
      return await run();
    } catch (error) {
      const name = loadIdentity()?.name;
      if (!(error instanceof NetError) || error.status !== 401 || !name) throw error;
      await identify(name);
      return run();
    }
  }

  const swarmPath = (code: string) => `/swarms/${encodeURIComponent(code.toUpperCase().replace(/[^A-Z0-9]/g, '') || '-')}`;
  const clipPath = (code: string, id: string) => `${swarmPath(code)}/clips/${encodeURIComponent(id)}`;

  function subscribe(code: string, onChange: (s: Swarm) => void, onStatus?: (s: 'live' | 'reconnecting') => void): () => void {
    let stopped = false;
    let failures = 0;
    let status: 'live' | 'reconnecting' | undefined;
    let connection: AbortController | undefined;
    let wake: (() => void) | undefined; // cuts the wait between tries short
    const report = (next: 'live' | 'reconnecting') => {
      if (!stopped && status !== next) onStatus?.(status = next);
    };

    async function connect(): Promise<void> {
      const current = connection = new AbortController();
      let watchdog = setTimeout(() => current.abort(), silenceMs);
      const alive = () => {
        clearTimeout(watchdog);
        watchdog = setTimeout(() => current.abort(), silenceMs);
      };
      try {
        const token = loadIdentity()?.token ?? '';
        const res = await fetch(`${base}/api${swarmPath(code)}/events`, {
          headers: { Authorization: `Bearer ${token}` }, cache: 'no-store', signal: current.signal,
        });
        if (!res.ok || !res.body) {
          // Not a member, unknown device or expired: trying again cannot help.
          if (res.status === 401 || res.status === 404) stopped = true;
          return;
        }
        await readEvents(res.body, alive, (event, data) => {
          if (stopped) return;
          if (event === 'gone') {
            stopped = true;
          } else if (event === 'swarm') {
            failures = 0;
            report('live');
            onChange(JSON.parse(data) as Swarm);
          }
        });
      } finally {
        clearTimeout(watchdog);
        current.abort();
      }
    }

    const onOnline = () => wake?.();
    globalThis.addEventListener?.('online', onOnline);
    const cleanUp = () => globalThis.removeEventListener?.('online', onOnline);

    void (async () => {
      while (!stopped) {
        await connect().catch(() => { /* network trouble or silence: go round again */ });
        if (stopped) break;
        report('reconnecting');
        const wait = jitter(Math.min(10_000, 400 * 2 ** failures++));
        await new Promise<void>((resolve) => {
          const timer = setTimeout(resolve, wait);
          wake = () => { clearTimeout(timer); resolve(); };
        });
      }
      cleanUp();
    })();

    return () => {
      stopped = true;
      connection?.abort();
      wake?.();
      cleanUp();
    };
  }

  return {
    identify,
    create: (title) => introduced(() => post<Swarm>('/swarms', { title })),
    join: (code) => introduced(() => post<Swarm>(`${swarmPath(code)}/join`)),
    get: (code) => json<Swarm>(swarmPath(code)),
    leave: async (code) => { await post(`${swarmPath(code)}/leave`); },
    end: (code) => post<Swarm>(`${swarmPath(code)}/end`),

    async addClip(code: string, rec: Recording, takenAt: number, clientClipId: string): Promise<SwarmClip> {
      if (rec.blob.size > MAX_UPLOAD_BYTES) throw new NetError('bad_request', 'That clip is too large.');
      const meta = new URLSearchParams({
        takenAt: String(Math.round(takenAt)), durationMs: String(Math.round(rec.durationMs)),
        width: String(rec.width), height: String(rec.height),
      });
      // Safe to repeat: the server recognises clientClipId and stores the clip once.
      return withRetry(async () => body<SwarmClip>(await send(`${clipPath(code, clientClipId)}?${meta}`, {
        method: 'PUT', body: rec.blob, headers: { 'Content-Type': rec.mime || rec.blob.type },
      }, 90_000), 'json'));
    },
    removeClip: async (code, clipId) => { await json(clipPath(code, clipId), { method: 'DELETE' }); },
    media: (code, clipId) =>
      withRetry(async () => body<Blob>(await send(`${clipPath(code, clipId)}/media`, {}, 60_000), 'blob')),
    subscribe,
    addDemoFriends: async (code) => { await post(`${swarmPath(code)}/demo`); },
  };
}
