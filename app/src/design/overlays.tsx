import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useDragControls, useReducedMotion, type PanInfo } from 'motion/react';
import type { Nudge } from '../contracts';
import { Icon, type IconName } from './Icon';
import { IconButton } from './controls';
import { easings, springs } from './motion';

export interface CountdownProps {
  /** 3, 2, 1. Null or 0 renders nothing. Fills its positioned parent. */
  value: number | null;
}
export function Countdown({ value }: CountdownProps) {
  const reduce = useReducedMotion();
  return (
    <div className="df-countdown" role="timer" aria-live="assertive">
      <AnimatePresence>
        {value ? (
          <motion.span key={value}
            initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 1.35, filter: 'blur(18px)' }}
            animate={reduce ? { opacity: 1 } : { opacity: 1, scale: 1, filter: 'blur(0px)' }}
            exit={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.78, filter: 'blur(12px)' }}
            transition={{ duration: reduce ? 0.1 : 0.38, ease: easings.out }}>{value}</motion.span>
        ) : null}
      </AnimatePresence>
    </div>
  );
}

export interface NudgePillProps {
  nudge: Nudge | null;
  /** called when it times out, is tapped, or is swiped up. Set nudge to null here. */
  onDone: () => void;
  /** ms on screen; default grows with the length of the text */
  duration?: number;
}
const TONE_ICON: Record<Nudge['tone'], IconName> = { calm: 'clock', play: 'camera', done: 'check' };

export function NudgePill({ nudge, onDone, duration }: NudgePillProps) {
  const reduce = useReducedMotion();
  const [held, setHeld] = useState(false);
  const done = useRef(onDone);
  done.current = onDone;
  const id = nudge?.id;
  const ms = duration ?? 2600 + ((nudge?.title.length ?? 0) + (nudge?.body?.length ?? 0)) * 38;
  useEffect(() => { setHeld(false); }, [id]);
  useEffect(() => {
    if (!id || held) return;
    const t = setTimeout(() => done.current(), ms);
    return () => clearTimeout(t);
  }, [id, ms, held]);
  const shut = 'inset(0% 42% 0% 42% round 30px)';
  const open = 'inset(0% 0% 0% 0% round 30px)';
  return (
    <div className="df-nudge" role="status">
      <AnimatePresence mode="wait">
        {nudge && (
          <motion.div key={nudge.id} className="df-nudge-float" data-tone="film"
            initial={reduce ? { opacity: 0 } : { opacity: 0, y: -28 }} animate={{ opacity: 1, y: 0 }}
            exit={reduce ? { opacity: 0 } : { opacity: 0, y: -28, transition: { duration: 0.24, delay: 0.1 } }} transition={springs.snappy}
            drag="y" dragConstraints={{ top: 0, bottom: 0 }} dragElastic={{ top: 0.8, bottom: 0.1 }}
            onDragEnd={(_: unknown, i: PanInfo) => { if (i.offset.y < -18 || i.velocity.y < -200) onDone(); }}>
            <motion.button type="button" className="df-nudge-pill" onClick={onDone}
              onHoverStart={() => setHeld(true)} onHoverEnd={() => setHeld(false)} onFocus={() => setHeld(true)} onBlur={() => setHeld(false)}
              initial={reduce ? false : { clipPath: shut }} animate={{ clipPath: open }}
              exit={reduce ? undefined : { clipPath: shut, transition: { duration: 0.22 } }}
              transition={{ ...springs.gentle, delay: 0.1 }}>
              <Icon name={TONE_ICON[nudge.tone]} size={22} />
              <motion.span initial={reduce ? false : { opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: reduce ? 0 : 0.2, duration: 0.24 }}>
                <b>{nudge.title}</b>
                {nudge.body && <span>{nudge.body}</span>}
              </motion.span>
              <span className="df-sr">Dismiss</span>
            </motion.button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export interface SheetProps {
  open: boolean;
  /** called on backdrop tap, Escape, drag down, and the close button */
  onClose: () => void;
  title: string;
  children: ReactNode;
}
const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';
const stack: symbol[] = []; // so Escape only closes the top sheet

export function Sheet(props: SheetProps) {
  return createPortal(<AnimatePresence>{props.open && <SheetBody key="sheet" {...props} />}</AnimatePresence>, document.body);
}
function SheetBody({ onClose, title, children }: SheetProps) {
  const reduce = useReducedMotion();
  const id = useId();
  const panel = useRef<HTMLDivElement>(null);
  // Read while rendering: by the time effects run, an autoFocus field in the sheet already has the focus.
  const [before] = useState(() => document.activeElement as HTMLElement | null);
  const drag = useDragControls();
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const me = Symbol();
    stack.push(me);
    // autoFocus inside the sheet wins; otherwise focus the panel so the title is read first
    if (!panel.current?.contains(document.activeElement)) panel.current?.focus({ preventScroll: true });
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (stack[stack.length - 1] !== me) return;
      if (e.key === 'Escape') { e.preventDefault(); close.current(); return; }
      if (e.key !== 'Tab' || !panel.current) return;
      const items = [...panel.current.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((x) => x.tabIndex >= 0 && x.offsetParent !== null);
      const first = items[0], last = items[items.length - 1], now = document.activeElement;
      if (!first) { e.preventDefault(); return; }
      const outside = !panel.current.contains(now) || now === panel.current;
      if (e.shiftKey && (now === first || outside)) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && (now === last || (outside && now !== panel.current))) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      stack.splice(stack.indexOf(me), 1);
      document.body.style.overflow = overflow;
      if (before?.isConnected) before.focus({ preventScroll: true });
    };
  }, []);
  const onDragEnd = useCallback((_: unknown, i: PanInfo) => { if (i.offset.y > 110 || i.velocity.y > 550) close.current(); }, []);
  return (
    <div className="df-sheet">
      <motion.div className="df-sheet-back" onClick={onClose} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.22 }} />
      <motion.div ref={panel} className="df-sheet-panel" role="dialog" aria-modal="true" aria-labelledby={id} tabIndex={-1}
        initial={reduce ? { opacity: 0 } : { y: '100%' }} animate={reduce ? { opacity: 1 } : { y: 0 }}
        exit={reduce ? { opacity: 0 } : { y: '100%', transition: { duration: 0.26, ease: easings.inOut } }} transition={springs.gentle}
        drag="y" dragListener={false} dragControls={drag} dragConstraints={{ top: 0, bottom: 0 }} dragElastic={{ top: 0.04, bottom: 1 }} onDragEnd={onDragEnd}>
        <header onPointerDown={(e) => { if (!(e.target as Element).closest('button')) drag.start(e); }}>
          <i className="df-grab" aria-hidden="true" />
          <h2 id={id}>{title}</h2>
          <IconButton label="Close" icon="close" tone="soft" size={44} onClick={onClose} />
        </header>
        <div className="df-sheet-body">{children}</div>
      </motion.div>
    </div>
  );
}
