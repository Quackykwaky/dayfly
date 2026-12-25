import type { Recording } from '../contracts';
import { CameraError, abortError, toCameraError } from './errors';
import { inspect } from './media';

function recorderTypes(audio: boolean): string[] {
  const list = audio
    ? ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/mp4;codecs=avc1.42E028,mp4a.40.2', 'video/mp4',
      'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm']
    : ['video/mp4;codecs=avc1.640028', 'video/mp4;codecs=avc1.42E028', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
  return typeof MediaRecorder === 'undefined' ? [] : list.filter((t) => MediaRecorder.isTypeSupported(t));
}

/** Creates and starts a recorder with the first type that really works here. */
export function startRecorder(stream: MediaStream, options: MediaRecorderOptions, prepare: (r: MediaRecorder) => void): MediaRecorder {
  let last: unknown = new CameraError('unknown', 'This browser cannot record video');
  for (const mimeType of recorderTypes(stream.getAudioTracks().length > 0)) {
    try {
      const r = new MediaRecorder(stream, { ...options, mimeType });
      prepare(r);
      r.start();
      return r;
    } catch (e) { last = e; }
  }
  throw last;
}

let warming: Promise<void> | null = null;
let warm = false;
/**
 * Chrome drops every picture that arrives while its first encoder is starting, which takes one to two seconds: the
 * first clip after opening the app would have sound and no video. A throwaway recording gets that over with.
 */
export function warmEncoder(): Promise<void> {
  return (warming ??= new Promise<void>((ready) => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 320;
    const g = canvas.getContext('2d')!;
    let hue = 0, recorder: MediaRecorder | undefined;
    const paint = setInterval(() => { g.fillStyle = `hsl(${hue += 40} 50% 50%)`; g.fillRect(0, 0, 320, 320); }, 33);
    const end = () => {
      if (warm) return;
      warm = true;
      clearInterval(paint);
      clearTimeout(limit);
      if (recorder && recorder.state !== 'inactive') recorder.stop();
      stream?.getTracks().forEach((t) => t.stop());
      ready();
    };
    const limit = setTimeout(end, WARMUP_MS);
    let stream: MediaStream | undefined;
    try {
      stream = canvas.captureStream(30);
      recorder = startRecorder(stream, {}, (r) => { r.onstart = r.onerror = end; });
    } catch { end(); }
  }));
}

/**
 * A busy encoder can lose the first tenth of a second, so the recorder always rolls on this long after the end.
 * durationMs never includes it, and compile() trims to durationMs.
 */
const TAIL_MS = 200;
/**
 * Android's hardware encoders start late and drop the pictures until then, so a five second clip could hold four and a
 * half. There the recorder also makes up for the time it needed to start, within reason.
 */
const LATE_START = /Android/i.test(globalThis.navigator?.userAgent ?? '');
const MAX_TAIL_MS = 2000;
/** Stopping before the encoder has delivered anything can lose the whole clip, so give a slow one this long. */
const WARMUP_MS = 4000;

/**
 * Records at once (after warmEncoder(), should that still be running) and stops by itself at maxMs. `done` rejects with an AbortError after cancel(), or with a CameraError
 * when the camera is lost. `mirror` is accepted but does not change the file: only previews are mirrored.
 */
export function record(stream: MediaStream, opts: { maxMs: number; mirror?: boolean; onTick?: (ms: number) => void }) {
  let recorder: MediaRecorder | undefined;
  let outcome: 'keep' | 'cancel' | CameraError | null = null; // null: nobody has asked it to stop
  let from = 0; // the file begins at start(); Chrome's 'start' event can come a second later
  let flowing = false; // 'start' fires once the first encoded data exists
  let late = 0; // how long that took
  let limit = opts.maxMs;
  let timer = 0;
  let raf = 0;
  const chunks: Blob[] = [];
  const picture = stream.getVideoTracks()[0] as MediaStreamTrack | undefined;

  const quiet = () => { clearTimeout(timer); cancelAnimationFrame(raf); picture?.removeEventListener('ended', lost); };
  const halt = () => { if (recorder && recorder.state !== 'inactive') recorder.stop(); };
  const finish = (how: 'cancel' | CameraError) => {
    if (outcome) return;
    outcome = how;
    quiet();
    if (recorder) halt(); else discard(how === 'cancel' ? abortError() : how);
  };
  const keep = () => {
    if (outcome) return;
    if (!recorder) { finish(new CameraError('unknown', 'Stopped before the recording began')); return; }
    outcome = 'keep';
    limit = Math.min(opts.maxMs, performance.now() - from);
    quiet();
    const stopWhenReady = () => {
      const tail = LATE_START ? Math.min(MAX_TAIL_MS, TAIL_MS + 200 + late) : TAIL_MS;
      const now = performance.now() - from;
      if (flowing ? now >= limit + tail : now > limit + WARMUP_MS) halt();
      else timer = window.setTimeout(stopWhenReady, 30);
    };
    timer = window.setTimeout(stopWhenReady, TAIL_MS);
  };
  const lost = () => finish(new CameraError('busy', 'The camera was taken away during the recording'));

  let discard: (e: unknown) => void = () => {};
  const done = new Promise<Recording>((resolve, reject) => {
    discard = reject;
    const begin = () => {
      if (outcome) return;
      if (picture?.readyState !== 'live') { reject(new CameraError('busy', 'The camera is not running')); return; }
      const { width = 1280, height = 720 } = picture.getSettings();
      const deliver = async (mime: string) => {
        const blob = new Blob(chunks, { type: mime.split(';')[0] });
        if (!blob.size) throw new CameraError('unknown', 'Nothing was recorded');
        const info = await inspect(blob);
        const durationMs = Math.round(Math.min(info.durationMs, limit));
        return { blob, mime: blob.type, durationMs, width: info.width, height: info.height, poster: info.poster };
      };
      try {
        // A private copy of the track list: a track joining the preview later would abort the recorder.
        recorder = startRecorder(new MediaStream(stream.getTracks().filter((t) => t.readyState === 'live')), {
          videoBitsPerSecond: Math.round(Math.max(2.5e6, Math.min(8e6, width * height * 30 * 0.11))),
          audioBitsPerSecond: 128_000,
        }, (r) => {
          r.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
          r.onstart = () => { flowing = true; late = performance.now() - from; };
          r.onerror = (e) => {
            outcome = toCameraError((e as ErrorEvent).error ?? e);
            quiet();
            reject(outcome);
            halt();
          };
          r.onstop = () => {
            quiet();
            // With every track gone the browser stops the recorder itself, sometimes before 'ended' reaches us.
            outcome ??= new CameraError('busy', 'The camera stopped during the recording');
            if (outcome === 'cancel') reject(abortError());
            else if (outcome !== 'keep') reject(outcome);
            else deliver(r.mimeType || chunks[0]?.type || 'video/webm').then(resolve, (e) => reject(toCameraError(e)));
          };
        });
        from = performance.now();
        picture.addEventListener('ended', lost);
        timer = window.setTimeout(keep, opts.maxMs);
        const tick = () => {
          opts.onTick?.(Math.min(opts.maxMs, performance.now() - from));
          raf = requestAnimationFrame(tick);
        };
        raf = requestAnimationFrame(tick);
      } catch (e) { quiet(); reject(toCameraError(e)); }
    };
    if (warm) begin(); else void warmEncoder().then(begin);
  });
  done.catch(() => {}); // callers that cancel need not listen

  const cancel = () => {
    if (outcome === 'keep') { outcome = 'cancel'; quiet(); discard(abortError()); halt(); } // stopped, still being saved
    else finish('cancel');
  };
  return { stop: keep, cancel, done };
}
