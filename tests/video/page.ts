// Runs inside Chrome. Thin helpers around the real video module; assertions live in run.mjs.
import * as V from '../../app/src/video';
import type { CompileOptions, FilmSegment, Recording } from '../../app/src/contracts';

const get = async (url: string) => (await fetch(url)).blob();
const save = async (name: string, blob: Blob) => { await fetch(`/save/${name}`, { method: 'POST', body: blob }); };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const plain = ({ blob, poster, ...r }: Recording) => ({ ...r, size: blob.size, poster: poster.slice(0, 23), posterSize: poster.length });
const caught = (e: any) => ({ name: e.name, code: e.code, message: e.message });
const outcome = (p: Promise<unknown>) => p.then((v) => ({ ok: v }), caught);

const takes: Record<string, Recording> = {};
type Seg = { url?: string; take?: string; bytes?: number; ms: number; at: number; label?: string };
const load = async (s: Seg): Promise<FilmSegment> => ({
  blob: s.take ? takes[s.take].blob : s.bytes ? new Blob([crypto.getRandomValues(new Uint8Array(s.bytes))], { type: 'video/mp4' }) : await get(s.url!),
  durationMs: s.ms, takenAt: s.at, label: s.label,
});

const T = {
  V, sleep, outcome, plain,
  async film(name: string, segs: Seg[], opts: Partial<CompileOptions>) {
    const list = await Promise.all(segs.map(load));
    const progress: number[] = [];
    const t = performance.now();
    const r = await V.compile(list, { format: '9:16', timestamps: true, onProgress: (p) => progress.push(p), ...opts });
    const tookMs = performance.now() - t;
    await save(name, r.film.blob);
    const { blob, ...film } = r.film;
    return { film: { ...film, size: blob.size }, engine: r.engine, skipped: r.skipped, tookMs,
      progressOk: progress.at(-1) === 1 && progress.every((p, i) => !i || p >= progress[i - 1]) };
  },
  async take(name: string, stream: MediaStream, maxMs: number, stopAt?: number) {
    let ticks = 0, last = 0;
    const r = V.record(stream, { maxMs, onTick: (ms) => { ticks++; last = ms; if (stopAt && ms >= stopAt) r.stop(); } });
    const rec = await r.done;
    takes[name] = rec;
    await save(name, rec.blob);
    return { ...plain(rec), ticks, last };
  },
  tracks: (s: MediaStream) => s.getTracks().map((t) => `${t.kind}:${t.readyState}`).sort(),
};
declare global { interface Window { T: typeof T } }
window.T = T;
document.title = 'ready';
