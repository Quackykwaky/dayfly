import type { CompileOptions, FilmSegment } from '../contracts';
import type { Overlay } from './paint';

export const FPS = 30;
export const FADE_S = 0.015; // at both ends of every clip, so cuts never click
export const VIDEO_BITS = (w: number, h: number) => Math.round(w * h * FPS * 0.13); // about 8 Mbit/s at 1080x1920
export const AUDIO_BITS = 160_000;

export interface Shot extends FilmSegment { index: number; overlay: Overlay }
export interface Job {
  shots: Shot[]; width: number; height: number; opts: CompileOptions;
  skip(index: number, reason: unknown): void;
  progress(p: number): void;
  /** throws once the caller has aborted */
  check(): void;
}
export interface Made { blob: Blob; mime: string; durationMs: number; width: number; height: number }

/** Every clip was unusable. Retrying with the other engine would not help. */
export class NothingToFilm extends Error {
  constructor() { super('None of the clips could be read'); this.name = 'NothingToFilm'; }
}
