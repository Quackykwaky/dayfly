import { useState, type ReactNode } from 'react';
import { motion } from 'motion/react';
import type { Clip } from '../contracts';
import { budgetOf, dayBounds, daySummary, isSealTime, timelineOf, tintOf } from '../core';
import { clipSec, leftSec } from '../core/budget';
import { copy } from '../core/copy';
import { BudgetRing, Button, IconButton } from '../design';
import { feel } from '../state/feedback';
import { go, useBackHandler } from '../state/router';
import { useApp, useClips, useDay } from '../state/store';
import { Header, Movie, Tid, longDate, time } from './ui';

export function Today() {
  const key = useApp((s) => s.today);
  const now = useApp((s) => s.now);
  const settings = useApp((s) => s.settings);
  const day = useDay(key);
  const clips = useClips(key);
  const [open, setOpen] = useState<Clip | null>(null);
  if (!day) return null;
  const budget = budgetOf(day, clips);
  const items = timelineOf(clips, now, key);
  const ready = isSealTime(now, settings);
  const sealed = day.status === 'sealed';
  const left = leftSec(budget);
  return (
    <div className="screen" data-testid="screen-today">
      <Header title={copy.timeline.title} sub={longDate(dayBounds(key).start)} right={
        <Tid id="nav-days"><IconButton label={copy.timeline.pastTitle} icon="clock" tone="soft" size={44} onClick={() => go('days')} /></Tid>} />
      <div className="today-ring" data-tint={tintOf(now)}>
        <BudgetRing ticks={budget.ticks} size={196} paintFrom={0}>
          <span className="today-num" data-testid="remaining">{left}</span>
          <span className="today-unit">{left === 1 ? 'second left' : 'seconds left'}</span>
        </BudgetRing>
        <p>{sealed || left === 0 ? daySummary(day, clips).line : clips.length ? copy.timeline.remaining(left) : ''}</p>
      </div>

      {clips.length === 0 ? (
        <div className="empty">
          <h2>{sealed ? copy.past.quietDay : copy.timeline.emptyTitle}</h2>
          {!sealed && <p>{copy.timeline.emptyBody}</p>}
          {!sealed && <Tid id="empty-camera"><Button onClick={() => go('')}>{copy.timeline.emptyAction}</Button></Tid>}
        </div>
      ) : (
        <ol className="tl" data-testid="timeline">
          {items.map((it, i) => it.kind === 'gap' ? (
            <li key={`g${it.fromMs}`} className="tl-gap" data-testid="timeline-gap" style={{ minHeight: 44 + Math.min(72, ((it.toMs - it.fromMs) / 3_600_000) * 16) }}>
              <span className="tl-line" /><p>{it.label}</p>
            </li>
          ) : (
            <motion.li key={it.clip.id} className="tl-clip" data-tint={it.tint} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i, 8) * 0.035, duration: 0.3 }}>
              <time>{time(it.clip.takenAt)}</time>
              <i className="tl-dot" />
              <button type="button" className="thumb" data-wide={it.clip.width > it.clip.height || undefined} data-testid={`clip-${clips.indexOf(it.clip)}`}
                aria-label={`${copy.timeline.play}, ${time(it.clip.takenAt)}`} onClick={() => { feel('tap'); setOpen(it.clip); }}>
                <img src={it.clip.poster} alt="" />
                <span className="chip-film">{clipSec(it.clip)} s</span>
              </button>
            </motion.li>
          ))}
          {!sealed && <li className="tl-now"><time>{time(now)}</time><i className="tl-dot" /><p>{copy.timeline.now}</p></li>}
        </ol>
      )}

      {clips.length > 0 && (sealed ? day.film && (
        <div className="foot"><Tid id="open-film"><Button block size="lg" icon="play" onClick={() => go(`film/${key}`)}>Watch the film</Button></Tid></div>
      ) : ready || budget.full ? (
        <div className="foot foot-sticky">
          {ready && <p>{copy.review.readyTitle}</p>}
          <Tid id="finish-day"><Button block size="lg" onClick={() => go(`review/${key}`)}>{copy.review.readyAction}</Button></Tid>
        </div>
      ) : (
        <div className="quiet-end"><Tid id="finish-day"><Button variant="ghost" size="sm" onClick={() => go(`review/${key}`)}>Finish the day</Button></Tid></div>
      ))}
      {open && <Viewer clip={open} onClose={() => setOpen(null)} note={sealed ? '' : copy.timeline.locked} />}
    </div>
  );
}

export function Viewer({ clip, note, onClose, action }: { clip: Pick<Clip, 'blob' | 'poster' | 'takenAt' | 'durationMs'>; note: string; onClose: () => void; action?: ReactNode }) {
  useBackHandler(true, onClose);
  return (
    <motion.div className="preview" data-tone="film" role="dialog" aria-modal="true" aria-label={`Clip from ${time(clip.takenAt)}`} data-testid="clip-viewer"
      initial={{ opacity: 0, scale: 0.94 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.22 }}>
      <Movie blob={clip.blob} poster={clip.poster} loop whole until={clip.durationMs} />
      <div className="viewer-top"><span className="chip-film">{time(clip.takenAt)}</span>
        <Tid id="viewer-close"><IconButton label={copy.common.close} icon="close" tone="film" onClick={onClose} /></Tid></div>
      {(note || action) && <div className="viewer-note">{note && <p>{note}</p>}{action}</div>}
    </motion.div>
  );
}
