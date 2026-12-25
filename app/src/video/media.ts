import { ALL_FORMATS, BlobSource, CanvasSink, Input } from 'mediabunny';

export const openInput = (blob: Blob) => new Input({ formats: ALL_FORMATS, source: new BlobSource(blob) });

export interface Info { durationMs: number; width: number; height: number; poster: string }
const POSTER = 360; // short side in px

function posterFrom(source: CanvasImageSource, w: number, h: number): string {
  const k = Math.min(1, POSTER / Math.min(w, h));
  const c = document.createElement('canvas');
  c.width = Math.round(w * k); c.height = Math.round(h * k);
  c.getContext('2d')!.drawImage(source, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.75);
}

/** True length, displayed size and a poster, read from the finished file and not from the stream. */
export async function inspect(blob: Blob): Promise<Info> {
  const input = openInput(blob);
  try {
    const track = await input.getPrimaryVideoTrack();
    if (track && await track.canDecode()) {
      const first = await track.getFirstTimestamp();
      const length = await track.computeDuration() - first;
      const frame = await new CanvasSink(track).getCanvas(first + length * 0.35);
      if (frame && length > 0) {
        const [width, height] = [await track.getDisplayWidth(), await track.getDisplayHeight()];
        return { durationMs: length * 1000, width, height, poster: posterFrom(frame.canvas, width, height) };
      }
    }
  } catch { /* no WebCodecs, or an unusual container: ask the browser's own player below */ } finally { input.dispose(); }

  const { video, release } = await loadVideo(blob);
  try {
    if (!Number.isFinite(video.duration)) await seek(video, 1e7); // streamed WebM has no length until read to the end
    const length = video.duration;
    await seek(video, length * 0.35);
    return { durationMs: length * 1000, width: video.videoWidth, height: video.videoHeight, poster: posterFrom(video, video.videoWidth, video.videoHeight) };
  } finally { release(); }
}

export function withTimeout<T>(p: Promise<T>, ms: number, what: string): Promise<T> {
  let id = 0;
  return Promise.race([p, new Promise<never>((_, no) => { id = window.setTimeout(() => no(new Error(`${what} timed out`)), ms); })])
    .finally(() => clearTimeout(id));
}

const seek = (video: HTMLVideoElement, t: number) => withTimeout(new Promise<void>((ok) => {
  video.addEventListener('seeked', () => ok(), { once: true });
  video.currentTime = t;
}), 4000, 'Seek');

export async function loadVideo(blob: Blob) {
  const video = document.createElement('video');
  const url = URL.createObjectURL(blob);
  const release = () => { video.onerror = null; video.pause(); video.removeAttribute('src'); video.load(); URL.revokeObjectURL(url); };
  video.playsInline = true; video.preload = 'auto'; video.muted = true;
  try {
    await withTimeout(new Promise<void>((ok, no) => {
      video.onloadeddata = () => ok();
      video.onerror = () => no(new Error(video.error?.message || 'This clip cannot be played'));
      video.src = url;
      video.load();
    }), 8000, 'Loading the clip');
    if (!video.videoWidth) throw new Error('This clip has no picture');
    return { video, release };
  } catch (e) { release(); throw e; }
}
