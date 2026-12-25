import type { BudgetState, Nudge } from '../contracts';
import { leftSec, usedSec } from './budget';
import { dayBounds, dayKeyOf, hoursToSeal } from './time';

/** Same seed, same line. FNV-1a. */
export function choose<T>(options: readonly T[], seed: string): T {
  let h = 0x811c9dc5;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 0x01000193);
  h ^= h >>> 15;
  return options[(h >>> 0) % options.length];
}

const WORDS: Record<number, string> = { 15: 'fifteen', 30: 'thirty', 45: 'forty-five', 60: 'sixty' };
export const spelled = (budgetMs: number) => {
  const s = Math.floor(budgetMs / 1000);
  return WORDS[s] ?? `${s} seconds`;
};
const secs = (n: number) => `${n} ${n === 1 ? 'second' : 'seconds'}`;

type Line = readonly [title: string, body: string];

export function nudgeAfterClip(b: BudgetState, now: number, sealHour: number): Nudge {
  const used = `${usedSec(b)} of ${Math.floor(b.totalMs / 1000)} seconds used.`;
  const left = leftSec(b);
  const toSeal = hoursToSeal(now, sealHour);
  const say = (id: string, tone: Nudge['tone'], lines: readonly Line[]): Nudge => {
    const [title, body] = choose(lines, `${id}|${dayKeyOf(now)}|${b.usedMs}`);
    return { id, title, body, tone };
  };

  if (b.full) {
    const all = `That is all ${spelled(b.totalMs)}.`;
    if (toSeal <= 0) return say('full-ready', 'done', [
      [all, 'Your film is ready when you are.'],
      ['Full ring, full day.', 'Go and see what you made.'],
    ]);
    if (toSeal > 5) return say('full-early', 'done', [
      [all, 'The rest of today is off the record.'],
      ['Spent, and so early.', 'Must be quite a day. Go and be in it.'],
    ]);
    return say('full', 'done', [
      [all, 'Phone down. The rest is just for you.'],
      ['Nothing left to film.', 'Everything left to do.'],
    ]);
  }
  if (toSeal <= 0) return say('after-seal', 'calm', [
    [used, 'One more, or call it a film. Either is right.'],
    ['A late one.', `${secs(left)} left, if the night has plans.`],
  ]);
  if (b.remainingMs <= 5000) {
    if (toSeal > 5) return say('few-early', 'play', [
      [`${secs(left)} left, and plenty of day.`, 'Choose like it matters. Or do not choose at all.'],
      [`Down to ${secs(left)}.`, 'The day is young. Make it work for this one.'],
    ]);
    return say('few-late', 'play', [
      [`${secs(left)} left.`, 'One more, if something asks for it.'],
      [`Down to ${secs(left)}.`, 'A good place for an ending.'],
    ]);
  }
  if (toSeal <= 1) return say('near-seal', 'calm', [
    [used, 'The day is nearly a film.'],
    [`${secs(left)} left.`, 'No need to use them. They were never the point.'],
  ]);

  // Clip count is not known here, so "start" lines must also be true after two short clips.
  const ratio = b.usedMs / b.totalMs;
  if (b.usedMs <= 5000) return say('start', 'calm', [
    ['The day has a colour now.', used],
    ['That is a start.', `${used} No hurry with the rest.`],
    ['Kept.', `${used} Now look up.`],
  ]);
  if (ratio < 0.45) return say('quarter', 'play', [
    [used, 'Save some for the unexpected.'],
    [used, 'The good part might not have happened yet.'],
    [`${secs(left)} still to spend.`, 'Or not. They will not mind.'],
  ]);
  if (ratio <= 0.6) return say('half', 'play', toSeal > 5
    ? [
      ['About halfway, and still early.', `${secs(left)} left for whatever comes next.`],
      [used, 'Save some for the unexpected.'],
    ]
    : [
      ['About halfway.', `${secs(left)} left, and more day to come.`],
      [used, 'A nice pace. Nobody is counting. Well, we are.'],
    ]);
  return say('most', 'play', [
    [used, toSeal > 5 ? 'Leave a little for later.' : 'You have a film in there already.'],
    [`${secs(left)} left.`, 'Something small will deserve them.'],
  ]);
}

/** Null means say nothing, which is the usual answer. The id is stable while the situation lasts. */
export function nudgeIdle(
  b: BudgetState, now: number, lastClipAt: number | null, sealHour: number,
): Nudge | null {
  const key = dayKeyOf(now);
  const { start } = dayBounds(key);
  const last = lastClipAt !== null && lastClipAt >= start && lastClipAt <= now ? lastClipAt : null;
  const toSeal = hoursToSeal(now, sealHour);
  const left = leftSec(b);
  const say = (id: string, tone: Nudge['tone'], lines: readonly Line[]): Nudge => {
    const [title, body] = choose(lines, `${id}|${key}`);
    return { id, title, body, tone };
  };

  if (b.usedMs === 0) {
    if (toSeal <= 0) return say('quiet-night', 'calm', [
      ['Nothing filmed today.', 'You were busy. That counts.'],
      ['A day with no footage.', 'You had to be there, and you were.'],
    ]);
    const hour = new Date(now).getHours();
    if (hour >= 4 && hour < 12) return say('fresh', 'calm', [
      [`A fresh ${spelled(b.totalMs)}.`, 'No rush.'],
      ['Good morning.', `${secs(left)}, whenever something is worth it.`],
    ]);
    if (now - start >= 10 * 3_600_000) return say('quiet-day', 'calm', [
      ['A quiet day so far.', 'Those count too. Something ordinary would do nicely.'],
      ['Nothing yet, and that is fine.', `${secs(left)}, if the day offers something.`],
    ]);
    return null;
  }
  if (toSeal <= 0) return say('ready', 'done', [
    ['Your day is ready.', 'Have a look before it becomes a film.'],
  ]);
  if (toSeal <= 1) {
    return b.full
      ? say('near-seal-full', 'calm', [['Nearly film time.', 'Your day is almost ready to watch.']])
      : say('near-seal-idle', 'calm', [
        ['Nearly film time.', `${secs(left)} left, if the day has one more in it.`],
        ['The day is winding down.', `${secs(left)} left. Fine to leave them there.`],
      ]);
  }
  if (b.full || last === null) return null;
  const hours = Math.floor((now - last) / 3_600_000);
  if (hours < 3) return null;
  return say('long-gap', 'calm', [
    [`${hours} hours off camera.`, 'Hope they were good ones.'],
    [`Nothing filmed for ${hours} hours.`, 'Sounds like living.'],
  ]);
}
