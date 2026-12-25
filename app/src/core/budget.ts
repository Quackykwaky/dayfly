import {
  MAX_CLIP_MS, MIN_CLIP_MS,
  type BudgetState, type Clip, type Day, type HourTint,
} from '../contracts';
import { tintOf } from './time';

/** Recorders stop a few frames early or late. Within this distance of a whole second, treat it as that second. */
export const JITTER_MS = 100;
const SEC = 1000;

export const byTime = (a: Clip, b: Clip) =>
  a.takenAt - b.takenAt || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** One tick is one second. Clips are whole seconds long; older ones with fractions count each second they touch. */
export const clipSec = (c: Pick<Clip, 'durationMs'>) => Math.max(1, Math.ceil((c.durationMs - JITTER_MS) / SEC));
export const sumSec = (clips: Clip[]) => clips.reduce((t, c) => t + clipSec(c), 0);

/** Everything here is whole seconds, so ticks used and seconds left always add up to the total. */
export function budgetOf(day: Pick<Day, 'budgetMs'>, clips: Clip[]): BudgetState {
  const totalMs = day.budgetMs;
  const usedMs = Math.min(totalMs, sumSec(clips) * SEC);
  const remainingMs = totalMs - usedMs;
  const full = remainingMs < MIN_CLIP_MS;

  const ticks: (HourTint | null)[] = new Array(Math.floor(totalMs / 1000)).fill(null);
  let next = 0;
  for (const c of [...clips].sort(byTime)) {
    for (let n = clipSec(c); n > 0 && next < ticks.length; n--) ticks[next++] = tintOf(c.takenAt);
  }

  return { totalMs, usedMs, remainingMs, maxNextClipMs: full ? 0 : Math.min(MAX_CLIP_MS, remainingMs), full, ticks };
}

/** Whole seconds for display. */
export const usedSec = (b: BudgetState) => b.ticks.filter(Boolean).length;
export const leftSec = (b: BudgetState) => Math.floor(b.remainingMs / SEC);

/** Phones can lose up to half a second of picture while the encoder starts. */
const LOSS_MS = 500;
/**
 * A clip counts as the nearest whole second, so the budget agrees with what the ring showed while recording. The film
 * uses whatever picture there really is.
 */
export function legalDuration(measuredMs: number, remainingMs: number): number | null {
  if (!Number.isFinite(measuredMs) || remainingMs < MIN_CLIP_MS) return null;
  const slack = measuredMs < MIN_CLIP_MS ? JITTER_MS : LOSS_MS;
  const whole = Math.min(MAX_CLIP_MS, Math.floor((measuredMs + slack) / SEC) * SEC);
  const ms = Math.min(whole, Math.floor(remainingMs / SEC) * SEC);
  return ms < MIN_CLIP_MS ? null : ms;
}
