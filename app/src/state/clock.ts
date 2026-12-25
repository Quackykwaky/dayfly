import type { Clock } from '../contracts';

/** Wall clock with an offset. The offset only ever moves in a simulated day or under ?test=1. */
export class AppClock implements Clock {
  private offset = 0;
  private listeners = new Set<() => void>();
  readonly adjustable: boolean;
  constructor(adjustable: boolean) { this.adjustable = adjustable; }
  now() { return Date.now() + this.offset; }
  set(epochMs: number) {
    if (!this.adjustable) throw new Error('The real clock cannot be moved');
    this.offset = epochMs - Date.now();
    this.listeners.forEach((l) => l());
  }
  advance(ms: number) { this.set(this.now() + ms); }
  onJump(l: () => void) { this.listeners.add(l); return () => { this.listeners.delete(l); }; }
}
