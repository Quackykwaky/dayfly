/** Touch and sound. Every sound is synthesised, soft and under a second. */
export type FeedbackKind = 'tap' | 'start' | 'stop' | 'accept' | 'full' | 'film';
export type SoundKind = FeedbackKind | 'tick';

let on = { haptics: true, sounds: true };
export function configureFeedback(o: { haptics?: boolean; sounds?: boolean }): void {
  on = { haptics: o.haptics ?? on.haptics, sounds: o.sounds ?? on.sounds };
}

const BUZZ: Record<FeedbackKind, number | number[]> = {
  tap: 8, start: 22, stop: [12, 40, 12], accept: [10, 50, 24], full: [14, 60, 14, 60, 40], film: [10, 80, 20, 80, 50],
};
export function haptic(kind: FeedbackKind): void {
  if (!on.haptics) return;
  try {
    const native = (window as unknown as { DayflyNative?: { haptic?: (k: string) => void } }).DayflyNative;
    if (native?.haptic) native.haptic(kind);
    else navigator.vibrate?.(BUZZ[kind]);
  } catch { /* feedback must never break a flow */ }
}

let ctx: AudioContext | null = null;
let out: AudioNode;
function audio(): AudioContext {
  if (!ctx) {
    ctx = new AudioContext({ latencyHint: 'interactive' });
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 5200;
    const master = ctx.createGain();
    master.gain.value = 0.5;
    lp.connect(master).connect(ctx.destination);
    out = lp;
  }
  return ctx;
}
interface Note { f: number; at?: number; len?: number; vol?: number; to?: number; attack?: number }
/** a soft mallet: sine plus a quiet octave that dies sooner */
function note(ac: AudioContext, t0: number, { f, at = 0, len = 0.22, vol = 0.2, to, attack = 0.006 }: Note) {
  for (const [mul, v, l] of [[1, vol, len], [2, vol * 0.22, len * 0.45]] as const) {
    const o = ac.createOscillator(), g = ac.createGain(), t = t0 + at;
    o.frequency.setValueAtTime(f * mul, t);
    if (to) o.frequency.exponentialRampToValueAtTime(to * mul, t + l);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(v, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(l, attack + 0.02));
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + Math.max(l, attack + 0.02) + 0.02);
  }
}
// D major pentatonic throughout, so sounds that overlap still agree
const SOUND: Record<SoundKind, Note[]> = {
  tap: [{ f: 880, to: 620, len: 0.05, vol: 0.1 }],
  tick: [{ f: 1175, len: 0.07, vol: 0.12 }],
  start: [{ f: 587, len: 0.12, vol: 0.16 }, { f: 880, at: 0.07, len: 0.16, vol: 0.18 }],
  stop: [{ f: 880, len: 0.1, vol: 0.14 }, { f: 587, at: 0.07, len: 0.18, vol: 0.16 }],
  accept: [{ f: 587, len: 0.26, vol: 0.15 }, { f: 740, at: 0.07, len: 0.28, vol: 0.15 }, { f: 1175, at: 0.14, len: 0.42, vol: 0.17 }],
  full: [587, 740, 880, 1175, 1480].map((f, i) => ({ f, at: i * 0.085, len: 0.5, vol: 0.14 })),
  film: [{ f: 294, len: 1, vol: 0.12, attack: 0.12 }, { f: 440, at: 0.08, len: 0.95, vol: 0.1, attack: 0.12 }, { f: 740, at: 0.2, len: 0.8, vol: 0.09, attack: 0.08 }, { f: 1175, at: 0.36, len: 0.62, vol: 0.09 }],
};
/** Call from a user gesture the first time, or the browser keeps audio suspended. */
export function playSound(kind: SoundKind): void {
  if (!on.sounds) return;
  try {
    const ac = audio();
    const go = () => { for (const n of SOUND[kind]) note(ac, ac.currentTime + 0.005, n); };
    if (ac.state === 'running') go();
    else {
      const asked = performance.now();
      // a sound that could not start in time is dropped rather than played late
      ac.resume().then(() => { if (performance.now() - asked < 250) go(); }, () => {});
    }
  } catch { /* no audio, no problem */ }
}
