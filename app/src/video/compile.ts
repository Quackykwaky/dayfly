import { FILM_SIZE, type CompileOptions, type CompileResult, type FilmSegment } from '../contracts';
import { abortError } from './errors';
import { canUseWebCodecs, compileFast } from './fast';
import { NothingToFilm, type Job, type Made, type Shot } from './job';
import { hhmm, loadFont } from './paint';
import { compileRealtime } from './realtime';

/** Makes one film from the given clips, oldest first. Aborting rejects with an AbortError. */
export async function compile(segments: FilmSegment[], opts: CompileOptions): Promise<CompileResult> {
  const [width, height] = FILM_SIZE[opts.format];
  const check = () => { if (opts.signal?.aborted) throw abortError(); };
  check();
  if (!segments.length) throw new NothingToFilm();
  await loadFont();

  const shots: Shot[] = segments
    .map((s, index) => ({ ...s, index, overlay: { time: opts.timestamps ? hhmm(s.takenAt) : undefined, label: s.label, title: opts.title } }))
    .sort((a, b) => a.takenAt - b.takenAt || a.index - b.index);

  let best = 0;
  const run = async (engine: CompileResult['engine'], make: (job: Job) => Promise<Made>): Promise<CompileResult> => {
    const skipped: CompileResult['skipped'] = [];
    const made = await make({
      shots, width, height, opts, check,
      skip: (index, reason) => { skipped.push({ index, reason: reason instanceof Error ? reason.message : String(reason) }); },
      progress: (p) => { if (p > best) opts.onProgress?.(best = Math.min(1, p)); },
    });
    check();
    opts.onProgress?.(1);
    skipped.sort((a, b) => a.index - b.index);
    return { film: { ...made, format: opts.format, createdAt: Date.now() }, engine, skipped };
  };

  if (await canUseWebCodecs(width, height)) {
    try {
      return await run('webcodecs', compileFast);
    } catch (e) {
      check();
      if (e instanceof NothingToFilm) throw e;
      console.warn('Fast film engine failed, recording in real time instead', e);
    }
  }
  return run('realtime', compileRealtime);
}
