import { useSyncExternalStore } from 'react';
import { DEFAULT_BUDGET_MS } from '../contracts';
import type { Clip, CompileOptions, CompileResult, Day, DayKey, Facing, Film, FilmFormat, FilmSegment, Nudge, Recording, SampleClip, Settings } from '../contracts';
import { budgetOf, canRecord, chronological, dayBounds, dayKeyOf, legalDuration, nudgeAfterClip, nudgeIdle, shouldAutoSeal, transition } from '../core';
import { AppClock } from './clock';
import { Db, StorageError, toStorageError } from './db';
import { isSim, isTest } from './env';
import { applyFeedback } from './feedback';
import { keepAwake, scheduleSealReminder } from './native';

export const DEFAULT_SETTINGS: Settings = {
  name: '', onboarded: false, countdownSec: 3, budgetSec: 30, sealHour: 21,
  timestamps: true, nudges: true, haptics: true, sounds: true, swarmServer: '',
};

/** A recorded take waiting for Keep or Retake. Stored too, so a crash or a stray back swipe never loses it. */
export interface PendingTake { id: string; rec: Recording; takenAt: number; facing: Facing; swarmCode?: string }
export interface Job { state: 'running' | 'failed'; progress: number; /** not one clip could be read */ unreadable?: boolean }
export type KeepProblem = 'quota' | 'storage' | 'full' | 'closed' | 'too-short';
export type KeepResult = { ok: true; clip: Clip | null } | { ok: false; problem: KeepProblem };
class KeepError extends Error { problem: KeepProblem; constructor(p: KeepProblem) { super(p); this.problem = p; } }

export interface AppState {
  phase: 'loading' | 'ready' | 'blocked';
  settings: Settings;
  now: number;
  today: DayKey;
  days: Record<DayKey, Day>;
  clips: Record<DayKey, Clip[]>;
  pending: PendingTake | null;
  capturing: boolean;
  jobs: Record<string, Job>;
  skipped: Record<string, number>;
  nudge: Nudge | null;
  autoSealed: DayKey | null;
  toast: { id: number; text: string } | null;
  samples: SampleClip[];
  /** The sample the simulated camera is pointed at. */
  simSample: string | null;
}

/** The film maker is large and only needed at the end of a day, so it loads on demand. */
const video = () => import('../video');
const EMPTY: Clip[] = [];
const MAX_AUTO_ATTEMPTS = 3;
const MIN = 60_000;

export const newId = () => crypto.randomUUID?.() ?? [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');

/** One film at a time: compiling is the heaviest thing the app does. */
let compileChain: Promise<unknown> = Promise.resolve();
export function compileExclusive(segments: FilmSegment[], opts: CompileOptions): Promise<CompileResult> {
  const run = compileChain.then(async () => {
    opts.signal?.throwIfAborted();
    const release = keepAwake();
    try { return await (await video()).compile(segments, opts); } finally { release(); }
  });
  compileChain = run.catch(() => {});
  return run;
}

export class AppStore {
  readonly clock = new AppClock(isSim || isTest);
  db!: Db;
  private state: AppState;
  private subs = new Set<() => void>();
  private channel = 'BroadcastChannel' in window ? new BroadcastChannel(isSim ? 'dayfly-sim' : 'dayfly') : null;
  private keeping: Promise<KeepResult> | null = null;
  private sealing = new Map<DayKey, Promise<boolean>>();
  private exports = new Map<string, Film>();
  private housekeepingRun: Promise<void> | null = null;
  private pendingWrite: Promise<unknown> = Promise.resolve();
  private toastId = 0;

  constructor() {
    const now = this.clock.now();
    this.state = {
      phase: 'loading', settings: DEFAULT_SETTINGS, now, today: dayKeyOf(now), days: {}, clips: {}, pending: null, capturing: false,
      jobs: {}, skipped: {}, nudge: null, autoSealed: null, toast: null, samples: [], simSample: null,
    };
  }
  get = () => this.state;
  subscribe = (f: () => void) => { this.subs.add(f); return () => { this.subs.delete(f); }; };
  set(patch: Partial<AppState>) { this.state = { ...this.state, ...patch }; this.subs.forEach((f) => f()); }

  // ---------- lifecycle ----------
  async init(): Promise<void> {
    this.set({ phase: 'loading' });
    try {
      this.db = await Db.open(isSim ? 'dayfly-sim' : 'dayfly');
      const saved = await this.db.get<Partial<Settings>>('kv', 'settings');
      const settings = { ...DEFAULT_SETTINGS, ...(isSim ? { onboarded: true, name: 'You' } : {}), ...saved };
      if (isSim) {
        await this.loadSamples().catch(() => {});
        const at = await this.db.get<number>('kv', 'simNow');
        this.clock.set(at ?? this.simMorning(dayKeyOf(Date.now())));
        this.set({ simSample: (await this.db.get<string>('kv', 'simSample')) ?? null });
      }
      const pending = (await this.db.get<PendingTake>('kv', 'pending')) ?? null;
      applyFeedback(settings);
      this.set({ settings, pending });
      await this.reload();
      await this.ensureToday();
      this.lastIdle = (await this.db.get<string>('kv', 'lastIdle')) ?? '';
      this.set({ phase: 'ready' });
      this.idleNudge();
      if (settings.onboarded) this.syncReminder();
    } catch (e) {
      console.error('Dayfly could not open its storage', e);
      this.set({ phase: 'blocked' });
      return;
    }
    if (this.channel) this.channel.onmessage = () => { void this.reload(); void this.rereadSettings(); };
    this.clock.onJump(() => { void this.tick(); });
    setInterval(() => { void this.tick(); }, 10_000);
    document.addEventListener('visibilitychange', () => { void this.tick(); });
    void this.housekeeping();
  }

  private async reload() {
    const { days, clips } = await this.db.tx(['days', 'clips'], 'readonly', async (t) => ({
      days: await t.all<Day>('days'), clips: await t.all<Clip>('clips'),
    }));
    const byDay: Record<DayKey, Clip[]> = {};
    for (const c of clips.sort((a, b) => a.takenAt - b.takenAt || (a.id < b.id ? -1 : 1))) (byDay[c.dayKey] ??= []).push(c);
    this.set({ days: Object.fromEntries(days.map((d) => [d.key, d])), clips: byDay });
  }
  private changed() { this.channel?.postMessage(1); }

  private newDay(key: DayKey): Day {
    return { key, budgetMs: (this.state.settings.budgetSec * 1000) || DEFAULT_BUDGET_MS, status: 'open' };
  }
  /** The day record is written as the day begins, which is what fixes its budget. */
  private async ensureToday() {
    const now = this.clock.now();
    const today = dayKeyOf(now);
    if (!this.state.days[today]) {
      const day = await this.db.tx(['days'], 'readwrite', async (t) => {
        const found = await t.get<Day>('days', today);
        if (found) return found;
        const d = this.newDay(today);
        t.put('days', d);
        return d;
      }).catch((e) => { console.warn('Could not write the new day yet', e); return this.newDay(today); });
      this.set({ days: { ...this.state.days, [today]: day } });
    }
    this.set({ now, today, ...(today === this.state.today ? {} : { nudge: null }) }); // yesterday's line is not true today
  }
  async tick() {
    if (this.state.phase !== 'ready') return;
    await this.ensureToday();
    if (isSim) await this.db.put('kv', this.clock.now(), 'simNow').catch(() => {});
    this.idleNudge();
    void this.housekeeping();
  }
  private lastIdle = '';
  /** At most once per situation and day, and never over something else. */
  private idleNudge() {
    const { settings, days, clips, today, nudge, capturing, pending } = this.state;
    if (!settings.nudges || !settings.onboarded || nudge || capturing || pending || document.hidden || days[today]?.status !== 'open') return;
    const mine = clips[today] ?? EMPTY;
    const n = nudgeIdle(budgetOf(days[today], mine), this.clock.now(), mine.at(-1)?.takenAt ?? null, settings.sealHour);
    const id = n && `${today}:${n.id}`;
    if (!n || !id || id === this.lastIdle) return;
    this.lastIdle = id;
    void this.db.put('kv', id, 'lastIdle').catch(() => {});
    this.set({ nudge: n });
  }

  /** Closes earlier days nobody reviewed. Safe to interrupt: a day changes only once its film is stored. */
  housekeeping(): Promise<void> {
    return this.housekeepingRun ??= this.closeOldDays().catch((e) => console.warn('Closing old days', e)).finally(() => { this.housekeepingRun = null; });
  }
  private async closeOldDays() {
    if (document.hidden) return; // making a film may need a visible page
    const due = Object.values(this.state.days).filter((d) => shouldAutoSeal(d, this.clock.now())).sort((a, b) => (a.key < b.key ? -1 : 1));
    for (const day of due) {
      // A take still waiting for an answer may belong to that day.
      if (this.state.capturing || this.state.pending) return;
      if (this.state.jobs[day.key]) continue;
      const clips = chronological(this.state.clips[day.key] ?? EMPTY);
      if (clips.length) {
        const attempts = (await this.db.get<number>('kv', `attempts:${day.key}`)) ?? 0;
        if (attempts >= MAX_AUTO_ATTEMPTS) { this.setJob(day.key, { state: 'failed', progress: 0 }); continue; }
        await this.db.put('kv', attempts + 1, `attempts:${day.key}`);
      }
      const ok = await this.seal(day.key);
      if (ok && clips.length) this.set({ autoSealed: day.key });
    }
  }

  // ---------- capture ----------
  setCapturing(on: boolean) { if (on !== this.state.capturing) this.set({ capturing: on, ...(on ? { nudge: null } : {}) }); }

  offerTake(take: PendingTake) {
    this.set({ pending: take });
    this.pendingWrite = this.db.put('kv', take, 'pending').catch((e) => console.warn('Take held in memory only', e));
  }
  /** Resolves once the take on offer has been written, so a later delete cannot be overtaken by it. */
  takeStored() { return this.pendingWrite; }
  async discardTake() {
    if (this.keeping) return;
    this.set({ pending: null });
    await this.pendingWrite;
    if (this.state.pending) return; // a new take has already replaced it
    await this.db.del('kv', 'pending').catch(() => {});
    void this.housekeeping();
  }
  /** Double taps share one promise, so a clip can only be charged once. */
  keepTake(): Promise<KeepResult> {
    return this.keeping ??= this.keep().finally(() => { this.keeping = null; });
  }
  private async keep(): Promise<KeepResult> {
    const take = this.state.pending;
    if (!take || take.swarmCode) return { ok: true, clip: null };
    await this.pendingWrite;
    const key = dayKeyOf(take.takenAt);
    try {
      const { day, clip } = await this.db.tx(['days', 'clips', 'kv'], 'readwrite', async (t) => {
        const day = (await t.get<Day>('days', key)) ?? this.newDay(key);
        const clips = await t.byDay<Clip>(key);
        const already = clips.find((c) => c.id === take.id);
        if (already) { t.del('kv', 'pending'); return { day, clip: already }; }
        const can = canRecord(day, clips);
        if (!can.ok) throw new KeepError(can.reason === 'full' ? 'full' : 'closed');
        const durationMs = legalDuration(take.rec.durationMs, budgetOf(day, clips).remainingMs);
        if (durationMs === null) throw new KeepError('too-short');
        const { blob, mime, width, height, poster } = take.rec;
        const clip: Clip = { id: take.id, dayKey: key, takenAt: take.takenAt, durationMs, width, height, facing: take.facing, mime, blob, poster };
        t.put('days', day);
        t.put('clips', clip);
        t.del('kv', 'pending');
        return { day, clip };
      });
      const clips = [...(this.state.clips[key] ?? EMPTY).filter((c) => c.id !== clip.id), clip].sort((a, b) => a.takenAt - b.takenAt);
      this.set({
        pending: null, days: { ...this.state.days, [key]: day }, clips: { ...this.state.clips, [key]: clips },
        nudge: this.state.settings.nudges ? nudgeAfterClip(budgetOf(day, clips), this.clock.now(), this.state.settings.sealHour) : null,
      });
      this.changed();
      if (!isSim) void navigator.storage?.persist?.().catch(() => false);
      if (Object.values(this.state.clips).flat().length === 1) setTimeout(() => this.syncReminder(), 3500);
      return { ok: true, clip };
    } catch (e) {
      if (e instanceof KeepError) return { ok: false, problem: e.problem };
      console.warn('Keeping failed', e);
      return { ok: false, problem: toStorageError(e).code === 'quota' ? 'quota' : 'storage' };
    }
  }

  // ---------- the end of the day ----------
  private async changeDay(key: DayKey, change: (d: Day) => Day) {
    const day = await this.db.tx(['days'], 'readwrite', async (t) => {
      const d = await t.get<Day>('days', key);
      if (!d) throw new StorageError('failed');
      const next = change(d);
      if (next !== d) t.put('days', next);
      return next;
    });
    this.set({ days: { ...this.state.days, [key]: day } });
    this.changed();
    return day;
  }
  startReview(key: DayKey) { this.set({ nudge: null }); return this.changeDay(key, (d) => (d.status === 'open' ? transition(d, 'reviewing') : d)); }
  async reopen(key: DayKey) {
    if (this.sealing.has(key)) return;
    await this.changeDay(key, (d) => (d.status === 'reviewing' ? transition(d, 'open') : d));
  }

  async setRemoved(clip: Clip, removed: boolean) {
    if (this.sealing.has(clip.dayKey)) return;
    const next = await this.db.tx(['days', 'clips'], 'readwrite', async (t) => {
      const day = await t.get<Day>('days', clip.dayKey);
      const c = await t.get<Clip>('clips', clip.id);
      if (!c || day?.status !== 'reviewing') return null;
      const n = { ...c, removed };
      t.put('clips', n);
      return n;
    });
    if (!next) return;
    this.set({ clips: { ...this.state.clips, [clip.dayKey]: this.state.clips[clip.dayKey].map((c) => (c.id === next.id ? next : c)) } });
    this.changed();
  }

  setJob(key: string, job: Job | null) {
    const jobs = { ...this.state.jobs };
    if (job) jobs[key] = job; else delete jobs[key];
    this.set({ jobs });
  }

  /** Makes the film and closes the day. Resolves false if it failed, with every clip untouched. */
  seal(key: DayKey): Promise<boolean> {
    const running = this.sealing.get(key);
    if (running) return running;
    this.setJob(key, { state: 'running', progress: 0 }); // at once, so no screen can mistake this day for an idle one
    const work = () => this.doSeal(key);
    const run = (navigator.locks ? navigator.locks.request(`seal:${isSim ? 'sim:' : ''}${key}`, work) as Promise<boolean> : work())
      .then((ok) => { this.setJob(key, null); return ok; }, (e) => {
        console.error('Making the film failed', e);
        this.setJob(key, { state: 'failed', progress: 0, unreadable: (e as Error).name === 'NothingToFilm' });
        return false;
      })
      .finally(() => { this.sealing.delete(key); });
    this.sealing.set(key, run);
    return run;
  }
  private async doSeal(key: DayKey): Promise<boolean> {
    const day = await this.startReview(key);
    if (day.status === 'sealed') return true;
    const clips = chronological(await this.db.tx(['clips'], 'readonly', (t) => t.byDay<Clip>(key)));
    let film: Film | undefined;
    if (clips.length) {
      const r = await compileExclusive(this.segments(clips), { ...this.filmOptions(key, '9:16'), onProgress: (progress) => this.setJob(key, { state: 'running', progress }) });
      film = r.film;
      if (r.skipped.length) this.set({ skipped: { ...this.state.skipped, [key]: r.skipped.length } });
    }
    await this.changeDay(key, (d) => (d.status === 'sealed' ? d : { ...transition(d, 'sealed'), film }));
    await this.db.del('kv', `attempts:${key}`).catch(() => {});
    return true;
  }
  private segments(clips: Clip[]): FilmSegment[] { return clips.map(({ blob, durationMs, takenAt }) => ({ blob, durationMs, takenAt })); }
  private filmOptions(key: DayKey, format: FilmFormat) {
    return { format, timestamps: this.state.settings.timestamps, title: new Date(dayBounds(key).start).toLocaleDateString('en-GB', { weekday: 'long' }) };
  }

  /** The master, or another shape of it made from the original clips. Recent shapes are remembered until the app closes. */
  async filmAs(key: DayKey, format: FilmFormat, onProgress: (p: number) => void, signal: AbortSignal): Promise<Film> {
    const master = this.state.days[key]?.film;
    if (master && master.format === format) return master;
    return this.cachedExport(`${key}|${format}`, () => compileExclusive(this.segments(chronological(this.state.clips[key] ?? EMPTY)), { ...this.filmOptions(key, format), onProgress, signal }));
  }
  async cachedExport(id: string, make: () => Promise<CompileResult>): Promise<Film> {
    const hit = this.exports.get(id);
    if (hit) return hit;
    const { film } = await make();
    this.exports.set(id, film);
    while (this.exports.size > 3) this.exports.delete(this.exports.keys().next().value!);
    return film;
  }

  /** Deletes a finished day. Today stays closed afterwards, so deleting is not a way to get seconds back. */
  async deleteDay(key: DayKey) {
    if (this.sealing.has(key)) return;
    await this.db.tx(['days', 'clips'], 'readwrite', async (t) => {
      const day = await t.get<Day>('days', key);
      for (const c of await t.byDay<Clip>(key)) t.del('clips', c.id);
      if (key === this.state.today && day) t.put('days', { key, budgetMs: day.budgetMs, status: 'sealed' } satisfies Day);
      else t.del('days', key);
    });
    for (const id of [...this.exports.keys()]) if (id.startsWith(key)) this.exports.delete(id);
    if (this.state.autoSealed === key) this.set({ autoSealed: null });
    this.setJob(key, null);
    await this.reload();
    this.changed();
  }

  // ---------- settings ----------
  async updateSettings(patch: Partial<Settings>) {
    const before = this.state.settings;
    const settings = { ...before, ...patch };
    this.set({ settings });
    applyFeedback(settings);
    try {
      // On top of what is stored, not of what this tab remembers: another tab may have changed something else.
      await this.db.tx(['kv'], 'readwrite', async (t) => t.put('kv', { ...before, ...await t.get<Partial<Settings>>('kv', 'settings'), ...patch }, 'settings'));
      this.changed();
    }
    catch (e) { this.set({ settings: before }); applyFeedback(before); this.say('That setting could not be saved.'); throw toStorageError(e); }
    if (settings.onboarded && (settings.sealHour !== before.sealHour || settings.nudges !== before.nudges || !before.onboarded)) this.syncReminder();
  }
  private async rereadSettings() {
    const saved = await this.db.get<Partial<Settings>>('kv', 'settings').catch(() => undefined);
    if (!saved) return;
    this.set({ settings: { ...this.state.settings, ...saved } });
    applyFeedback(this.state.settings);
  }
  /** Waits for a first kept clip: the phone asks for permission here, and by then the reason is obvious. */
  private syncReminder() {
    const { settings: { nudges, sealHour }, clips } = this.state;
    if (Object.values(clips).some((c) => c.length)) scheduleSealReminder(nudges ? sealHour : -1);
  }
  say(text: string) { this.set({ toast: { id: ++this.toastId, text } }); }

  // ---------- simulated day ----------
  async loadSamples() { if (!this.state.samples.length) this.set({ samples: await (await video()).samples() }); }
  private simMorning(key: DayKey) { return dayBounds(key).start + 3 * 60 * MIN + 40 * MIN; }
  private sampleTime(s: SampleClip, key = this.state.today) {
    const { start } = dayBounds(key);
    const d = new Date(start);
    d.setHours(s.hour, s.minute, 0, 0);
    if (d.getTime() < start) d.setDate(d.getDate() + 1);
    return d.getTime();
  }
  /** Moments are spread out so the thirty seconds last until evening. Every other day takes a tighter route, so days differ. */
  nextMoment(): { sample: SampleClip; at: number } | null {
    const now = this.clock.now();
    const later = this.state.samples.map((sample) => ({ sample, at: this.sampleTime(sample) })).filter((m) => m.at > now + 30_000).sort((a, b) => a.at - b.at);
    const spacing = (new Date(dayBounds(this.state.today).start).getDate() % 2 ? 80 : 110) * MIN;
    return later.find((m) => m.at >= now + spacing) ?? later[0] ?? null;
  }
  /** What the simulated camera sees: the chosen moment, else whatever sample is nearest in time on that side of the phone. */
  pickSample(facing?: Facing): SampleClip {
    const { samples: list, simSample } = this.state;
    if (!list.length) throw new Error('No sample clips');
    const chosen = list.find((s) => s.id === simSample);
    if (chosen && (!facing || chosen.facing === facing)) return chosen;
    const side = list.filter((s) => !facing || s.facing === facing);
    const now = this.clock.now(), key = dayKeyOf(now); // the clock may already be in the next day
    return (side.length ? side : list).reduce((a, b) => (Math.abs(this.sampleTime(b, key) - now) < Math.abs(this.sampleTime(a, key) - now) ? b : a));
  }
  simJump(kind: 'moment' | 'hour' | 'evening' | 'tomorrow') {
    if (!isSim || this.state.capturing || this.state.pending) return;
    let to = this.clock.now() + 60 * MIN;
    let simSample: string | null = null;
    if (kind === 'moment') {
      const next = this.nextMoment();
      if (!next) return;
      to = next.at; simSample = next.sample.id;
    } else if (kind === 'evening') {
      to = this.eveningAt();
      if (to <= this.clock.now()) return;
    } else if (kind === 'tomorrow') to = this.simMorning(dayKeyOf(dayBounds(this.state.today).end + MIN));
    this.set({ simSample, nudge: null });
    void this.db.put('kv', simSample, 'simSample').catch(() => {});
    this.clock.set(to);
  }
  eveningAt() { const d = new Date(dayBounds(this.state.today).start); d.setHours(this.state.settings.sealHour, 1, 0, 0); return d.getTime(); }
  async resetSim() { if (!isSim) return; await this.db.wipe(); location.hash = ''; location.reload(); }
}

export const store = new AppStore();
export const clock = store.clock;
export function useApp<T>(select: (s: AppState) => T): T {
  return useSyncExternalStore(store.subscribe, () => select(store.get()));
}
export const useDay = (key: DayKey) => useApp((s) => s.days[key]);
export const useClips = (key: DayKey) => useApp((s) => s.clips[key] ?? EMPTY);
