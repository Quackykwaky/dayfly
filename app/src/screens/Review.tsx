import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { dayBounds, daySummary, tintOf } from '../core';
import { copy } from '../core/copy';
import { Button, Icon, springs } from '../design';
import { feel } from '../state/feedback';
import { back, go } from '../state/router';
import { store, useApp, useClips, useDay } from '../state/store';
import { Dialog, Header, Movie, Tid, longDate, time } from './ui';

export function Review({ dayKey }: { dayKey: string }) {
  const day = useDay(dayKey);
  const clips = useClips(dayKey); // the raw list: clips left out stay visible here
  const isToday = useApp((s) => s.today) === dayKey;
  const [at, setAt] = useState(0);
  const [paused, setPaused] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const strip = useRef<HTMLDivElement>(null);
  const making = useRef(false);

  useEffect(() => {
    const d = store.get().days[dayKey];
    if (!d || d.status === 'sealed' || store.get().jobs[dayKey]?.state === 'running') { go(d ? `film/${dayKey}` : '', { replace: true }); return; }
    store.startReview(dayKey).catch(() => store.say('That could not be saved. Try again.'));
    // Walking away means the day goes on.
    return () => { if (!making.current && store.get().today === dayKey) void store.reopen(dayKey).catch(() => {}); };
  }, [dayKey]);
  useEffect(() => {
    // Only the strip moves. scrollIntoView would drag the whole page along on a phone held sideways.
    const s = strip.current, item = s?.children[at] as HTMLElement | undefined;
    if (s && item) s.scrollTo({ left: item.offsetLeft - s.offsetLeft - (s.clientWidth - item.offsetWidth) / 2, behavior: 'smooth' });
  }, [at]);

  if (!day || !clips.length) return (
    <div className="screen"><Header title={copy.review.title} />
      <div className="empty"><h2>{copy.review.emptyTitle}</h2><p>{copy.review.emptyBody}</p></div></div>
  );
  const clip = clips[Math.min(at, clips.length - 1)];
  const sum = daySummary(day, clips);
  const next = () => { for (let i = 1; i <= clips.length; i++) { const n = (at + i) % clips.length; if (!clips[n].removed || clips.every((c) => c.removed)) { setAt(n); return; } } };
  const toggle = async () => {
    feel('tap');
    try { await store.setRemoved(clip, !clip.removed); } catch { store.say('That could not be saved. Try again.'); }
  };
  const make = () => {
    making.current = true;
    feel('tap');
    const empty = sum.moments === 0;
    void store.seal(dayKey);
    go(empty ? '' : `film/${dayKey}`, { replace: true });
  };
  const alone = clips.filter((c) => !c.removed).length <= 1;
  return (
    <div className="screen review" data-testid="screen-review">
      <Header title={copy.review.title} sub={isToday ? undefined : longDate(dayBounds(dayKey).start)} onBack={back} />
      <p className="lead">{copy.review.body}</p>
      <div className="review-stage" data-tone="film" data-out={clip.removed || undefined}>
        <Movie key={clip.id} blob={clip.blob} poster={clip.poster} whole until={clip.durationMs} paused={paused || confirm} loop={!!clip.removed || alone} onEnded={next} testid="review-video" label={`Clip from ${time(clip.takenAt)}`} />
        <button type="button" className="review-tap" data-testid="review-play" aria-label={paused ? 'Play' : 'Pause'} onClick={() => setPaused(!paused)}>
          {paused && <Icon name="play" size={44} />}
        </button>
        <span className="chip-film review-time">{time(clip.takenAt)}</span>
        <AnimatePresence>{clip.removed && <motion.span className="chip-film review-out" initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} transition={springs.snappy}>{copy.review.leftOut}</motion.span>}</AnimatePresence>
        <div className="review-toggle">
          <Tid id="leave-out"><Button tone="film" variant={clip.removed ? 'primary' : 'soft'} size="sm" icon={clip.removed ? 'undo' : 'close'} onClick={() => void toggle()}>{clip.removed ? copy.review.putBack : copy.review.leaveOut}</Button></Tid>
        </div>
      </div>
      <div className="strip" ref={strip}>
        {clips.map((c, i) => (
          <button key={c.id} type="button" className="strip-item" data-tint={tintOf(c.takenAt)} data-out={c.removed || undefined} aria-current={i === at || undefined}
            data-testid={`review-clip-${i}`} aria-label={`Clip from ${time(c.takenAt)}${c.removed ? ', left out' : ''}`} onClick={() => { setAt(i); setPaused(false); }}>
            <img src={c.poster} alt="" />{c.removed && <Icon name="close" size={22} />}
          </button>
        ))}
      </div>
      <div className="foot">
        <p data-testid="review-summary">{sum.moments ? copy.review.summary(sum.moments, sum.keptSec) : copy.review.allRemovedTitle}</p>
        {sum.moments ? <Tid id="make-film"><Button block size="lg" onClick={() => setConfirm(true)}>{copy.review.make}</Button></Tid>
          : <Tid id="end-without-film"><Button block size="lg" variant="soft" onClick={() => setConfirm(true)}>Close the day without a film</Button></Tid>}
      </div>
      <Dialog open={confirm} onClose={() => setConfirm(false)} title={copy.review.confirmTitle}>
        <div className="stack">
          <p className="quiet">{sum.moments ? copy.review.confirmBody : copy.review.allRemovedBody}</p>
          <Tid id="confirm-make"><Button block size="lg" onClick={make}>{sum.moments ? copy.review.confirmAction : 'Close the day'}</Button></Tid>
          <Tid id="confirm-cancel"><Button block variant="soft" onClick={() => setConfirm(false)}>{copy.review.confirmCancel}</Button></Tid>
        </div>
      </Dialog>
    </div>
  );
}
