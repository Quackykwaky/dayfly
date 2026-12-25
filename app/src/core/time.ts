import { DAY_START_HOUR, type DayKey, type HourTint } from '../contracts';

const pad = (n: number, w = 2) => String(n).padStart(w, '0');
const HOUR = 3_600_000;
const MINUTE = 60_000;

/** 04:00 local on a calendar date. Date normalises overflow, so d + 1 is safe at month ends. */
const startOf = (y: number, m: number, d: number) => new Date(y, m, d, DAY_START_HOUR).getTime();

/**
 * Compares with the real 04:00 instant rather than shifting by four hours,
 * so days stay contiguous when the clocks change.
 */
export function dayKeyOf(epochMs: number): DayKey {
  let d = new Date(epochMs);
  if (Number.isNaN(d.getTime())) throw new RangeError(`Invalid time: ${epochMs}`);
  if (epochMs < startOf(d.getFullYear(), d.getMonth(), d.getDate())) {
    d = new Date(d.getFullYear(), d.getMonth(), d.getDate() - 1, 12);
  }
  return `${pad(d.getFullYear(), 4)}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** start inclusive, end exclusive. 23 or 25 hours long when the clocks change. */
export function dayBounds(key: DayKey): { start: number; end: number } {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key);
  if (!m) throw new RangeError(`Invalid day key: ${key}`);
  const [y, mo, d] = [Number(m[1]), Number(m[2]) - 1, Number(m[3])];
  const check = new Date(y, mo, d, 12);
  if (check.getMonth() !== mo || check.getDate() !== d) throw new RangeError(`Invalid day key: ${key}`);
  return { start: startOf(y, mo, d), end: startOf(y, mo, d + 1) };
}

export function tintOf(epochMs: number): HourTint {
  const h = new Date(epochMs).getHours();
  if (h < 4) return 'night';
  if (h < 8) return 'dawn';
  if (h < 11) return 'morning';
  if (h < 14) return 'noon';
  if (h < 17) return 'afternoon';
  if (h < 21) return 'evening';
  return 'night';
}

/** Hours since 04:00 on the wall clock, 0 to 24. */
const sinceDayStart = (hour: number) => (((hour - DAY_START_HOUR) % 24) + 24) % 24;

/** Wall-clock hours until seal time within the current Dayfly day. Zero or less once it has come. */
export function hoursToSeal(now: number, sealHour: number): number {
  const d = new Date(now);
  return sinceDayStart(sealHour) - sinceDayStart(d.getHours() + d.getMinutes() / 60 + d.getSeconds() / 3600);
}

/** "3 h 10 min", "3 h", "25 min". Rounds down. */
export function formatSpan(ms: number): string {
  const h = Math.floor(ms / HOUR);
  const min = Math.floor((ms % HOUR) / MINUTE);
  if (h === 0) return `${min} min`;
  return min === 0 ? `${h} h` : `${h} h ${min} min`;
}
