import { useSyncExternalStore } from 'react';
import { SWARM_SHARE_MS, type Clip, type Film, type FilmFormat, type NetErrorCode, type Recording, type Swarm, type SwarmApi } from '../contracts';
import { budgetOf, chronological, legalDuration } from '../core';
import { createSwarmApi } from '../net';
import { compileExclusive, store } from './store';
import type { KeepResult } from './store';
import { toStorageError } from './db';

/** A clip kept in a swarm. It lives here, on disk, until the server confirms it has it. */
export interface Upload { id: string; code: string; rec: Recording; takenAt: number; failed?: NetErrorCode }
export interface SavedSwarm { code: string; meId: string; swarm: Swarm; film?: Film; filmOf?: string; skipped?: number }
export type Link = 'connecting' | 'live' | 'reconnecting' | 'gone';
export interface SwarmState {
  loaded: boolean;
  swarms: Record<string, SavedSwarm>;
  uploads: Upload[];
  link: Record<string, Link>;
  demoAllowed: boolean;
  lanUrl: string | null;
}
const FATAL: NetErrorCode[] = ['ended', 'over_budget', 'not_found', 'unauthorized', 'bad_request', 'full'];
export const netCode = (e: unknown): NetErrorCode => (e as { code?: NetErrorCode })?.code ?? 'server';

/** Changes whenever the set of clips does, so a late clip or a removed one leads to a fresh film. */
const clipSet = (s: Swarm) => s.clips.map((c) => c.id).sort().join(',');

class SwarmStore {
  private state: SwarmState = { loaded: false, swarms: {}, uploads: [], link: {}, demoAllowed: false, lanUrl: null };
  private subs = new Set<() => void>();
  private api: { base: string; client: SwarmApi } | null = null;
  private pumping: Promise<void> | null = null;
  private retry = 0;
  private wait = 0;
  private media = new Map<string, Promise<Blob>>();
  private films = new Map<string, Promise<boolean>>();
  private keeping: Promise<KeepResult> | null = null;

  get = () => this.state;
  subscribe = (f: () => void) => { this.subs.add(f); return () => { this.subs.delete(f); }; };
  private set(p: Partial<SwarmState>) { this.state = { ...this.state, ...p }; this.subs.forEach((f) => f()); }

  get base() { return store.get().settings.swarmServer.trim(); }
  private get client(): SwarmApi {
    if (this.api?.base !== this.base) this.api = { base: this.base, client: createSwarmApi({ base: this.base }) };
    return this.api.client;
  }

  async load() {
    if (this.state.loaded) return;
    const [saved, uploads] = await Promise.all([store.db.all<SavedSwarm>('swarms'), store.db.all<Upload>('uploads')]);
    this.set({ loaded: true, swarms: Object.fromEntries(saved.map((s) => [s.code, s])), uploads: uploads.sort((a, b) => a.takenAt - b.takenAt) });
    window.addEventListener('online', () => { this.retry = 0; void this.pump(); });
    void this.pump();
  }
  async health() {
    try {
      const url = this.base && !/^https?:/i.test(this.base) ? `${location.protocol}//${this.base}` : this.base;
      const h = await (await fetch(`${url.replace(/\/+$/, '')}/api/health`, { cache: 'no-store' })).json() as { demo?: boolean; lanUrls?: string[] };
      // 192.168.56.x is VirtualBox's private network, which no phone can reach.
      this.set({ demoAllowed: !!h.demo, lanUrl: h.lanUrls?.find((u) => !u.includes('//192.168.56.')) ?? h.lanUrls?.[0] ?? null });
    } catch { /* the lobby says when it cannot connect */ }
  }

  private async save(s: SavedSwarm) {
    this.set({ swarms: { ...this.state.swarms, [s.code]: s } });
    await store.db.put('swarms', s).catch((e) => console.warn('Swarm not stored yet', e));
  }
  private async enter(call: (api: SwarmApi) => Promise<Swarm>): Promise<string> {
    const name = store.get().settings.name.trim() || 'Someone';
    const me = await this.client.identify(name);
    const swarm = await call(this.client);
    await this.save({ ...this.state.swarms[swarm.code], code: swarm.code, meId: me.id, swarm });
    return swarm.code;
  }
  create(title: string) { return this.enter((a) => a.create(title)); }
  join(code: string) { return this.enter((a) => a.join(code)); }

  watch(code: string): () => void {
    this.set({ link: { ...this.state.link, [code]: 'connecting' } });
    const off = this.client.subscribe(code,
      (swarm) => { const s = this.state.swarms[code]; if (s) void this.save({ ...s, swarm }); },
      (link) => { this.set({ link: { ...this.state.link, [code]: link } }); if (link === 'live') { this.retry = 0; void this.pump(); } });
    // The stream ends without a word when the swarm is gone, so look for ourselves now and then.
    const check = () => { void this.refresh(code).then((there) => { if (!there) this.set({ link: { ...this.state.link, [code]: 'gone' } }); }); };
    const early = setTimeout(() => { if (this.state.link[code] !== 'live') check(); }, 5000);
    const often = setInterval(check, 30_000);
    return () => { off(); clearTimeout(early); clearInterval(often); };
  }
  /** Fetches the latest state. False only when the server says it does not have this swarm, or not for us. */
  async refresh(code: string): Promise<boolean> {
    try {
      const swarm = await this.client.get(code);
      const s = this.state.swarms[code];
      if (s) await this.save({ ...s, swarm });
      return true;
    } catch (e) { return !['not_found', 'unauthorized'].includes(netCode(e)); }
  }
  /** Sends what is waiting, then ends it, so the host's last clip makes the film. */
  async end(code: string) {
    await this.pump();
    const swarm = await this.client.end(code);
    const s = this.state.swarms[code];
    if (s) await this.save({ ...s, swarm });
  }
  async leave(code: string) {
    const s = this.state.swarms[code];
    if (s && !s.film) await this.client.leave(code).catch((e) => { if (!FATAL.includes(netCode(e))) throw e; });
    await store.db.tx(['swarms', 'uploads', 'media'], 'readwrite', async (t) => {
      t.del('swarms', code);
      for (const u of this.state.uploads) if (u.code === code) t.del('uploads', u.id);
      for (const c of s?.swarm.clips ?? []) t.del('media', `${code}/${c.id}`);
    });
    const swarms = { ...this.state.swarms };
    delete swarms[code];
    this.set({ swarms, uploads: this.state.uploads.filter((u) => u.code !== code) });
  }
  addFriends(code: string) { return this.client.addDemoFriends(code); }
  async removeClip(code: string, id: string) {
    await this.client.removeClip(code, id);
    const s = this.state.swarms[code];
    if (s) await this.save({ ...s, swarm: { ...s.swarm, clips: s.swarm.clips.filter((c) => c.id !== id) } });
  }

  // ---------- own clips ----------
  /** What this person has spent: what the server has, plus what is still on its way. */
  myClips(code: string): Clip[] {
    const s = this.state.swarms[code];
    if (!s) return [];
    const sent = s.swarm.clips.filter((c) => c.memberId === s.meId);
    const waiting = this.state.uploads.filter((u) => u.code === code && !u.failed);
    return [...sent, ...waiting.map((u) => ({ id: u.id, takenAt: u.takenAt, durationMs: u.rec.durationMs }))]
      .map((c) => ({ id: c.id, takenAt: c.takenAt, durationMs: c.durationMs }) as Clip);
  }
  keepTake(): Promise<KeepResult> { return this.keeping ??= this.keep().finally(() => { this.keeping = null; }); }
  private async keep(): Promise<KeepResult> {
    const take = store.get().pending;
    if (!take?.swarmCode) return { ok: true, clip: null };
    const code = take.swarmCode;
    const s = this.state.swarms[code];
    if (!s || s.swarm.status === 'ended') return { ok: false, problem: 'closed' };
    const budget = budgetOf({ budgetMs: s.swarm.shareMs || SWARM_SHARE_MS }, this.myClips(code).filter((c) => c.id !== take.id));
    if (budget.full) return { ok: false, problem: 'full' };
    const durationMs = legalDuration(take.rec.durationMs, budget.remainingMs);
    if (durationMs === null) return { ok: false, problem: 'too-short' };
    const rec = { ...take.rec, durationMs };
    const up: Upload = { id: take.id, code, rec, takenAt: take.takenAt };
    try {
      await store.takeStored();
      await store.db.tx(['uploads', 'kv'], 'readwrite', async (t) => { t.put('uploads', up); t.del('kv', 'pending'); });
    } catch (e) {
      return { ok: false, problem: toStorageError(e).code === 'quota' ? 'quota' : 'storage' };
    }
    this.set({ uploads: [...this.state.uploads.filter((u) => u.id !== up.id), up] });
    store.set({ pending: null });
    this.retry = 0;
    void this.pump();
    return { ok: true, clip: null };
  }
  async dropUpload(id: string) {
    await store.db.del('uploads', id);
    this.set({ uploads: this.state.uploads.filter((u) => u.id !== id) });
  }
  async retryUpload(id: string) {
    this.set({ uploads: this.state.uploads.map((u) => (u.id === id ? { ...u, failed: undefined } : u)) });
    this.retry = 0;
    await this.pump();
  }
  /** Sends waiting clips one at a time. The clip id makes repeats harmless. */
  private pump(): Promise<void> { return this.pumping ??= this.sendAll().finally(() => { this.pumping = null; }); }
  private async sendAll(): Promise<void> {
      if (!this.state.loaded) return;
      clearTimeout(this.wait);
      for (;;) {
        const up = this.state.uploads.find((u) => !u.failed);
        if (!up) return;
        try {
          const clip = await this.client.addClip(up.code, up.rec, up.takenAt, up.id);
          this.retry = 0;
          await store.db.tx(['uploads', 'media'], 'readwrite', async (t) => { t.del('uploads', up.id); t.put('media', up.rec.blob, `${up.code}/${clip.id}`); }).catch(() => {});
          const s = this.state.swarms[up.code];
          if (s && !s.swarm.clips.some((c) => c.id === clip.id)) await this.save({ ...s, swarm: { ...s.swarm, clips: [...s.swarm.clips, clip] } });
          this.set({ uploads: this.state.uploads.filter((u) => u.id !== up.id) });
        } catch (e) {
          const code = netCode(e);
          if (FATAL.includes(code)) {
            const failed = { ...up, failed: code };
            await store.db.put('uploads', failed).catch(() => {});
            this.set({ uploads: this.state.uploads.map((u) => (u.id === up.id ? failed : u)) });
          } else {
            this.wait = window.setTimeout(() => { void this.pump(); }, Math.min(30_000, 1500 * 2 ** this.retry++));
            return;
          }
        }
      }
  }

  // ---------- media and film ----------
  clipMedia(code: string, id: string): Promise<Blob> {
    const key = `${code}/${id}`;
    let p = this.media.get(key);
    if (!p) {
      p = (async () => {
        const kept = await store.db.get<Blob>('media', key).catch(() => undefined);
        if (kept) return kept;
        const blob = await this.client.media(code, id);
        await store.db.put('media', blob, key).catch(() => {});
        return blob;
      })();
      this.media.set(key, p);
      p.catch(() => this.media.delete(key));
    }
    return p;
  }
  private async segments(s: SavedSwarm, onEach: (p: number) => void) {
    const names = new Map(s.swarm.members.map((m) => [m.id, m.name]));
    const clips = chronological(s.swarm.clips.map((c) => ({ ...c }) as unknown as Clip)) as unknown as Swarm['clips'];
    const out = [];
    for (const [i, c] of clips.entries()) {
      out.push({ blob: await this.clipMedia(s.code, c.id), durationMs: c.durationMs, takenAt: c.takenAt, label: names.get(c.memberId) ?? 'A friend' });
      onEach((i + 1) / clips.length);
    }
    return out;
  }
  needsFilm(code: string) {
    const s = this.state.swarms[code];
    return !!s && s.swarm.status === 'ended' && s.swarm.clips.length > 0 && s.filmOf !== clipSet(s.swarm);
  }
  makeFilm(code: string): Promise<boolean> {
    const running = this.films.get(code);
    if (running) return running;
    const job = `swarm:${code}`;
    const run = (async () => {
      store.setJob(job, { state: 'running', progress: 0 });
      await this.refresh(code); // an upload that was in flight when it ended still belongs in the film
      const s = this.state.swarms[code];
      const segments = await this.segments(s, (p) => store.setJob(job, { state: 'running', progress: p * 0.25 }));
      const r = await compileExclusive(segments, {
        format: '9:16', timestamps: store.get().settings.timestamps, title: s.swarm.title,
        onProgress: (p) => store.setJob(job, { state: 'running', progress: 0.25 + p * 0.75 }),
      });
      const latest = this.state.swarms[code] ?? s;
      const done = { ...latest, film: r.film, filmOf: clipSet(s.swarm), skipped: r.skipped.length };
      await store.db.put('swarms', done);
      this.set({ swarms: { ...this.state.swarms, [code]: done } });
      store.setJob(job, null);
      return true;
    })().catch((e) => {
      console.error('Swarm film failed', e);
      store.setJob(job, { state: 'failed', progress: 0 });
      return false;
    }).finally(() => { this.films.delete(code); });
    this.films.set(code, run);
    return run;
  }
  async filmAs(code: string, format: FilmFormat, onProgress: (p: number) => void, signal: AbortSignal): Promise<Film> {
    const s = this.state.swarms[code];
    if (s.film?.format === format) return s.film;
    return store.cachedExport(`swarm:${code}|${s.filmOf}|${format}`, async () => compileExclusive(
      await this.segments(s, (p) => onProgress(p * 0.1)),
      { format, timestamps: store.get().settings.timestamps, title: s.swarm.title, onProgress: (p) => onProgress(0.1 + p * 0.9), signal },
    ));
  }
  /** Links must open on a friend's phone, so localhost is replaced by this computer's network address. */
  inviteLink(code: string) {
    const web = /^https?:$/.test(location.protocol) && !window.DayflyNative;
    const server = this.base ? (/^https?:/i.test(this.base) ? this.base : `https://${this.base}`) : '';
    let root = web && !server ? location.origin + location.pathname : `${server.replace(/\/+$/, '')}/`;
    if (/^(localhost|127\.0\.0\.1|\[::1\])$/.test(new URL(root, location.href).hostname) && this.state.lanUrl) root = `${this.state.lanUrl}/`;
    return `${root}#/s/${code}`;
  }
}
export const swarms = new SwarmStore();
export function useSwarms<T>(select: (s: SwarmState) => T): T { return useSyncExternalStore(swarms.subscribe, () => select(swarms.get())); }
/** Everyone in a swarm shares one timeline, so it uses real time even inside a simulated day. */
export const swarmNow = () => Date.now();
