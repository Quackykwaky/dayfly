import type { Settings } from '../contracts';
import { configureFeedback, haptic, playSound, type FeedbackKind } from '../design';

export const applyFeedback = (s: Pick<Settings, 'haptics' | 'sounds'>) => configureFeedback({ haptics: s.haptics, sounds: s.sounds });
/** design's haptic() already prefers the Android bridge when there is one. */
export function feel(kind: FeedbackKind, sound = true) {
  haptic(kind);
  if (sound) playSound(kind);
}
export const tickSound = () => playSound('tick');
