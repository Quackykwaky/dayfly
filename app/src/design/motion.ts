import type { Transition } from 'motion/react';

/** Motion presets. Use these instead of ad hoc numbers. */
export const springs = {
  /** controls, thumbs, presses */
  snappy: { type: 'spring', stiffness: 560, damping: 36, mass: 0.8 },
  /** screens, sheets, anything large */
  gentle: { type: 'spring', stiffness: 300, damping: 34, mass: 1 },
  /** a tick being painted, a clip being kept. Reserved for reward. */
  paint: { type: 'spring', stiffness: 520, damping: 14, mass: 0.7 },
} as const satisfies Record<string, Transition>;

export const durations = { fast: 0.12, base: 0.22, slow: 0.42 } as const;
export const easings = {
  out: [0.22, 1, 0.36, 1],
  inOut: [0.65, 0, 0.35, 1],
} as const;
