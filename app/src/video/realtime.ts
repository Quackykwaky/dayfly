import { BufferTarget, Conversion, Mp4OutputFormat, Output, WebMOutputFormat } from 'mediabunny';
import { fade } from './fast';
import { AUDIO_BITS, FPS, NothingToFilm, VIDEO_BITS, type Job, type Made } from './job';
import { loadVideo, openInput, withTimeout } from './media';
import { Painter } from './paint';
import { startRecorder, warmEncoder } from './record';

const SCALE = 2 / 3;
const DRAIN_MS = 500;

/**
 * For browsers without H.264/AAC WebCodecs: plays the clips onto a canvas and records that, so it takes at least as
 * long as the film, at 720p so that slow encoders keep up. The page has to stay visible. Gives MP4 where MediaRecorder can, WebM elsewhere.
 */
export async function compileRealtime(job: Job): Promise<Made> {
  const { shots, opts } = job;
  const width = Math.round(job.width * SCALE), height = Math.round(job.height * SCALE);
  const painter = new Painter(width, height, opts.format);
  const ctx = new AudioContext();
  const planned = shots.reduce((n, s) => n + s.durationMs, 0);
  const chunks: Blob[] = [];
  let recorder: MediaRecorder | undefined;
  let stopped: Promise<void> | undefined;
  let stream: MediaStream | undefined;
  let planDone = 0, filmMs = 0;

  try {
    await warmEncoder();
    await Promise.race([ctx.resume(), new Promise((r) => setTimeout(r, 500))]);
    const audible = ctx.state === 'running'; // needs a tap somewhere on the page beforehand
    const out = ctx.createMediaStreamDestination();
    stream = painter.canvas.captureStream(FPS);
    if (audible) stream.addTrack(out.stream.getAudioTracks()[0]);

    for (const shot of shots) {
      job.check();
      let clip: Awaited<ReturnType<typeof loadVideo>> | undefined;
      let filming = false;
      try {
        clip = await loadVideo(shot.blob);
        const { video } = clip;
        const gain = ctx.createGain();
        gain.gain.value = 0;
        if (audible) {
          video.muted = false;
          ctx.createMediaElementSource(video).connect(gain).connect(out);
        }
        painter.overlay(shot.overlay);
        const paint = (ms: number) => painter.frame((g, x, y, w, h) => g.drawImage(video, x, y, w, h), video.videoWidth, video.videoHeight, filmMs + ms);
        paint(0);
        await withTimeout(video.play(), 5000, 'Playing the clip');

        filming = true;
        if (!recorder) {
          stopped = new Promise((ok, no) => {
            recorder = startRecorder(stream!, { videoBitsPerSecond: VIDEO_BITS(width, height), audioBitsPerSecond: AUDIO_BITS }, (r) => {
              r.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
              r.onstop = () => ok();
              r.onerror = (e) => no((e as ErrorEvent).error ?? new Error('The recorder failed'));
            });
          });
          stopped.catch(() => {});
        } else recorder.resume();
        if (!recorder) { await stopped; throw new Error('The recorder did not start'); }

        // durationMs may be rounded up past the end of the file; never film more than there is.
        const length = Math.min(shot.durationMs, Number.isFinite(video.duration) ? video.duration * 1000 : Infinity);
        const from = performance.now();
        fade(gain.gain, ctx.currentTime, length / 1000);
        let ms = 0, painted = -1;
        while ((ms = performance.now() - from) < length && !video.ended) {
          job.check();
          if (recorder.state === 'inactive') { await stopped; throw new Error('The recorder stopped early'); }
          const frame = Math.floor(ms * FPS / 1000); // displays refresh faster than the film; do not paint twice
          if (frame !== painted) {
            painted = frame;
            paint(ms);
            job.progress(0.95 * (planDone + ms) / planned);
          }
          await new Promise(requestAnimationFrame);
        }
        paint(Math.min(ms, length)); // a fresh last frame, or the picture ends before the sound
        await new Promise(requestAnimationFrame);
        recorder.pause();
        filmMs += Math.min(ms, length);
      } catch (e) {
        job.check();
        if (filming) throw e;
        job.skip(shot.index, e);
      } finally { clip?.release(); }
      planDone += shot.durationMs;
    }
    if (!recorder) throw new NothingToFilm();
    // Frames still queued in the encoder are lost on stop, so let it catch up while paused.
    await new Promise((r) => setTimeout(r, DRAIN_MS));
    job.check();
    recorder.stop();
    await stopped;
  } finally {
    if (recorder && recorder.state !== 'inactive') recorder.stop();
    stream?.getTracks().forEach((t) => t.stop());
    void ctx.close();
  }

  const mime = (recorder.mimeType || chunks[0].type).split(';')[0];
  const blob = await tidy(new Blob(chunks, { type: mime }), mime);
  return { blob, mime, durationMs: Math.round(await lengthOf(blob) ?? filmMs), width, height };
}

/** Recorder files carry no length and no index. This rewrites the container only; the encoded data is untouched. */
async function tidy(blob: Blob, mime: string): Promise<Blob> {
  const input = openInput(blob);
  try {
    const target = new BufferTarget();
    const output = new Output({ target, format: mime === 'video/mp4' ? new Mp4OutputFormat({ fastStart: 'in-memory' }) : new WebMOutputFormat() });
    const conversion = await Conversion.init({ input, output, copy: { mode: 'forced' }, showWarnings: false });
    if (!conversion.isValid) return blob;
    await conversion.execute();
    return new Blob([target.buffer!], { type: mime });
  } catch { return blob; } finally { input.dispose(); }
}

async function lengthOf(blob: Blob): Promise<number | null> {
  const input = openInput(blob);
  try { return await input.computeDuration() * 1000; } catch { return null; } finally { input.dispose(); }
}
