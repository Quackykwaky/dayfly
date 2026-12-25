import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as core from '../../app/src/core/index';
import { clipSec, leftSec, usedSec } from '../../app/src/core/budget';
import { copy } from '../../app/src/core/copy';
import type { BudgetState, Clip, Day } from '../../app/src/contracts';

const realTZ = process.env.TZ;
beforeAll(() => { process.env.TZ = 'America/New_York'; });
afterAll(() => { if (realTZ === undefined) delete process.env.TZ; else process.env.TZ = realTZ; });

const HOUR = 3_600_000;
const MIN = 60_000;
const KEY = '2026-07-15';
const at = (h: number, m = 0, d = 15) => new Date(2026, 6, d, h, m).getTime();
let n = 0;
const clip = (takenAt: number, durationMs = 2000, more: Partial<Clip> = {}): Clip => ({
  id: `c${String(n++).padStart(6, '0')}`, dayKey: KEY, takenAt, durationMs, width: 1080, height: 1920,
  facing: 'environment', mime: 'video/mp4', blob: new Blob([]), ...more,
});
const day = (more: Partial<Day> = {}): Day => ({ key: KEY, budgetMs: 30000, status: 'open', ...more });
const budget = (usedMs: number, totalMs = 30000): BudgetState => {
  const clips: Clip[] = [];
  for (let left = usedMs; left > 0;) {
    const d = left > 5000 && left < 6000 ? left - 1000 : Math.min(5000, left);
    clips.push(clip(at(9), d));
    left -= d;
  }
  return core.budgetOf({ budgetMs: totalMs }, clips);
};

describe('days', () => {
  it('runs with the test time zone', () => {
    expect(new Date(2026, 0, 1).getTimezoneOffset()).toBe(300);
    expect(new Date(2026, 6, 1).getTimezoneOffset()).toBe(240);
  });
  it('turns over at 04:00, not midnight', () => {
    expect(core.dayKeyOf(at(4) - 1)).toBe('2026-07-14');
    expect(core.dayKeyOf(at(4))).toBe(KEY);
    expect(core.dayKeyOf(at(23, 59))).toBe(KEY);
    expect(core.dayKeyOf(at(0, 30, 16))).toBe(KEY);
  });
  it('crosses months, years and leap days', () => {
    expect(core.dayKeyOf(new Date(2027, 0, 1, 2).getTime())).toBe('2026-12-31');
    expect(core.dayKeyOf(new Date(2028, 2, 1, 3, 59).getTime())).toBe('2028-02-29');
  });
  it('bounds are 24 h normally, 23 h and 25 h around clock changes', () => {
    const len = (k: string) => { const b = core.dayBounds(k); return (b.end - b.start) / HOUR; };
    expect(len(KEY)).toBe(24);
    expect(len('2026-03-07')).toBe(23); // clocks go forward at 02:00 on 8 March
    expect(len('2026-10-31')).toBe(25); // and back at 02:00 on 1 November
  });
  it('keys and bounds agree at every half hour through both clock changes', () => {
    for (const [m, d] of [[2, 6], [9, 30]]) {
      const from = new Date(2026, m, d, 4).getTime();
      for (let t = from; t < from + 80 * HOUR; t += 30 * MIN) {
        const { start, end } = core.dayBounds(core.dayKeyOf(t));
        expect(t >= start && t < end).toBe(true);
      }
    }
  });
  it('rejects nonsense', () => {
    expect(() => core.dayBounds('2026-02-30')).toThrow();
    expect(() => core.dayBounds('today')).toThrow();
    expect(() => core.dayKeyOf(NaN)).toThrow();
  });
  it('tints change on the documented hours', () => {
    const want: [number, string][] = [
      [0, 'night'], [3, 'night'], [4, 'dawn'], [7, 'dawn'], [8, 'morning'], [10, 'morning'], [11, 'noon'],
      [13, 'noon'], [14, 'afternoon'], [16, 'afternoon'], [17, 'evening'], [20, 'evening'], [21, 'night'], [23, 'night'],
    ];
    for (const [h, tint] of want) expect(core.tintOf(at(h, 59))).toBe(tint);
  });
});

describe('budget', () => {
  it('starts empty', () => {
    const b = core.budgetOf(day(), []);
    expect(b).toMatchObject({ totalMs: 30000, usedMs: 0, remainingMs: 30000, maxNextClipMs: 5000, full: false });
    expect(b.ticks).toEqual(Array(30).fill(null));
  });
  it('colours ticks in the order the clips were taken, not the order given', () => {
    const b = core.budgetOf(day(), [clip(at(18), 2000), clip(at(9), 3000)]);
    expect(b.ticks.slice(0, 6)).toEqual(['morning', 'morning', 'morning', 'evening', 'evening', null]);
  });
  it('counts each second an older clip with a fraction touches, forgiving recorder jitter', () => {
    expect([1000, 1080, 1101, 2300, 4485, 4950, 5000].map((d) => clipSec({ durationMs: d }))).toEqual([1, 1, 2, 3, 5, 5, 5]);
  });
  it('used and left always add up to the whole, and every clip gets a tick', () => {
    const clips: Clip[] = [];
    let before = 0;
    for (const [i, d] of [1000, 1999, 1001, 4321, 1400, 1666, 2750, 5000, 3000].entries()) {
      clips.push(clip(at(6 + i), d));
      const b = core.budgetOf(day(), clips);
      expect(usedSec(b) + leftSec(b)).toBe(30);
      expect(usedSec(b) * 1000).toBe(b.usedMs);
      expect(b.maxNextClipMs % 1000).toBe(0);
      expect(usedSec(b) - before).toBe(clipSec({ durationMs: d }));
      before = usedSec(b);
    }
  });
  it('an older day full of fractions is a full ring', () => {
    const clips = Array.from({ length: 6 }, (_, i) => clip(at(9 + i), 4850));
    const b = core.budgetOf(day(), clips);
    expect(b).toMatchObject({ remainingMs: 0, maxNextClipMs: 0, full: true });
    expect(b.ticks.every(Boolean)).toBe(true);
    expect(leftSec(b)).toBe(0);
  });
  it('allows one last clip at exactly one second left', () => {
    const b = budget(29000);
    expect(b).toMatchObject({ full: false, maxNextClipMs: 1000 });
  });
  it('shrugs off floating point dust', () => {
    const b = core.budgetOf(day(), Array.from({ length: 10 }, () => clip(at(9), 2999.9999999)));
    expect(b).toMatchObject({ usedMs: 30000, remainingMs: 0, full: true });
  });
  it('clamps if storage somehow holds too much', () => {
    const b = core.budgetOf({ budgetMs: 15000 }, Array.from({ length: 4 }, () => clip(at(9), 5000)));
    expect(b).toMatchObject({ usedMs: 15000, remainingMs: 0 });
    expect(b.ticks).toHaveLength(15);
  });
  it('still charges removed clips', () => {
    const b = core.budgetOf(day(), [clip(at(9), 5000, { removed: true }), clip(at(12), 1000)]);
    expect(b.usedMs).toBe(6000);
    expect(b.ticks[0]).toBe('morning');
  });
  it('does not mutate its input', () => {
    const clips = [clip(at(18)), clip(at(9))];
    const copyOf = [...clips];
    core.budgetOf(day(), clips); core.chronological(clips);
    expect(clips).toEqual(copyOf);
  });
});

describe('legalDuration', () => {
  it.each([
    [2345.6, 30000, 2000], [2930, 30000, 3000], [3040, 30000, 3000], [4485, 30000, 4000], [5080, 30000, 5000], [9000, 30000, 5000], [4933, 30000, 5000], [4800, 30000, 5000], [4499, 30000, 4000], [4500, 30000, 5000],
    [2090, 2000, 2000], [1960, 2000, 2000], [1500, 1200.7, 1000], [950, 30000, 1000], [899, 30000, null],
    [0, 30000, null], [3000, 999, null], [NaN, 30000, null], [Infinity, 30000, null], [1000, 1000, 1000],
  ])('%s ms with %s left gives %s', (measured, left, want) => {
    expect(core.legalDuration(measured, left)).toBe(want);
  });
  it('never overspends however the day is recorded', () => {
    const clips: Clip[] = [];
    for (let i = 0; ; i++) {
      const b = core.budgetOf(day(), clips);
      const d = core.legalDuration(1000 + ((i * 1777) % 4200), b.remainingMs);
      if (d === null) { expect(b.full).toBe(true); break; }
      expect(d % 1000).toBe(0);
      clips.push(clip(at(9, i), d));
      expect(clips.reduce((t, c) => t + c.durationMs, 0)).toBeLessThanOrEqual(30000);
    }
  });
});

describe('order and state', () => {
  it('sorts by time, then id, and drops removed', () => {
    const t = at(10);
    const got = core.chronological([
      clip(t, 1000, { id: 'b' }), clip(at(12), 1000, { id: 'z' }), clip(t, 1000, { id: 'a' }),
      clip(at(8), 1000, { id: 'gone', removed: true }),
    ]);
    expect(got.map((c) => c.id)).toEqual(['a', 'b', 'z']);
  });
  it('canRecord gives the limit or the reason', () => {
    const spent = Array.from({ length: 6 }, () => clip(at(9), 5000));
    expect(core.canRecord(day(), [])).toEqual({ ok: true, maxMs: 5000 });
    expect(core.canRecord(day(), [...spent.slice(1), clip(at(10), 2000)])).toEqual({ ok: true, maxMs: 3000 });
    expect(core.canRecord(day(), spent)).toEqual({ ok: false, reason: 'full' });
    expect(core.canRecord(day({ status: 'reviewing' }), spent)).toEqual({ ok: false, reason: 'reviewing' });
    expect(core.canRecord(day({ status: 'sealed' }), [])).toEqual({ ok: false, reason: 'sealed' });
  });
  it('allows only open to reviewing, back, and on to sealed', () => {
    const open = day();
    const reviewing = core.transition(open, 'reviewing');
    expect(open.status).toBe('open');
    expect(core.transition(reviewing, 'open').status).toBe('open');
    const sealed = core.transition(reviewing, 'sealed');
    expect(sealed.status).toBe('sealed');
    expect(() => core.transition(open, 'sealed')).toThrow();
    expect(() => core.transition(open, 'open')).toThrow();
    for (const to of ['open', 'reviewing', 'sealed'] as const) expect(() => core.transition(sealed, to)).toThrow();
  });
  it('auto-seals from 04:00, once', () => {
    expect(core.shouldAutoSeal(day(), at(4, 0, 16) - 1)).toBe(false);
    expect(core.shouldAutoSeal(day(), at(4, 0, 16))).toBe(true);
    expect(core.shouldAutoSeal(day({ status: 'reviewing' }), at(12, 0, 20))).toBe(true);
    expect(core.shouldAutoSeal(day({ status: 'sealed' }), at(12, 0, 20))).toBe(false);
  });
  it('seal time lasts until 04:00, also for seal hours past midnight', () => {
    const is = (h: number, m: number, sealHour: number) => core.isSealTime(at(h, m), { sealHour });
    expect(is(20, 59, 21)).toBe(false);
    expect(is(21, 0, 21)).toBe(true);
    expect(is(2, 0, 21)).toBe(true);
    expect(is(4, 0, 21)).toBe(false);
    expect(is(23, 0, 1)).toBe(false);
    expect(is(1, 0, 1)).toBe(true);
    expect(is(23, 59, 0)).toBe(false);
    expect(is(0, 0, 0)).toBe(true);
  });
});

describe('timeline', () => {
  it('is empty without clips', () => expect(core.timelineOf([], at(18), KEY)).toEqual([]));
  it('puts the living between clips, and up to now', () => {
    const items = core.timelineOf([clip(at(12, 10)), clip(at(9), 0)], at(12, 40), KEY);
    expect(items.map((i) => (i.kind === 'gap' ? i.label : i.tint))).toEqual([
      'morning', '3 h 10 min, just lived', 'noon', '29 min, just lived',
    ]);
  });
  it('measures a gap from the end of a clip and hides short ones', () => {
    const c = clip(at(9), 5000);
    const end = c.takenAt + 5000;
    expect(core.timelineOf([c], end + 10 * MIN - 1, KEY)).toHaveLength(1);
    expect(core.timelineOf([c], end + 10 * MIN, KEY)[1]).toEqual(
      { kind: 'gap', fromMs: end, toMs: end + 10 * MIN, label: '10 min, just lived' });
    expect(core.timelineOf([c], end + 2 * HOUR, KEY)[1]).toMatchObject({ label: '2 h, just lived' });
  });
  it('has no trailing gap on past days or if the clock went back', () => {
    expect(core.timelineOf([clip(at(9))], at(9, 0, 18), KEY)).toHaveLength(1);
    expect(core.timelineOf([clip(at(9))], at(8), KEY)).toHaveLength(1);
  });
  it('merges the gap over a removed clip and ignores other days', () => {
    const items = core.timelineOf([
      clip(at(9), 0), clip(at(10), 0, { removed: true }), clip(at(11), 0), clip(at(12), 0, { dayKey: '2026-07-14' }),
    ], at(11), KEY);
    expect(items.map((i) => i.kind)).toEqual(['clip', 'gap', 'clip']);
    expect(items[1]).toMatchObject({ label: '2 h, just lived' });
  });
  it('uses elapsed time across a clock change', () => {
    const key = '2026-10-31';
    const late = new Date(2026, 9, 31, 23).getTime();
    const items = core.timelineOf([clip(late, 0, { dayKey: key })], new Date(2026, 10, 1, 3).getTime(), key);
    expect(items[1]).toMatchObject({ label: '5 h, just lived' });
  });
});

describe('summary', () => {
  it('counts what is in the film', () => {
    const s = core.daySummary(day(), [clip(at(9), 1400), clip(at(10), 1400), clip(at(11), 5000, { removed: true })]);
    expect(s).toMatchObject({ keptSec: 4, moments: 2, livedLabel: '86,396 seconds, just lived' });
    expect(s.line).toContain('21 seconds'); // removed seconds do not come back
  });
  it('has something kind to say about empty, let go and full days', () => {
    expect(core.daySummary(day(), [])).toMatchObject({ keptSec: 0, moments: 0, livedLabel: '86,400 seconds, just lived' });
    expect(core.daySummary(day(), [clip(at(9), 2000, { removed: true })]).line).toMatch(/let go/);
    const full = core.daySummary(day(), Array.from({ length: 6 }, () => clip(at(9), 5000)));
    expect(full.line).not.toMatch(/\d/);
  });
  it('knows a short day is short', () => {
    expect(core.daySummary(day({ key: '2026-03-07' }), []).livedLabel).toBe('82,800 seconds, just lived');
  });
});

describe('nudges', () => {
  const after = (usedMs: number, now: number, total = 30000) => core.nudgeAfterClip(budget(usedMs, total), now, 21);
  it.each([
    [3000, 9, 'start'], [12000, 13, 'quarter'], [15000, 12, 'half'], [15000, 18, 'half'], [22000, 15, 'most'],
    [26000, 11, 'few-early'], [26000, 18, 'few-late'], [12000, 20.5, 'near-seal'], [12000, 23, 'after-seal'],
    [30000, 11, 'full-early'], [30000, 18, 'full'], [30000, 22, 'full-ready'], [29400, 18, 'full'],
  ])('%s ms used at %s h is "%s"', (used, h, id) => {
    expect(after(used, at(Math.floor(h), (h % 1) * 60)).id).toBe(id);
  });
  it('says the line from the brief, with live numbers', () => {
    const seen = new Set<string>();
    for (let d = 1; d <= 28; d++) { const x = after(12000, at(13, 0, d)); seen.add(`${x.title} ${x.body}`); }
    expect(seen).toContain('12 of 30 seconds used. Save some for the unexpected.');
    expect(seen.size).toBe(3);
  });
  it('is deterministic', () => expect(after(12000, at(13))).toEqual(after(12000, at(13))));
  it('gets the singular right', () => {
    for (let d = 1; d <= 28; d++) {
      const x = after(29000, at(11, 0, d));
      expect(x.title).toMatch(/1 second\b/);
    }
  });
  it('speaks when idle only if there is something to say', () => {
    const idle = (used: number, now: number, last: number | null) => core.nudgeIdle(budget(used), now, last, 21)?.id ?? null;
    expect(idle(0, at(8), null)).toBe('fresh');
    expect(idle(0, at(12, 30), null)).toBe(null);
    expect(idle(0, at(15), null)).toBe('quiet-day');
    expect(idle(0, at(22), null)).toBe('quiet-night');
    expect(idle(0, at(1, 0, 16), null)).toBe('quiet-night');
    expect(idle(5000, at(11), at(9))).toBe(null);
    expect(idle(5000, at(13), at(9))).toBe('long-gap');
    expect(idle(30000, at(13), at(9))).toBe(null);
    expect(idle(5000, at(20, 30), at(20))).toBe('near-seal-idle');
    expect(idle(30000, at(20, 30), at(9))).toBe('near-seal-full');
    expect(idle(5000, at(21), at(20))).toBe('ready');
    expect(idle(5000, at(13), at(20, 0, 14))).toBe(null); // stale time from yesterday
  });
});

describe('voice', () => {
  const banned = /[\u2013\u2014!]|streak/i;
  const strings = (v: unknown): string[] => {
    if (typeof v === 'string') return [v];
    if (typeof v === 'function') return [0, 1, 2].flatMap((x) => strings((v as (...a: unknown[]) => unknown)(x, x)));
    if (v && typeof v === 'object') return Object.values(v).flatMap(strings);
    return [];
  };
  it('copy has no dashes, shouting or streaks', () => {
    const all = strings(copy);
    expect(all.length).toBeGreaterThan(150);
    for (const s of all) expect(s).not.toMatch(banned);
  });
  it('neither do nudges, at any hour, budget or spend', () => {
    for (const total of [15000, 30000, 45000, 60000]) {
      for (let used = 0; used <= total; used += 1000) {
        const b = budget(used, total);
        for (let h = 0; h < 24; h += 3) {
          const list = [core.nudgeIdle(b, at(h), at(h) - 4 * HOUR, 21)];
          if (used) list.push(core.nudgeAfterClip(b, at(h), 21));
          for (const x of list) if (x) {
            const s = `${x.title} ${x.body}`;
            expect(s).not.toMatch(banned);
            expect(s).not.toMatch(/\b1 seconds|\b0 seconds|undefined|NaN/);
          }
        }
      }
    }
  });
});
