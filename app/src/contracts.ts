/**
 * DAYFLY SHARED CONTRACTS. Every workstream codes against this file.
 * Only the integrator (main) changes it. If you need a change, note it in your report.
 */

// ---------- Domain ----------
export type DayKey = string; // 'YYYY-MM-DD'. A Dayfly day runs 04:00 -> 04:00 local time.
export type Facing = 'user' | 'environment';
export type HourTint = 'dawn' | 'morning' | 'noon' | 'afternoon' | 'evening' | 'night';

export interface Clip {
  id: string;
  dayKey: DayKey;
  takenAt: number;      // epoch ms, from Clock.now() at record start
  durationMs: number;   // measured, 1000..5000. What was charged to the budget.
  width: number;        // displayed (post-rotation) pixel size
  height: number;
  facing: Facing;
  mime: string;
  blob: Blob;
  poster?: string;      // small JPEG data URL
  removed?: boolean;    // only settable during review. Never frees budget.
}

/** open -> reviewing -> sealed. reviewing -> open is allowed (user backs out). sealed is final. */
export type DayStatus = 'open' | 'reviewing' | 'sealed';

export interface Film {
  blob: Blob;
  mime: string;         // video/mp4 preferred, video/webm fallback
  format: FilmFormat;
  durationMs: number;
  width: number;
  height: number;
  createdAt: number;
}
export interface Day {
  key: DayKey;
  budgetMs: number;     // default 30000, fixed when the day is created
  status: DayStatus;
  film?: Film;          // the 9:16 master made at sealing
}

export interface Settings {
  name: string;
  onboarded: boolean;
  countdownSec: 0 | 3;       // default 3
  budgetSec: 15 | 30 | 45 | 60; // default 30; applies from the next day
  sealHour: number;          // default 21: when "your day is ready" appears
  timestamps: boolean;       // burn small times into the film, default true
  nudges: boolean;           // default true
  haptics: boolean;          // default true
  sounds: boolean;           // default true
  swarmServer: string;       // '' = same origin
}

// ---------- Core (app/src/core, pure TS, no DOM/React) ----------
export const MIN_CLIP_MS = 1000;
export const MAX_CLIP_MS = 5000;
export const DEFAULT_BUDGET_MS = 30000;
export const DAY_START_HOUR = 4;

export interface Clock { now(): number }

export interface BudgetState {
  totalMs: number; usedMs: number; remainingMs: number;
  /** longest clip allowed now: min(5000, remaining), 0 if remaining < 1000 */
  maxNextClipMs: number;
  full: boolean;                       // remaining < MIN_CLIP_MS
  ticks: (HourTint | null)[];          // one per second of budget; colour of the hour that filled it
}
export interface Nudge { id: string; title: string; body?: string; tone: 'calm' | 'play' | 'done' }

/** core/index.ts must export exactly these */
export interface CoreApi {
  dayKeyOf(epochMs: number): DayKey;
  dayBounds(key: DayKey): { start: number; end: number };
  tintOf(epochMs: number): HourTint;
  budgetOf(day: Pick<Day, 'budgetMs'>, clips: Clip[]): BudgetState; // removed clips still count
  chronological(clips: Clip[]): Clip[];   // stable, drops removed, tie-break by id
  canRecord(day: Day, clips: Clip[]): { ok: true; maxMs: number } | { ok: false; reason: 'full' | 'sealed' | 'reviewing' };
  /** clamp recorded duration into a legal clip length for the remaining budget; null = too short */
  legalDuration(measuredMs: number, remainingMs: number): number | null;
  transition(day: Day, to: DayStatus): Day; // throws on illegal transition
  shouldAutoSeal(day: Day, now: number): boolean; // true once the 04:00 boundary passed and not sealed
  isSealTime(now: number, settings: Pick<Settings, 'sealHour'>): boolean;
  /** contextual copy; deterministic for the same input */
  nudgeAfterClip(b: BudgetState, now: number, sealHour: number): Nudge;
  nudgeIdle(b: BudgetState, now: number, lastClipAt: number | null, sealHour: number): Nudge | null;
  /** timeline: clips plus the living-in-between gaps */
  timelineOf(clips: Clip[], now: number, key: DayKey): TimelineItem[];
  daySummary(day: Day, clips: Clip[]): { keptSec: number; moments: number; livedLabel: string; line: string };
}
export type TimelineItem =
  | { kind: 'clip'; clip: Clip; tint: HourTint }
  | { kind: 'gap'; fromMs: number; toMs: number; label: string }; // e.g. "3 h 10 min, just lived"

// ---------- Video (app/src/video) ----------
export type FilmFormat = '9:16' | '1:1' | '16:9';
export const FILM_SIZE: Record<FilmFormat, [number, number]> = {
  '9:16': [1080, 1920], '1:1': [1080, 1080], '16:9': [1920, 1080],
};
export interface FilmSegment {
  blob: Blob; durationMs: number; takenAt: number; label?: string; // label = member name in swarm films
}
export interface CompileOptions {
  format: FilmFormat;
  timestamps: boolean;
  title?: string;               // e.g. "Wednesday" shown briefly at the start, small
  onProgress?: (p: number) => void; // 0..1
  signal?: AbortSignal;
}
export interface CompileResult { film: Film; engine: 'webcodecs' | 'realtime'; skipped: { index: number; reason: string }[] }

/** A camera produces a MediaStream. Real and simulated cameras are interchangeable. */
export interface CameraSource {
  readonly kind: 'live' | 'sim';
  open(facing: Facing): Promise<MediaStream>;
  flip(): Promise<MediaStream>;
  facing: Facing;
  close(): void;
}
export interface Recording { blob: Blob; mime: string; durationMs: number; width: number; height: number; poster: string }
/** video/index.ts must export exactly these */
export interface VideoApi {
  compile(segments: FilmSegment[], opts: CompileOptions): Promise<CompileResult>; // sorts by takenAt itself
  /** starts immediately; auto-stops at maxMs */
  record(stream: MediaStream, opts: { maxMs: number; mirror?: boolean; onTick?: (ms: number) => void }):
    { stop(): void; cancel(): void; done: Promise<Recording> };
  createLiveCamera(): CameraSource;           // getUserMedia, video+audio; typed CameraError on failure
  createSimCamera(pick: () => SampleClip): CameraSource; // plays a sample through canvas.captureStream + its audio
  samples(): Promise<SampleClip[]>;           // reads samples/manifest.json
}
export type CameraErrorCode = 'denied' | 'missing' | 'busy' | 'insecure' | 'unknown';
export interface SampleClip {
  id: string; file: string; poster: string;   // relative urls e.g. 'samples/coffee.mp4'
  title: string; hour: number; minute: number; // suggested moment in a simulated day
  facing: Facing; orientation: 'portrait' | 'landscape'; durationMs: number;
}

// ---------- Net: Swarm, the hangout mode (app/src/net + server/) ----------
export const SWARM_SHARE_MS = 15000;  // each member's own budget inside a swarm
export const SWARM_MAX_MEMBERS = 8;
export interface Identity { id: string; name: string; token: string }
export interface SwarmMember { id: string; name: string; color: number /*0..7*/; usedMs: number; online: boolean }
export interface SwarmClip { id: string; memberId: string; takenAt: number; durationMs: number; mime: string; width: number; height: number; size: number }
export interface Swarm {
  code: string;          // 5 chars, no ambiguous characters
  title: string; hostId: string; createdAt: number;
  status: 'live' | 'ended';
  members: SwarmMember[]; clips: SwarmClip[]; shareMs: number;
}
export type NetErrorCode = 'offline' | 'not_found' | 'full' | 'ended' | 'over_budget' | 'unauthorized' | 'bad_request' | 'server';
export interface SwarmApi {                 // createSwarmApi({ base }) in net/index.ts
  identify(name: string): Promise<Identity>;            // persists token in localStorage
  create(title: string): Promise<Swarm>;
  join(code: string): Promise<Swarm>;
  get(code: string): Promise<Swarm>;
  leave(code: string): Promise<void>;
  end(code: string): Promise<Swarm>;                    // host only
  addClip(code: string, rec: Recording, takenAt: number, clientClipId: string): Promise<SwarmClip>; // idempotent on clientClipId
  removeClip(code: string, clipId: string): Promise<void>; // own clips, only after end
  media(code: string, clipId: string): Promise<Blob>;
  subscribe(code: string, onChange: (s: Swarm) => void, onStatus?: (s: 'live' | 'reconnecting') => void): () => void;
  /** simulated friends, only when the server runs with demo enabled (default on localhost) */
  addDemoFriends(code: string): Promise<void>;
}

// ---------- Design (app/src/design/index.ts must export these React components) ----------
// tokens.css (CSS custom properties) is imported by design/index.ts
// Logo({size, mono}) Wordmark({size}) Button({variant:'primary'|'soft'|'ghost', size, onClick, children, disabled, busy})
// IconButton({label, icon, onClick}) Icon({name,size}) names: flip, close, check, retake, timeline, play, pause, share, download,
//   settings, swarm, plus, back, trash, undo, camera, clock, link, more
// Shutter({ticks, remainingSec, recordingMs, maxMs, state:'idle'|'countdown'|'recording'|'full', onPress}) : the ring of ticks IS the budget
// BudgetRing({ticks, size, children}) Countdown({value}) NudgePill({nudge, onDone}) Sheet({open,onClose,title,children})
// Segmented({value, options:[{value,label}], onChange}) Toggle({checked,onChange,label}) Avatar({name,color,size})
// Screen({children, tint, className}) TextField({value,onChange,label,placeholder,maxLength,autoCapitalize})
// springs (motion presets), haptic(kind:'tap'|'start'|'stop'|'accept'|'full'|'film'), playSound(same kinds + 'tick')
//   both no-op when disabled via configureFeedback({haptics, sounds})
