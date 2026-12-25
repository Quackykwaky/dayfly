import {
  AudioBufferSource, AudioSampleSink, BufferTarget, CanvasSource, Mp4OutputFormat, Output, Quality, VideoSampleSink,
  canEncodeAudio, canEncodeVideo, type InputAudioTrack,
} from 'mediabunny';
import { AUDIO_BITS, FADE_S, FPS, NothingToFilm, VIDEO_BITS, type Job, type Made, type Shot } from './job';
import { openInput } from './media';
import { Painter } from './paint';

const RATE = 48_000, PER_FRAME = RATE / FPS;
const videoQuality = (w: number, h: number) => new Quality({ bitrate: VIDEO_BITS(w, h) });
const audioQuality = new Quality({ bitrate: AUDIO_BITS });

/** H.264 High, Main, Baseline at level 4.0. Some Android phones refuse High but take the others at full size. */
const PROFILES = ['avc1.640028', 'avc1.4d0028', 'avc1.42e028'];
async function pickProfile(width: number, height: number): Promise<string | undefined> {
  for (const fullCodecString of PROFILES) {
    if (await canEncodeVideo('avc', { width, height, quality: videoQuality(width, height), frameRate: FPS, fullCodecString })) return fullCodecString;
  }
  return undefined;
}

export async function canUseWebCodecs(width: number, height: number): Promise<boolean> {
  if (typeof VideoEncoder === 'undefined' || typeof VideoDecoder === 'undefined' || typeof AudioEncoder === 'undefined') return false;
  try {
    const [v, a] = await Promise.all([
      pickProfile(width, height),
      canEncodeAudio('aac', { numberOfChannels: 2, sampleRate: RATE, quality: audioQuality }),
    ]);
    return !!v && a;
  } catch { return false; }
}

/** Decodes, paints and encodes one frame at a time, so memory holds a handful of frames plus the finished file. */
export async function compileFast(job: Job): Promise<Made> {
  const { shots, width, height, opts } = job;
  const painter = new Painter(width, height, opts.format);
  const target = new BufferTarget();
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target });
  const video = new CanvasSource(painter.canvas, { codec: 'avc', fullCodecString: await pickProfile(width, height), quality: videoQuality(width, height), keyFrameInterval: 2 });
  const audio = new AudioBufferSource({ codec: 'aac', quality: audioQuality });
  output.addVideoTrack(video, { frameRate: FPS });
  output.addAudioTrack(audio);

  const planned = shots.reduce((n, s) => n + s.durationMs, 0);
  let planDone = 0;
  let frames = 0; // written so far. Sound is cut to whole frames too, so the two can never drift apart.
  try {
    await output.start();
    for (const shot of shots) {
      job.check();
      painter.overlay(shot.overlay);
      frames += await addShot(shot, async (i, count, paint) => {
        job.check();
        const at = frames + i;
        paint(painter, at * 1000 / FPS);
        await video.add(at / FPS, 1 / FPS, i === 0 ? { keyFrame: true } : undefined);
        job.progress(0.98 * (planDone + shot.durationMs * (i + 1) / count) / planned);
      }, (b) => audio.add(b), job);
      planDone += shot.durationMs;
    }
    if (!frames) throw new NothingToFilm();
    await output.finalize();
  } catch (e) {
    await output.cancel().catch(() => {});
    throw e;
  }
  return { blob: new Blob([target.buffer!], { type: 'video/mp4' }), mime: 'video/mp4', durationMs: Math.round(frames * 1000 / FPS), width, height };
}

/** Returns how many film frames the clip took. Failing to read a clip skips it; failing to encode is thrown. */
async function addShot(
  shot: Shot,
  put: (i: number, count: number, paint: (p: Painter, filmMs: number) => void) => Promise<void>,
  addAudio: (b: AudioBuffer) => Promise<void>,
  job: Job,
): Promise<number> {
  const input = openInput(shot.blob);
  let written = 0;
  let encoding = false;
  try {
    const track = await input.getPrimaryVideoTrack();
    if (!track) throw new Error('No picture in this clip');
    if (!await track.canDecode()) throw new Error(`This device cannot decode ${await track.getCodec() ?? 'this video'}`);
    // The first frame is the clip's time zero. Sound is read from the same instant, so offsets inside the file survive.
    const start = await track.getFirstTimestamp();
    // durationMs may be rounded up past the end of the file; never film more than there is.
    const seconds = Math.min(shot.durationMs / 1000, await track.computeDuration() - start);
    const count = Math.max(1, Math.floor(seconds * FPS + 0.1));

    const times = Array.from({ length: count }, (_, i) => start + i / FPS + 0.002);
    try {
      for await (const sample of new VideoSampleSink(track).samplesAtTimestamps(times)) {
        try {
          if (!sample) throw new Error('No readable frames in this clip');
          encoding = true;
          await put(written, count, (p, ms) => p.frame((g, x, y, w, h) => sample.draw(g, x, y, w, h), sample.displayWidth, sample.displayHeight, ms));
          encoding = false;
          written++;
        } finally { sample?.close(); }
      }
    } catch (e) {
      if (encoding || !written) throw e;
      // Damaged half way: keep the good part.
    }
    if (!written) throw new Error('No readable frames in this clip');
    const sound = await readSound(await input.getPrimaryAudioTrack().catch(() => null), start, written * PER_FRAME);
    encoding = true;
    await addAudio(sound);
    return written;
  } catch (e) {
    if (encoding) throw e;
    job.check();
    job.skip(shot.index, e);
    return 0;
  } finally { input.dispose(); }
}

/** Exactly `frames` of 48 kHz stereo, faded at both ends. Silence where there is no (readable) sound. */
async function readSound(track: InputAudioTrack | null, start: number, frames: number): Promise<AudioBuffer> {
  const seconds = frames / RATE;
  const mix = new OfflineAudioContext(2, frames, RATE);
  let source: AudioBuffer | null = null;
  let cursor: number | null = null;
  try {
    if (track && await track.canDecode()) {
      for await (const s of new AudioSampleSink(track).samples(start, start + seconds)) {
        try {
          source ??= new AudioBuffer({ numberOfChannels: s.numberOfChannels, sampleRate: s.sampleRate, length: Math.ceil((seconds + 0.1) * s.sampleRate) });
          if (s.sampleRate !== source.sampleRate) break;
          const stamp = Math.round((s.timestamp - start) * s.sampleRate);
          // Containers round timestamps (WebM to 1 ms); butt neighbours together or every packet would tick.
          const at: number = cursor !== null && Math.abs(stamp - cursor) < 0.01 * s.sampleRate ? cursor : stamp;
          const from = Math.max(0, -at), take = Math.min(s.numberOfFrames - from, source.length - at - from);
          if (take > 0) {
            const data = new Float32Array(take);
            for (let c = 0; c < Math.min(s.numberOfChannels, source.numberOfChannels); c++) {
              s.copyTo(data, { planeIndex: c, format: 'f32-planar', frameOffset: from, frameCount: take });
              source.copyToChannel(data, c, at + from);
            }
          }
          cursor = at + s.numberOfFrames;
        } finally { s.close(); }
      }
    }
  } catch { /* unreadable sound: whatever was read stays, the rest is silent */ }
  if (source) {
    const node = mix.createBufferSource(), gain = mix.createGain();
    node.buffer = source;
    fade(gain.gain, 0, seconds);
    node.connect(gain).connect(mix.destination);
    node.start();
  }
  return mix.startRendering();
}

export function fade(gain: AudioParam, at: number, seconds: number) {
  const edge = Math.min(FADE_S, seconds / 2);
  gain.setValueAtTime(0, at);
  gain.linearRampToValueAtTime(1, at + edge);
  gain.setValueAtTime(1, at + seconds - edge);
  gain.linearRampToValueAtTime(0, at + seconds);
}
