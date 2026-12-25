import { memo, useState, type ReactNode } from 'react';
import { AnimatePresence, motion, useReducedMotion, type Transition } from 'motion/react';
import type { HourTint } from '../contracts';
import { Icon } from './Icon';
import { easings, springs } from './motion';
import { currentTint, TINT } from './tints';

type Tone = 'paper' | 'film';
type Ticks = readonly (HourTint | null)[];

interface TickProps {
  angle: number; c: number; r: number; w: number; unit: number;
  painted: HourTint | null; live: number; liveTint: HourTint; armed: boolean; delay: number; fresh: boolean; reduce: boolean;
}
const Tick = memo(function Tick({ angle, c, r, w, unit, painted, live, liveTint, armed, delay, fresh, reduce }: TickProps) {
  const y1 = c - r;
  const base = armed ? 9.5 : 6.5;
  // live fill stops short of the painted length, so keeping a clip has somewhere to spring to
  const reach = painted ? 12.5 : live * 9.5;
  const t: Transition = reduce ? { duration: 0 }
    : painted ? { ...springs.paint, delay }
      : live > 0 ? { duration: 0.09, ease: 'linear' } : { duration: 0.28, ease: easings.out };
  const on = painted !== null || live > 0.02;
  return (
    <g transform={`rotate(${angle} ${c} ${c})`}>
      <motion.line className="df-tick" x1={c} x2={c} y1={y1} strokeWidth={w * 0.62} strokeLinecap="round" initial={false}
        animate={{ y2: y1 - base * unit }} data-armed={armed || undefined} transition={reduce ? { duration: 0 } : springs.snappy} />
      <motion.line x1={c} x2={c} y1={y1} stroke={TINT[painted ?? liveTint]} strokeLinecap="round"
        initial={fresh && !reduce ? { y2: y1, strokeWidth: w * 0.62, opacity: 0 } : false}
        animate={{ y2: y1 - reach * unit, strokeWidth: painted ? w : w * 0.8, opacity: on ? 1 : 0 }}
        transition={{ ...t, opacity: { duration: reduce ? 0 : 0.08, delay: painted && !reduce ? delay : 0 } }} />
    </g>
  );
});

interface RingProps {
  ticks: Ticks; size: number; r: number; unit: number;
  recordingMs?: number; armedCount?: number; tint?: HourTint; paintFrom?: number;
}
function TickRing({ ticks, size, r, unit, recordingMs = 0, armedCount = 0, tint = 'afternoon', paintFrom }: RingProps) {
  const reduce = useReducedMotion() ?? false;
  const n = Math.max(ticks.length, 1);
  const firstFree = ticks.findIndex((t) => t === null);
  const start = firstFree < 0 ? ticks.length : firstFree;
  // ticks kept while mounted pop one after another, from where the ring last stood
  const [seen, setSeen] = useState({ to: start, from: paintFrom ?? start });
  if (seen.to !== start) setSeen({ to: start, from: Math.min(seen.to, start) });
  const w = Math.min(5.5 * unit, ((2 * Math.PI * r) / n) * 0.46);
  return (
    <svg className="df-ring" width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
      {ticks.map((t, i) => (
        <Tick key={i} angle={(i * 360) / n} c={size / 2} r={r} w={w} unit={unit} painted={t}
          live={t ? 0 : Math.min(1, Math.max(0, recordingMs / 1000 - (i - start)))} liveTint={tint}
          armed={!t && i >= start && i < start + armedCount}
          delay={i >= seen.from ? Math.min((i - seen.from) * 0.06, 1.8) : 0}
          fresh={paintFrom !== undefined && i >= paintFrom && t !== null} reduce={reduce} />
      ))}
    </svg>
  );
}

export type ShutterState = 'idle' | 'countdown' | 'recording' | 'full';
export interface ShutterProps {
  /** BudgetState.ticks */
  ticks: Ticks;
  /** seconds left before this recording; the live countdown is worked out here */
  remainingSec: number;
  recordingMs?: number;
  /** longest clip allowed now, BudgetState.maxNextClipMs */
  maxMs?: number;
  state: ShutterState;
  /** asked to stop, running to the end of the current second: the disc settles */
  finishing?: boolean;
  /** always fires. Meaning by state: idle = start, countdown = cancel, recording = stop, full = go to the day */
  onPress: () => void;
  /** colour of the current hour: core tintOf(clock.now()) */
  tint?: HourTint;
  /** 'film' when the shutter sits over the viewfinder */
  tone?: Tone;
  /** diameter of the button in px, clamped to 84..104. The ring adds 60 % around it. */
  size?: number;
  /** index of the first newly kept tick; those ticks spring in on mount */
  paintFrom?: number;
  disabled?: boolean;
}

export function Shutter({
  ticks, remainingSec, recordingMs = 0, maxMs = 5000, state, finishing, onPress, tint = currentTint(), tone = 'paper', size = 88, paintFrom, disabled,
}: ShutterProps) {
  const reduce = useReducedMotion() ?? false;
  const d = Math.min(104, Math.max(84, size));
  const unit = d / 88;
  const box = Math.round(d * 1.6);
  const rec = state === 'recording';
  const ms = rec ? recordingMs : 0;
  const whole = Math.max(0, Math.round(remainingSec));
  const left = Math.max(0, Math.ceil(whole - ms / 1000));
  // the disc turns into a stop square at the one second mark, when stopping becomes possible
  const canStop = rec && !finishing && ms >= 1000;
  const s = left === 1 ? 'second' : 'seconds';
  const label = state === 'full' ? `All ${ticks.length} seconds kept. See your day`
    : state === 'countdown' ? 'Cancel countdown'
      : finishing ? 'Finishing the clip'
        : rec ? `Stop recording. ${left} ${s} left`
        : `Record a clip. ${left} of ${ticks.length} seconds left`;
  return (
    <div className="df-shutter" data-state={state} data-tone={tone} data-tint={tint} style={{ width: box, height: box }}>
      <TickRing ticks={ticks} size={box} r={d / 2 + 9 * unit} unit={unit} recordingMs={ms} tint={tint} paintFrom={paintFrom}
        armedCount={state === 'countdown' || rec ? Math.ceil(maxMs / 1000) : 0} />
      <button type="button" aria-label={label} disabled={disabled} onClick={onPress} style={{ width: d, height: d, fontSize: d * 0.45 }}>
        <motion.i className="df-shutter-disc" initial={false}
          animate={{ scale: finishing ? 1 : rec ? 0.84 : state === 'countdown' ? 0.72 : 1, borderRadius: canStop ? d * 0.27 : d / 2 }}
          transition={reduce ? { duration: 0 } : springs.snappy} />
        <AnimatePresence initial={false} mode="popLayout">
          <motion.span key={state === 'full' || state === 'countdown' ? state : 'n'} className="df-shutter-face"
            initial={reduce ? false : { opacity: 0, scale: 0.6 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.6 }}
            transition={reduce ? { duration: 0 } : { duration: 0.18, ease: easings.out }}>
            {state === 'full' ? <Icon name="check" size={d * 0.44} weight={2.4} />
              : state === 'countdown' ? <Icon name="close" size={d * 0.32} weight={2.2} />
                : left}
          </motion.span>
        </AnimatePresence>
      </button>
    </div>
  );
}

export interface BudgetRingProps {
  ticks: Ticks;
  /** outer diameter in px */
  size?: number;
  /** centred inside the ring */
  children?: ReactNode;
  tone?: Tone;
  /** index of the first newly kept tick; those ticks spring in on mount. 0 paints the whole day. */
  paintFrom?: number;
}
/** The same ring without the button: preview, review, day summaries. */
export function BudgetRing({ ticks, size = 120, children, tone = 'paper', paintFrom }: BudgetRingProps) {
  const kept = ticks.filter(Boolean).length;
  const unit = size / 141;
  return (
    <div className="df-budget" data-tone={tone} style={{ width: size, height: size }}>
      <span className="df-sr">{`${kept} of ${ticks.length} seconds kept`}</span>
      <TickRing ticks={ticks} size={size} r={53 * unit} unit={unit} paintFrom={paintFrom} />
      {children != null && <div className="df-budget-in">{children}</div>}
    </div>
  );
}
