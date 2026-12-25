import { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import type { Clip } from '../contracts';
import { budgetOf, legalDuration } from '../core';
import { usedSec } from '../core/budget';
import { copy } from '../core/copy';
import { Button } from '../design';
import { feel } from '../state/feedback';
import { fileExt, saveFile } from '../state/native';
import { useBackHandler } from '../state/router';
import { store } from '../state/store';
import type { KeepProblem, KeepResult, PendingTake } from '../state/store';
import { Dialog, Movie, Tid, time } from './ui';

/** Seconds this take would colour in, so the number always agrees with the ring. */
export function costSec(budgetMs: number, clips: Clip[], take: PendingTake): number {
  const before = budgetOf({ budgetMs }, clips);
  const durationMs = legalDuration(take.rec.durationMs, before.remainingMs);
  if (durationMs === null) return 0;
  return usedSec(budgetOf({ budgetMs }, [...clips, { id: '~', takenAt: take.takenAt, durationMs } as Clip])) - usedSec(before);
}

const PROBLEM: Record<KeepProblem, { title: string; body: string }> = {
  quota: { title: copy.preview.saveFailedTitle, body: copy.preview.saveFailedBody },
  storage: { title: copy.preview.saveFailedTitle, body: 'Nothing was charged. Try again, or save it to your phone.' },
  full: { title: copy.camera.full, body: 'There is no room left for this one. You can still save it to your phone.' },
  closed: { title: 'That day is already closed', body: 'This clip cannot join its film. You can still save it to your phone.' },
  'too-short': { title: 'Too short to keep', body: copy.camera.tooShort },
};

interface Props { take: PendingTake; cost: number; note: string; keep: () => Promise<KeepResult>; onKept: (from: DOMRect) => void }
export function Preview({ take, cost, note, keep, onKept }: Props) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<KeepProblem | null>(null);
  const [leaving, setLeaving] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  useBackHandler(!leaving, () => setLeaving(true));
  useEffect(() => { title.current?.focus({ preventScroll: true }); }, [take.id]);

  const onKeep = async () => {
    if (busy) return;
    setBusy(true);
    const rect = box.current!.getBoundingClientRect();
    const r = await keep();
    setBusy(false);
    if (r.ok) { feel('accept'); onKept(rect); } else setProblem(r.problem);
  };
  const discard = () => { feel('tap'); setLeaving(false); void store.discardTake(); };
  const { rec } = take;
  const lost = problem && problem !== 'quota' && problem !== 'storage';
  return (
    <motion.div ref={box} className="preview" data-tone="film" data-testid="preview" initial={{ opacity: 0, scale: 0.98 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.2 }}>
      <Movie blob={rec.blob} poster={rec.poster} loop whole until={rec.durationMs} testid="preview-video" label="The clip you just filmed" />
      <div className="preview-foot">
        <div className="preview-text">
          <h2 ref={title} tabIndex={-1}>{copy.preview.title}</h2>
          <p><b>{cost > 0 ? copy.preview.cost(cost) : time(take.takenAt)}</b> {note}</p>
        </div>
        <div className="row2">
          <Tid id="retake"><Button tone="film" variant="soft" size="lg" icon="retake" block disabled={busy} onClick={discard}>{copy.preview.retake}</Button></Tid>
          <Tid id="keep"><Button tone="film" size="lg" icon="check" block busy={busy} onClick={() => void onKeep()}>{copy.preview.keep}</Button></Tid>
        </div>
      </div>
      <Dialog open={leaving} onClose={() => setLeaving(false)} title={copy.preview.discardTitle}>
        <div className="stack">
          <Tid id="discard-stay"><Button block onClick={() => setLeaving(false)}>{copy.preview.discardStay}</Button></Tid>
          <Tid id="discard-confirm"><Button block variant="soft" onClick={discard}>{copy.preview.discardConfirm}</Button></Tid>
        </div>
      </Dialog>
      <Dialog open={!!problem} onClose={() => setProblem(null)} title={!problem ? '' : problem === 'closed' && take.swarmCode ? copy.errors.net.ended.title : PROBLEM[problem].title}>
        <div className="stack">
          <p className="quiet">{problem && PROBLEM[problem].body}</p>
          {!lost && <Tid id="keep-again"><Button block onClick={() => { setProblem(null); void onKeep(); }}>{copy.common.tryAgain}</Button></Tid>}
          <Tid id="rescue-save"><Button block variant={lost ? 'primary' : 'soft'} icon="download" onClick={() => {
            saveFile(rec.blob, `dayfly-clip-${take.takenAt}.${fileExt(rec.mime)}`).then(() => store.say(copy.film.saved), () => store.say('That could not be saved.'));
          }}>Save to this device</Button></Tid>
          {lost && <Tid id="rescue-discard"><Button block variant="soft" onClick={discard}>{copy.preview.discardConfirm}</Button></Tid>}
        </div>
      </Dialog>
    </motion.div>
  );
}

/** The kept clip on its way into the timeline button. Measured once; removed by the clock, so it can never be left behind. */
export function Flyer({ src, from, to, onDone }: { src: string; from: DOMRect; to: DOMRect; onDone: () => void }) {
  const done = useRef(onDone);
  done.current = onDone;
  const [path] = useState(() => {
    // Fixed children are placed relative to .view, which contains them.
    const v = document.querySelector('.view')?.getBoundingClientRect();
    const at = (r: DOMRect) => ({ left: r.left - (v?.left ?? 0), top: r.top - (v?.top ?? 0), width: r.width, height: r.height });
    return { initial: { ...at(from), borderRadius: 30, opacity: 1 }, animate: { ...at(to), borderRadius: 18, opacity: [1, 1, 0.9] } };
  });
  useEffect(() => { const t = setTimeout(() => done.current(), 540); return () => clearTimeout(t); }, []);
  return <motion.img className="flyer" src={src} alt="" aria-hidden="true" {...path} transition={{ duration: 0.52, ease: [0.5, 0, 0.12, 1] }} />;
}
