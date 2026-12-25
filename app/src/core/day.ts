import type { Clip, Day, DayKey, DayStatus, Settings, TimelineItem } from '../contracts';
import { budgetOf, byTime, leftSec, sumSec } from './budget';
import { choose, spelled } from './nudges';
import { dayBounds, formatSpan, hoursToSeal, tintOf } from './time';

const MIN_GAP_MS = 10 * 60_000;

export function chronological(clips: Clip[]): Clip[] {
  return clips.filter((c) => !c.removed).sort(byTime);
}

export function canRecord(day: Day, clips: Clip[]):
  { ok: true; maxMs: number } | { ok: false; reason: 'full' | 'sealed' | 'reviewing' } {
  if (day.status !== 'open') return { ok: false, reason: day.status };
  const b = budgetOf(day, clips);
  return b.full ? { ok: false, reason: 'full' } : { ok: true, maxMs: b.maxNextClipMs };
}

const NEXT: Record<DayStatus, DayStatus[]> = { open: ['reviewing'], reviewing: ['open', 'sealed'], sealed: [] };

export function transition(day: Day, to: DayStatus): Day {
  if (!NEXT[day.status].includes(to)) throw new Error(`Illegal day transition: ${day.status} to ${to}`);
  return { ...day, status: to };
}

export function shouldAutoSeal(day: Day, now: number): boolean {
  return day.status !== 'sealed' && now >= dayBounds(day.key).end;
}

export function isSealTime(now: number, settings: Pick<Settings, 'sealHour'>): boolean {
  return hoursToSeal(now, settings.sealHour) <= 0;
}

/**
 * No gap before the first clip (that is mostly sleep), and none after the last once the day is over.
 * Gaps under ten minutes are not worth a line.
 */
export function timelineOf(clips: Clip[], now: number, key: DayKey): TimelineItem[] {
  const items: TimelineItem[] = [];
  let livedFrom: number | null = null;
  const gapTo = (toMs: number) => {
    if (livedFrom === null || toMs - livedFrom < MIN_GAP_MS) return;
    items.push({ kind: 'gap', fromMs: livedFrom, toMs, label: `${formatSpan(toMs - livedFrom)}, just lived` });
  };
  for (const clip of chronological(clips)) {
    if (clip.dayKey !== key) continue;
    gapTo(clip.takenAt);
    items.push({ kind: 'clip', clip, tint: tintOf(clip.takenAt) });
    livedFrom = Math.max(livedFrom ?? 0, clip.takenAt + clip.durationMs);
  }
  if (now < dayBounds(key).end) gapTo(now);
  return items;
}

export function daySummary(day: Day, clips: Clip[]):
  { keptSec: number; moments: number; livedLabel: string; line: string } {
  const kept = chronological(clips);
  const keptSec = sumSec(kept);
  const { start, end } = dayBounds(day.key);
  const lived = Math.round((end - start) / 1000) - keptSec;
  const b = budgetOf(day, clips);
  const left = leftSec(b);
  const seconds = `${left} ${left === 1 ? 'second' : 'seconds'}`;

  let lines: string[];
  if (clips.length === 0) {
    lines = ['Nothing filmed. Everything lived.', 'A day kept entirely to yourself.', 'No footage. You had to be there.'];
  } else if (kept.length === 0) {
    lines = ['Filmed, then let go. Today stays yours alone.'];
  } else if (b.full) {
    lines = [`All ${spelled(day.budgetMs)}, well spent.`, 'Every second went somewhere good.'];
  } else {
    lines = [
      `${seconds} unspent. You were busy living.`,
      `${seconds} never used. A good sign.`,
      `You left ${seconds} on the table and took the day instead.`,
    ];
  }
  return {
    keptSec,
    moments: kept.length,
    livedLabel: `${lived.toLocaleString('en-US')} seconds, just lived`,
    line: choose(lines, day.key),
  };
}
