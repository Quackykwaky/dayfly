import type { HourTint } from '../contracts';

export const TINTS: readonly HourTint[] = ['dawn', 'morning', 'noon', 'afternoon', 'evening', 'night'];
/** Raw values, for canvas and SVG. In CSS prefer var(--tint-*). Keep in step with tokens.css. */
export const TINT: Record<HourTint, string> = {
  dawn: '#FF9DB0', morning: '#FFC531', noon: '#8BD450', afternoon: '#2FBFEF', evening: '#FF7A45', night: '#6B6BF2',
};
/** Text in the colour of the hour: at least 4.5:1 on paper and on the soft tint. */
export const TINT_INK: Record<HourTint, string> = {
  dawn: '#A82A4A', morning: '#7D5200', noon: '#386C10', afternoon: '#06617F', evening: '#A93A0C', night: '#4442BE',
};
export const TINT_SOFT: Record<HourTint, string> = {
  dawn: '#FFEEF1', morning: '#FFF5DB', noon: '#EFF9E6', afternoon: '#E3F6FD', evening: '#FFEDE5', night: '#EDEDFE',
};
/** Fallback only. Screens should pass core's tintOf(clock.now()) so simulated time works. */
export function currentTint(d = new Date()): HourTint {
  const h = d.getHours();
  if (h < 4 || h >= 21) return 'night';
  if (h < 8) return 'dawn';
  if (h < 11) return 'morning';
  if (h < 14) return 'noon';
  if (h < 17) return 'afternoon';
  return 'evening';
}
