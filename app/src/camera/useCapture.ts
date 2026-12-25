import { useCallback, useEffect, useRef, useState } from 'react';
import { MIN_CLIP_MS, type Facing, type Recording } from '../contracts';
import { legalDuration } from '../core';
import { JITTER_MS } from '../core/budget';
import { copy } from '../core/copy';
import { record } from '../video/record';
import { playSound } from '../design';
import { feel, tickSound } from '../state/feedback';
import { keepAwake } from '../state/native';
import { clock, newId, store } from '../state/store';
import type { PendingTake } from '../state/store';

export type CapturePhase = 'idle' | 'countdown' | 'warming' | 'recording' | 'finishing' | 'saving';
interface Options { stream: MediaStream | null; facing: Facing; maxMs: number; countdownSec: number; onTake: (t: PendingTake) => void; now?: () => number }

const START_SOUND_MS = 220;

/** The one recording path, used by real and simulated cameras alike. */
export function useCapture(o: Options) {
  const [phase, setPhase] = useState<CapturePhase>('idle');
  const [count, setCount] = useState(0);
  const [ms, setMs] = useState(0);
  const opts = useRef(o);
  opts.current = o;
  const at = useRef<CapturePhase>('idle');
  const elapsed = useRef(0);
  /** where a recording that was asked to stop will end: the end of the second it is in */
  const endAt = useRef<number | null>(null);
  const longest = useRef(0);
  const timer = useRef(0);
  const rec = useRef<ReturnType<typeof record> | null>(null);
  const alive = useRef(true);

  const move = useCallback((p: CapturePhase) => {
    at.current = p;
    store.setCapturing(p !== 'idle');
    if (alive.current) setPhase(p);
  }, []);

  const begin = useCallback(async () => {
    const { stream, facing, maxMs, onTake, now } = opts.current;
    if (!stream || maxMs < MIN_CLIP_MS) { move('idle'); return; }
    elapsed.current = 0; endAt.current = null; longest.current = maxMs;
    setMs(0);
    const time = now ?? (() => clock.now());
    let takenAt = time();
    const release = keepAwake();
    move('warming');
    let r: ReturnType<typeof record> | null = null;
    let cancelled = false;
    try {
      r = record(stream, { maxMs, onTick: (t) => {
        if (at.current === 'warming') { takenAt = time() - t; move('recording'); feel('start', false); } // a cold encoder can take seconds
        elapsed.current = t;
        if (alive.current) setMs(endAt.current ?? t); // the last tick fills at once
        if (at.current === 'finishing' && t >= endAt.current!) { move('saving'); r?.stop(); }
      } });
      rec.current = r;
      const done: Recording = await r.done;
      if (endAt.current === null) feel('stop'); else playSound('stop'); // the tap was already felt
      const durationMs = legalDuration(done.durationMs, maxMs);
      if (durationMs === null) store.say(copy.camera.tooShort);
      else onTake({ id: newId(), rec: { ...done, durationMs }, takenAt, facing });
    } catch (e) {
      cancelled = at.current === 'idle' || at.current === 'countdown';
      if (!cancelled) { console.warn('Recording', e); store.say('That did not record. Nothing was charged.'); }
    } finally {
      release();
      if (rec.current === r) rec.current = null;
      if (!cancelled) move('idle');
    }
  }, [move]);

  const cancel = useCallback(() => {
    clearTimeout(timer.current);
    if (['recording', 'finishing', 'saving', 'warming'].includes(at.current)) { const r = rec.current; move('idle'); r?.cancel(); }
    else if (at.current === 'countdown') move('idle');
  }, [move]);

  /** One tick is one second, so a tap lets the current second run out and the clip ends there. */
  const stop = useCallback(() => {
    if (at.current !== 'recording') return;
    const end = Math.max(MIN_CLIP_MS, Math.ceil((elapsed.current - JITTER_MS) / 1000) * 1000);
    endAt.current = Math.min(end, longest.current);
    feel('stop', false); // no sound yet, it would be in the clip
    setMs(endAt.current);
    move('finishing');
  }, [move]);
  /** For when the picture is about to go away: no waiting. Only whole seconds are kept. */
  const halt = useCallback(() => {
    if (at.current !== 'recording' && at.current !== 'finishing') return;
    move('saving');
    rec.current?.stop();
  }, [move]);

  const press = useCallback(() => {
    if (at.current === 'countdown' || at.current === 'warming') { feel('tap'); cancel(); return; }
    if (at.current === 'recording') { stop(); return; }
    if (at.current !== 'idle' || !opts.current.stream || opts.current.maxMs < MIN_CLIP_MS) return;
    move('countdown');
    // The start sound comes just before the recorder, so it is never the first thing heard in the clip.
    const go = () => {
      if (at.current !== 'countdown') return;
      setCount(0);
      playSound('start');
      timer.current = window.setTimeout(() => { if (at.current === 'countdown') void begin(); }, START_SOUND_MS);
    };
    const step = (n: number) => {
      if (at.current !== 'countdown') return;
      setCount(n);
      feel('tap', false);
      tickSound();
      timer.current = window.setTimeout(() => (n > 1 ? step(n - 1) : go()), n > 1 ? 1000 : 1000 - START_SOUND_MS);
    };
    const from = opts.current.countdownSec;
    if (from) step(from); else go();
  }, [begin, cancel, move, stop]);

  useEffect(() => {
    alive.current = true;
    // Leaving or turning the phone ends the clip cleanly: keep what is long enough, drop the rest.
    const wrapUp = () => { if ((at.current === 'recording' || at.current === 'finishing') && elapsed.current >= MIN_CLIP_MS) halt(); else if (at.current !== 'saving') cancel(); };
    const onHide = () => { if (document.hidden) wrapUp(); };
    const onTurn = () => { if (elapsed.current >= MIN_CLIP_MS) halt(); else stop(); };
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', wrapUp);
    screen.orientation?.addEventListener?.('change', onTurn);
    return () => {
      alive.current = false;
      wrapUp();
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', wrapUp);
      screen.orientation?.removeEventListener?.('change', onTurn);
    };
  }, [cancel, halt, stop]);

  return { phase, count, ms, press, cancel, stop };
}
