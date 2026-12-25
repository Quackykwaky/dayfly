import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import type { Clip, Film, FilmFormat, HourTint } from '../contracts';
import { chronological, dayBounds, daySummary, tintOf } from '../core';
import { copy } from '../core/copy';
import { BudgetRing, Button, Icon, IconButton, Segmented, springs } from '../design';
import { feel } from '../state/feedback';
import { fileExt, saveFile, shareFile } from '../state/native';
import { go } from '../state/router';
import { store, useApp, useClips, useDay } from '../state/store';
import { swarms, useSwarms } from '../state/swarm';
import { Dialog, Header, Movie, Tid, longDate } from './ui';

const FORMATS = (['9:16', '1:1', '16:9'] as const).map((value) => ({ value, label: copy.film.formats[value] }));

/** Thirty ticks shared out between the clips by length, so the ring looks right for a film of any size. */
function filmTicks(clips: Pick<Clip, 'takenAt' | 'durationMs'>[]): HourTint[] {
  const total = clips.reduce((t, c) => t + c.durationMs, 0);
  const sorted = [...clips].sort((a, b) => a.takenAt - b.takenAt);
  return Array.from({ length: 30 }, (_, i) => {
    let at = ((i + 0.5) / 30) * total;
    return tintOf((sorted.find((c) => (at -= c.durationMs) <= 0) ?? sorted.at(-1))?.takenAt ?? 0);
  });
}

/** The ring fills with the day's own colours, in order, while the film is being made. */
export function Making({ progress, ticks, posters }: { progress: number; ticks: (HourTint | null)[]; posters: string[] }) {
  const [i, setI] = useState(0);
  useEffect(() => { const t = setInterval(() => setI((n) => n + 1), 900); return () => clearInterval(t); }, []);
  const lit = ticks.map((t, n) => (n < Math.floor(progress * ticks.length) ? t : null));
  const poster = posters[i % Math.max(1, posters.length)];
  return (
    <div className="making" data-testid="making">
      <BudgetRing ticks={lit} size={264}>
        <div className="making-disc">
          <AnimatePresence initial={false}>
            {poster && <motion.img key={i} src={poster} alt="" initial={{ opacity: 0, scale: 1.12 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.5 }} />}
          </AnimatePresence>
          <span data-testid="making-progress">{copy.film.progress(progress)}</span>
        </div>
      </BudgetRing>
      <h1 tabIndex={-1}>{copy.film.makingTitle}</h1>
      <p role="status">{copy.film.makingBody} {copy.film.makingHint}</p>
    </div>
  );
}

export function DayFilm({ dayKey }: { dayKey: string }) {
  const day = useDay(dayKey);
  const clips = useClips(dayKey);
  const job = useApp((s) => s.jobs[dayKey]);
  const skipped = useApp((s) => s.skipped[dayKey] ?? 0);
  const isToday = useApp((s) => s.today) === dayKey;
  const [wasMade] = useState(() => day?.status !== 'sealed');
  const kept = useMemo(() => chronological(clips), [clips]);
  useEffect(() => { if (!day) go('days', { replace: true }); }, [day]);
  if (!day) return null;
  if (job?.state === 'failed') return <Failed onRetry={() => void store.seal(dayKey)} clips={kept} unreadable={job.unreadable} />;
  if (day.status !== 'sealed') {
    if (!job) return <Unmade dayKey={dayKey} />;
    const ticks = filmTicks(kept);
    return <div className="screen"><Making progress={job.progress} ticks={ticks} posters={kept.flatMap((c) => c.poster ?? [])} /></div>;
  }
  const sum = daySummary(day, clips);
  return (
    <FilmView key={day.film?.createdAt ?? 0} film={day.film} fresh={wasMade} poster={kept[0]?.poster} title={isToday && wasMade ? copy.film.readyTitle : new Date(dayBounds(dayKey).start).toLocaleDateString('en-GB', { weekday: 'long' })}
      sub={longDate(dayBounds(dayKey).start)} line={sum.line} skipped={skipped} name={`dayfly-${dayKey}`}
      convert={(f, p, s) => store.filmAs(dayKey, f, p, s)}
      remove={{ title: 'Delete this whole day?', body: 'The film and its clips go from this device for good.', run: async () => { await store.deleteDay(dayKey); } }} />
  );
}

function Unmade({ dayKey }: { dayKey: string }) {
  useEffect(() => { go(`review/${dayKey}`, { replace: true }); }, [dayKey]);
  return null;
}

export function SwarmFilm({ code }: { code: string }) {
  const saved = useSwarms((s) => s.swarms[code]);
  const loaded = useSwarms((s) => s.loaded);
  const job = useApp((s) => s.jobs[`swarm:${code}`]);
  const [fresh] = useState(() => !saved?.film);
  useEffect(() => {
    if (loaded && !saved) go('swarm', { replace: true });
    else if (saved && !saved.film && !job && swarms.needsFilm(code)) void swarms.makeFilm(code);
  }, [loaded, saved, code, job]);
  const has = !!saved?.film;
  useEffect(() => { if (has) void swarms.refresh(code); }, [has, code]);
  if (!saved) return null;
  if (job?.state === 'failed') return <Failed onRetry={() => void swarms.makeFilm(code)} clips={[]} />;
  if (job || !saved.film) {
    const ticks = filmTicks(saved.swarm.clips);
    return <div className="screen"><Making progress={job?.progress ?? 0} ticks={ticks} posters={[]} /></div>;
  }
  return (
    <FilmView key={saved.film.createdAt} film={saved.film} fresh={fresh} title={saved.swarm.title} sub={longDate(saved.swarm.createdAt)} skipped={saved.skipped ?? 0} name={`dayfly-swarm-${code.toLowerCase()}`}
      line={copy.swarm.endedBody(new Set(saved.swarm.clips.map((c) => c.memberId)).size, saved.swarm.clips.length)}
      convert={(f, p, s) => swarms.filmAs(code, f, p, s)} remake={swarms.needsFilm(code) ? () => void swarms.makeFilm(code) : undefined}
      remove={{ title: 'Delete this film?', body: 'It goes from this device. Your friends keep theirs.', run: () => swarms.leave(code) }} />
  );
}

function Failed({ onRetry, clips, unreadable }: { onRetry: () => void; clips: Clip[]; unreadable?: boolean }) {
  return (
    <div className="screen"><Header title="" />
      <div className="empty" role="alert">
        <h2>{copy.film.failedTitle}</h2><p>{unreadable ? 'None of the clips could be read here. They are still on this device, and you can save them.' : copy.film.failedBody}</p>
        <Tid id="film-retry"><Button onClick={onRetry}>{copy.film.failedAction}</Button></Tid>
        {clips.length > 0 && <Tid id="save-clips"><Button variant="ghost" onClick={() => {
          void (async () => { for (const c of clips) { await saveFile(c.blob, `dayfly-clip-${c.takenAt}.${fileExt(c.mime)}`); await new Promise((r) => setTimeout(r, 400)); } store.say(copy.film.saved); })().catch(() => store.say('That could not be saved.'));
        }}>Save the clips instead</Button></Tid>}
      </div>
    </div>
  );
}

interface ViewProps {
  film?: Film; fresh: boolean; poster?: string; title: string; sub: string; line: string; skipped: number; name: string;
  convert: (f: FilmFormat, onProgress: (p: number) => void, signal: AbortSignal) => Promise<Film>;
  /** set when the clips changed after this film was made */
  remake?: () => void;
  remove: { title: string; body: string; run: () => Promise<void> };
}
function FilmView(p: ViewProps) {
  const [format, setFormat] = useState<FilmFormat>('9:16');
  const [shown, setShown] = useState<Film | undefined>(p.film);
  const [progress, setProgress] = useState<number | null>(null);
  const [paused, setPaused] = useState(false);
  const [at, setAt] = useState(0);
  const [busy, setBusy] = useState<'save' | 'share' | null>(null);
  const [deleting, setDeleting] = useState(false);
  const work = useRef<AbortController | null>(null);
  useEffect(() => { if (p.fresh && p.film) feel('film'); return () => work.current?.abort(); }, []);

  const pick = async (f: FilmFormat) => {
    work.current?.abort();
    const mine = work.current = new AbortController();
    const before = shown?.format ?? '9:16';
    setFormat(f);
    setProgress(f === p.film?.format ? null : 0);
    try {
      const film = await p.convert(f, (n) => { if (work.current === mine) setProgress(n); }, mine.signal);
      if (work.current !== mine) return;
      setShown(film); setPaused(false); setAt(0);
    } catch (e) {
      if (work.current !== mine || mine.signal.aborted) return;
      console.warn('Reshaping failed', e);
      setFormat(before);
      store.say('That shape did not work out. The tall film is safe.');
    }
    if (work.current === mine) setProgress(null);
  };
  const send = async (how: 'save' | 'share') => {
    if (!shown || busy) return;
    feel('tap');
    setBusy(how);
    const name = `${p.name}${shown.format === '9:16' ? '' : `-${shown.format.replace(':', 'x')}`}.${fileExt(shown.mime)}`;
    try {
      const r = await (how === 'save' ? saveFile : shareFile)(shown.blob, name);
      if (r === 'saved') store.say(how === 'share' ? 'Sharing is not available here, so it was saved instead.' : window.DayflyNative ? (window.DayflyNative.platform === 'ios' ? 'Saved to Photos' : 'Saved to Movies, in Dayfly') : copy.film.saved);
    } catch (e) { console.warn(e); store.say('That did not work. Try again.'); }
    setBusy(null);
  };
  const ratio = shown ? shown.width / shown.height : 9 / 16;
  return (
    <div className="screen film" data-testid="screen-film">
      <Header title={p.title} sub={p.sub} right={<Tid id="film-delete"><IconButton label="Delete" icon="trash" tone="soft" size={44} onClick={() => setDeleting(true)} /></Tid>} />
      {shown ? <>
        <div className="film-stage">
          <motion.div className="film-frame" data-tone="film" layout style={{ aspectRatio: ratio, ['--r' as string]: ratio }}
            initial={p.fresh ? { opacity: 0, scale: 0.86 } : false} animate={{ opacity: 1, scale: 1 }} transition={springs.gentle}>
            <Movie key={shown.format} blob={shown.blob} poster={shown.format === '9:16' ? p.poster : undefined} paused={paused || progress !== null} testid="film-video" label={p.title}
              onEnded={() => setPaused(true)} onTime={(t, d) => setAt(d > 0 && Number.isFinite(d) ? t / d : 0)} />
            <button type="button" className="review-tap" data-testid="film-play" aria-label={paused ? copy.film.replay : 'Pause'} onClick={() => setPaused(!paused)}>
              {paused && progress === null && <Icon name="play" size={48} />}
            </button>
            <i className="film-bar"><i style={{ transform: `scaleX(${at})` }} /></i>
            {progress !== null && <div className="film-convert" role="status"><b data-testid="convert-progress">{copy.film.progress(progress)}</b><span>Reshaping</span></div>}
          </motion.div>
        </div>
        <div className="film-foot">
          <p>{p.skipped ? copy.film.skipped(p.skipped) : p.line}</p>
          {p.remake && <Tid id="film-remake"><Button size="sm" variant="soft" icon="retake" onClick={p.remake}>The clips have changed. Make it again</Button></Tid>}
          <Tid id="format"><Segmented label={copy.film.formatLabel} value={format} options={FORMATS} onChange={(f) => void pick(f)} /></Tid>
          <small>{copy.film.formatHints[format]}</small>
          <div className="row2">
            <Tid id="film-save"><Button variant="soft" size="lg" icon="download" block busy={busy === 'save'} disabled={progress !== null} onClick={() => void send('save')}>{copy.common.save}</Button></Tid>
            <Tid id="film-share"><Button size="lg" icon="share" block busy={busy === 'share'} disabled={progress !== null} onClick={() => void send('share')}>{copy.film.share}</Button></Tid>
          </div>
        </div>
      </> : <div className="empty"><h2>{copy.past.quietDay}</h2><p>{p.line}</p></div>}
      <Dialog open={deleting} onClose={() => setDeleting(false)} title={p.remove.title}>
        <div className="stack">
          <p className="quiet">{p.remove.body}</p>
          <Tid id="delete-confirm"><Button block onClick={() => {
            p.remove.run().then(() => setDeleting(false), () => store.say('That did not work. Try again.'));
          }}>Delete for good</Button></Tid>
          <Tid id="delete-cancel"><Button block variant="soft" onClick={() => setDeleting(false)}>{copy.common.cancel}</Button></Tid>
        </div>
      </Dialog>
    </div>
  );
}
