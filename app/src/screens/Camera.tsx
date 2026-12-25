import { useRef, useState, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { budgetOf, chronological, isSealTime, tintOf } from '../core';
import { leftSec, usedSec } from '../core/budget';
import { copy } from '../core/copy';
import { CaptureStage } from '../camera/CaptureStage';
import { Button, IconButton, springs, Wordmark } from '../design';
import { feel } from '../state/feedback';
import { go } from '../state/router';
import { store, useApp, useClips, useDay } from '../state/store';
import { Flyer, Preview, costSec } from './Preview';
import { Tid } from './ui';

export function Camera() {
  const today = useApp((s) => s.today);
  const now = useApp((s) => s.now);
  const settings = useApp((s) => s.settings);
  const autoSealed = useApp((s) => s.autoSealed);
  const pending = useApp((s) => s.pending);
  const day = useDay(today);
  const clips = useClips(today);
  const [later, setLater] = useState('');
  const [paintFrom, setPaintFrom] = useState<number>();
  const [fly, setFly] = useState<{ src: string; from: DOMRect } | null>(null);
  const slot = useRef<HTMLSpanElement>(null);
  if (!day) return null;

  const budget = budgetOf(day, clips);
  const last = clips.at(-1);
  const evening = isSealTime(now, settings);
  const take = pending && !pending.swarmCode ? pending : null;

  let closed: ReactNode = null;
  if (day.status === 'sealed') closed = (
    <Closed poster={last?.poster} title={day.film ? 'Today is a film' : 'Today is finished'} body="New seconds arrive at four in the morning.">
      {day.film && <Tid id="open-film"><Button tone="film" size="lg" icon="play" onClick={() => go(`film/${today}`)}>Watch it</Button></Tid>}
    </Closed>
  );
  else if (day.status === 'reviewing') closed = (
    <Closed poster={last?.poster} title="You were having a last look" body="Carry on, or go back to filming.">
      <Tid id="resume-review"><Button tone="film" size="lg" onClick={() => go(`review/${today}`)}>{copy.review.readyAction}</Button></Tid>
      <Tid id="reopen-day"><Button tone="film" variant="ghost" onClick={() => void store.reopen(today)}>{copy.review.backToDay}</Button></Tid>
    </Closed>
  );
  else if (budget.full) closed = (
    <Closed poster={last?.poster} title={evening ? copy.review.readyTitle : copy.camera.full} body={evening ? copy.review.readyBody : copy.camera.fullBody}>
      <Tid id="full-action"><Button tone="film" size="lg" onClick={() => go(evening ? `review/${today}` : 'today')}>{evening ? copy.review.readyAction : 'See my day'}</Button></Tid>
    </Closed>
  );

  const overlay = (
    <AnimatePresence>
      {autoSealed ? (
        <Card key="auto" text={copy.review.autoSealed} onClose={() => store.set({ autoSealed: null })}>
          <Tid id="autosealed-open"><Button tone="film" size="sm" onClick={() => { store.set({ autoSealed: null }); go(`film/${autoSealed}`); }}>Watch it</Button></Tid>
        </Card>
      ) : evening && chronological(clips).length > 0 && later !== today ? (
        <Card key="ready" title={copy.review.readyTitle} text={copy.review.readyBody} onClose={() => setLater(today)}>
          <Tid id="ready-review"><Button tone="film" size="sm" onClick={() => go(`review/${today}`)}>{copy.review.readyAction}</Button></Tid>
        </Card>
      ) : null}
    </AnimatePresence>
  );

  return (
    <div className="page-camera" data-testid="screen-camera">
      <h1 className="df-sr" tabIndex={-1}>Dayfly camera</h1>
      <CaptureStage ticks={budget.ticks} remainingSec={leftSec(budget)} maxMs={closed ? 0 : budget.maxNextClipMs} tint={tintOf(now)}
        closed={closed} full={day.status === 'sealed' || budget.full} fullLabel={day.status === 'sealed' ? 'day closed' : undefined}
        onFull={() => go(day.status === 'reviewing' ? `review/${today}` : 'today')} overlay={overlay} paintFrom={paintFrom}
        onTake={(t) => store.offerTake(t)}
        top={<>
          <Wordmark size={24} mono />
          <span className="finder-nav">
            <Tid id="nav-days"><IconButton tone="film" size={44} label={copy.timeline.pastTitle} icon="clock" onClick={() => go('days')} /></Tid>
            <Tid id="nav-swarm"><IconButton tone="film" size={44} label={copy.camera.openSwarm} icon="swarm" onClick={() => go('swarm')} /></Tid>
            <Tid id="nav-settings"><IconButton tone="film" size={44} label={copy.settings.title} icon="settings" onClick={() => go('settings')} /></Tid>
          </span>
        </>}
        left={
          <span ref={slot}>
            {last?.poster ? (
              <button type="button" className="tl-btn" data-testid="nav-today" aria-label={`${copy.camera.openTimeline}, ${copy.swarm.clips(clips.length)}`} onClick={() => go('today')}>
                <motion.img key={last.id} src={last.poster} alt="" initial={fly ? { scale: 1.25 } : false} animate={{ scale: 1 }} transition={springs.paint} />
              </button>
            ) : <Tid id="nav-today"><IconButton label={copy.camera.openTimeline} icon="timeline" tone="soft" size={56} onClick={() => go('today')} /></Tid>}
          </span>
        } />
      {take && (
        <Preview key={take.id} take={take} cost={costSec(day.budgetMs, clips, take)} note={clips.length ? copy.preview.retakeFree : copy.preview.keepNote}
          keep={() => { setPaintFrom(usedSec(budget)); return store.keepTake(); }}
          onKept={(from) => {
            setFly({ src: take.rec.poster, from });
            const s = store.get();
            if (budgetOf(s.days[s.today], s.clips[s.today] ?? []).full) setTimeout(() => feel('full'), 650);
          }} />
      )}
      {fly && slot.current && <Flyer src={fly.src} from={fly.from} to={slot.current.getBoundingClientRect()} onDone={() => setFly(null)} />}
    </div>
  );
}

export function Closed({ poster, title, body, children }: { poster?: string; title: string; body: string; children?: ReactNode }) {
  return (
    <motion.div className="closed" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.5 }}>
      {poster && <img src={poster} alt="" />}
      <div className="finder-mid finder-text"><h2>{title}</h2><p>{body}</p>{children}</div>
    </motion.div>
  );
}

function Card({ title, text, onClose, children }: { title?: string; text: string; onClose: () => void; children: ReactNode }) {
  return (
    <motion.div className="finder-card" initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 24 }} transition={springs.gentle}>
      <div>{title && <b>{title}</b>}<p>{text}</p></div>
      {children}
      <Tid id="card-dismiss"><IconButton label={copy.common.notNow} icon="close" size={44} onClick={onClose} /></Tid>
    </motion.div>
  );
}
