import type { FilmFormat } from '../contracts';
import geistUrl from '@fontsource-variable/geist/files/geist-latin-wght-normal.woff2?url';

export type G = CanvasRenderingContext2D;
/** Draws the current picture, upright, into the given rectangle. */
export type Draw = (g: G, x: number, y: number, w: number, h: number) => void;
export interface Overlay { time?: string; label?: string; title?: string }

const FAMILY = 'Dayfly Film';
const FONT = `"${FAMILY}", "Geist Variable", system-ui, sans-serif`;
let font: Promise<unknown> | undefined;
/** The film brings its own copy of Geist, so a time never changes typeface half way through. */
export const loadFont = () => (font ??= new FontFace(FAMILY, `url("${geistUrl}")`, { weight: '100 900' }).load()
  .then((f) => document.fonts.add(f)).catch(() => { font = undefined; }));

/** For a frame 1080 px on its short side: left margin and distance from the bottom, clear of the captions and buttons social apps lay over a post. */
const SAFE: Record<FilmFormat, [number, number]> = { '9:16': [72, 400], '1:1': [56, 60], '16:9': [72, 72] };
const TITLE_MS = 1900, TITLE_FADE_MS = 400;
/** Fill the frame when that crops at most about a sixth of the clip; otherwise show the whole clip. */
const NEAR = 1.2;

export const hhmm = (epochMs: number) => {
  const d = new Date(epochMs);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

const sheet = (w: number, h: number): G => {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h));
  const g = c.getContext('2d')!;
  g.imageSmoothingQuality = 'high';
  return g;
};
interface Line { image: HTMLCanvasElement; x: number; y: number }

export class Painter {
  readonly canvas: HTMLCanvasElement;
  private readonly g: G;
  private readonly steps: G[];
  private text: Line | null = null;
  private title: Line | null = null;

  constructor(private readonly w: number, private readonly h: number, private readonly format: FilmFormat) {
    this.canvas = document.createElement('canvas');
    this.canvas.width = w; this.canvas.height = h;
    this.g = this.canvas.getContext('2d', { alpha: false })!;
    // Blur by shrinking and growing: smooth, cheap without a GPU, and works where canvas filters do not (Safari).
    this.steps = [8, 16, 32, 64, 32, 16].map((k) => sheet(w / k, h / k));
  }

  overlay({ time, label, title }: Overlay) {
    this.text = time || label ? this.write([[time, 500], [label, 600]], 42, 0) : null;
    this.title = title ? this.write([[title, 600]], 60, this.text ? 64 : 0) : null;
  }

  private write(parts: [string | undefined, number][], size: number, lift: number): Line {
    const k = Math.min(this.w, this.h) / 1080;
    const [x, bottom] = SAFE[this.format].map((n) => n * k), pad = 24 * k, gap = 18 * k;
    size *= k; lift *= k;
    const end = pad + this.w - x * 2;
    const g = sheet(end + pad, size * 1.4 + pad * 2);
    let at = pad;
    g.fillStyle = '#fff';
    g.shadowColor = 'rgba(0,0,0,.5)'; g.shadowBlur = 16 * k; g.shadowOffsetY = k;
    for (const [text, weight] of parts) {
      if (!text) continue;
      g.font = `${weight} ${size}px ${FONT}`;
      const letters = Array.from(text);
      let shown = text;
      while (letters.length > 1 && at + g.measureText(shown).width > end) { letters.pop(); shown = letters.join('').trimEnd() + '…'; }
      g.fillText(shown, at, pad + size);
      g.fillText(shown, at, pad + size); // twice: a firmer shadow keeps small type readable on pale, busy pictures
      at += g.measureText(shown).width + gap;
    }
    return { image: g.canvas, x: x - pad, y: this.h - bottom - lift - size - pad };
  }

  /** Paints one frame of the film: srcW x srcH is the clip's displayed size, filmMs the position in the film. */
  frame(draw: Draw, srcW: number, srcH: number, filmMs: number) {
    const { g, w, h, steps } = this;
    const ratio = (srcW / srcH) / (w / h);
    const place = (to: G, cw: number, ch: number, cover: boolean) => {
      const k = (cover ? Math.max : Math.min)(cw / srcW, ch / srcH);
      draw(to, (cw - srcW * k) / 2, (ch - srcH * k) / 2, srcW * k, srcH * k);
    };
    if (Math.max(ratio, 1 / ratio) <= NEAR) {
      place(g, w, h, true);
    } else {
      place(steps[0], steps[0].canvas.width, steps[0].canvas.height, true);
      for (let i = 1; i < steps.length; i++) steps[i].drawImage(steps[i - 1].canvas, 0, 0, steps[i].canvas.width, steps[i].canvas.height);
      g.drawImage(steps[steps.length - 1].canvas, 0, 0, w, h);
      g.fillStyle = 'rgba(0,0,0,.28)';
      g.fillRect(0, 0, w, h);
      place(g, w, h, false);
    }
    if (this.text) g.drawImage(this.text.image, this.text.x, this.text.y);
    if (this.title && filmMs < TITLE_MS) {
      g.globalAlpha = Math.min(1, (TITLE_MS - filmMs) / TITLE_FADE_MS);
      g.drawImage(this.title.image, this.title.x, this.title.y);
      g.globalAlpha = 1;
    }
  }
}
