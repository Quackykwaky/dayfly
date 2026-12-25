import type { CameraSource, Facing, SampleClip } from '../contracts';
import { CameraError, toCameraError } from './errors';
import { warmEncoder } from './record';

const stopAll = (s: MediaStream | null) => s?.getTracks().forEach((t) => t.stop());
const other = (f: Facing): Facing => (f === 'user' ? 'environment' : 'user');
const superseded = () => new CameraError('unknown', 'Superseded by a newer request');

// Width and height are in sensor terms: phones held upright rotate this to 1080x1920 themselves,
// while asking for a tall frame makes several of them crop or fall back to a low resolution.
const videoFor = (facing: Facing): MediaTrackConstraints => ({
  facingMode: { ideal: facing }, width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30, max: 30 },
});
// The point is how the room sounded, so no voice-call processing.
const AUDIO: MediaTrackConstraints = { echoCancellation: false, noiseSuppression: false, autoGainControl: true };

export function createLiveCamera(): CameraSource {
  let stream: MediaStream | null = null;
  let turn = 0; // open/flip/close may overlap; only the latest one may keep a camera

  const get = async (constraints: MediaStreamConstraints, mine: number) => {
    const s = await navigator.mediaDevices.getUserMedia(constraints);
    if (mine !== turn) { stopAll(s); throw superseded(); }
    return s;
  };

  const start = async (facing: Facing, mine: number, mic?: MediaStreamTrack): Promise<MediaStream> => {
    const video = videoFor(facing);
    let s: MediaStream;
    if (mic) {
      s = await get({ video }, mine);
      s.addTrack(mic);
    } else {
      try {
        s = await get({ video, audio: AUDIO }, mine);
      } catch (e) {
        if (e instanceof CameraError) throw e;
        // Missing, refused or busy microphone: a silent clip beats no clip. If it was the camera, this fails too.
        s = await get({ video }, mine);
      }
    }
    const actual = s.getVideoTracks()[0]?.getSettings().facingMode;
    cam.facing = actual === 'user' || actual === 'environment' ? actual : facing;
    return s;
  };

  const cam: CameraSource = {
    kind: 'live',
    facing: 'environment',
    async open(facing) {
      if (!globalThis.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
        throw new CameraError('insecure', 'The camera needs https or localhost');
      }
      const mine = ++turn;
      stopAll(stream);
      stream = null;
      void warmEncoder();
      try {
        return (stream = await start(facing, mine));
      } catch (e) { throw toCameraError(e); }
    },
    async flip() {
      const from = cam.facing;
      if (!stream) return cam.open(other(from));
      const mine = ++turn;
      // Many phones cannot run both cameras, so the old one goes first. The microphone stays open throughout.
      const mic = stream.getAudioTracks().find((t) => t.readyState === 'live');
      stream.getVideoTracks().forEach((t) => t.stop());
      try {
        try {
          stream = await start(other(from), mine, mic);
        } catch (e) {
          if (mine !== turn) throw e;
          stream = await start(from, mine, mic); // no usable second camera: back to the first
        }
        return stream;
      } catch (e) {
        mic?.stop();
        if (mine === turn) stream = null;
        throw toCameraError(e);
      }
    },
    close() {
      turn++;
      stopAll(stream);
      stream = null;
    },
  };
  return cam;
}

/** Plays a sample clip through a canvas and Web Audio, giving record() a stream just like a real camera's. */
export function createSimCamera(pick: () => SampleClip): CameraSource {
  let turn = 0;
  let dispose: (() => void) | null = null;

  const start = async (facing: Facing): Promise<MediaStream> => {
    const mine = ++turn;
    dispose?.();
    dispose = null;
    cam.facing = facing;
    void warmEncoder();

    const url = new URL(pick().file, document.baseURI).href;
    const video = document.createElement('video');
    const ctx = new AudioContext();
    const undo: (() => void)[] = [];
    const cleanup = () => { undo.splice(0).forEach((f) => f()); };
    undo.push(() => { video.onerror = null; video.pause(); video.removeAttribute('src'); video.load(); void ctx.close(); });

    try {
      // The element is muted and its sound decoded separately: a page without a user gesture may still
      // show the picture, and nothing is ever connected to the speakers.
      video.muted = true; video.loop = true; video.playsInline = true;
      const ready = new Promise<void>((ok, no) => {
        video.onloadeddata = () => ok();
        video.onerror = () => no(new CameraError('missing', `Sample not playable: ${url}`));
      });
      video.src = url;
      const sound = fetch(url).then((r) => r.arrayBuffer()).then((b) => ctx.decodeAudioData(b)).catch(() => null);
      await ready;
      const buffer = await sound;
      if (mine !== turn) throw superseded();

      const canvas = document.createElement('canvas');
      canvas.width = video.videoWidth; canvas.height = video.videoHeight;
      const g = canvas.getContext('2d', { alpha: false })!;
      let live = true;
      undo.push(() => { live = false; });
      const draw = () => {
        if (!live) return;
        g.drawImage(video, 0, 0);
        // Only when the sample has a new picture: drawing on every screen refresh floods a slow graphics chip.
        if ('requestVideoFrameCallback' in video) video.requestVideoFrameCallback(draw); else requestAnimationFrame(draw);
      };
      draw();

      const stream = canvas.captureStream(30);
      undo.push(() => stopAll(stream));
      if (buffer) {
        const out = ctx.createMediaStreamDestination();
        let node: AudioBufferSourceNode | null = null;
        const sync = () => {
          node?.stop();
          node = ctx.createBufferSource();
          node.buffer = buffer;
          node.connect(out);
          node.start(0, Math.min(video.currentTime, buffer.duration));
        };
        // A suspended context delivers no audio at all, which can stall a recorder; join only once it runs.
        const join = () => {
          if (!live || ctx.state !== 'running' || stream.getAudioTracks().length) return;
          stream.addTrack(out.stream.getAudioTracks()[0]);
          sync();
        };
        const wake = () => { ctx.resume().catch(() => {}); };
        ctx.addEventListener('statechange', join);
        video.addEventListener('seeked', () => { if (live && stream.getAudioTracks().length) sync(); }); // each loop
        for (const type of ['pointerdown', 'keydown', 'click']) {
          addEventListener(type, wake, true);
          undo.push(() => removeEventListener(type, wake, true));
        }
        wake();
        join();
      }
      await video.play();
      if (mine !== turn) throw superseded();
      dispose = cleanup;
      return stream;
    } catch (e) {
      cleanup();
      throw toCameraError(e);
    }
  };

  const cam: CameraSource = {
    kind: 'sim',
    facing: 'environment',
    open: start,
    flip: () => start(other(cam.facing)),
    close() { turn++; dispose?.(); dispose = null; },
  };
  return cam;
}
