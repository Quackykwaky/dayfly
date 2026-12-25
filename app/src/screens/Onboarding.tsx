import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import type { HourTint } from '../contracts';
import { copy } from '../core/copy';
import { BudgetRing, Button, Logo, TextField, easings } from '../design';
import { feel } from '../state/feedback';
import { switchSim } from '../state/env';
import { useBackHandler } from '../state/router';
import { store } from '../state/store';
import { Tid } from './ui';

const o = copy.onboarding;
const DAY: HourTint[] = ['dawn', 'dawn', 'dawn', 'morning', 'morning', 'morning', 'morning', 'noon', 'noon', 'noon', 'noon', 'noon', 'afternoon', 'afternoon', 'afternoon', 'afternoon', 'evening', 'evening', 'evening', 'evening', 'evening', 'night', 'night', 'night', 'night'];
const ticks = (n: number) => Array.from({ length: 30 }, (_, i) => (i < n ? DAY[i] ?? null : null));
const POSTERS = ['samples/coffee.jpg', 'samples/dog.jpg', 'samples/cyclist.jpg', 'samples/cafe.jpg', 'samples/hug.jpg'];

export function Onboarding() {
  const [step, setStep] = useState(0);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const head = useRef<HTMLHeadingElement>(null);
  const last = step === o.screens.length;
  useBackHandler(step > 0, () => setStep(step - 1));
  useEffect(() => { if (!last && step) head.current?.focus({ preventScroll: true }); }, [step, last]);
  const finish = async () => {
    if (busy) return;
    setBusy(true);
    await store.updateSettings({ name: name.trim(), onboarded: true }).catch(() => {});
    setBusy(false);
  };
  const next = () => { feel('tap'); if (last) void finish(); else setStep(step + 1); };
  const s = o.screens[step];
  return (
    <div className="onb" data-testid="screen-onboarding">
      <div className="onb-art" data-small={last || undefined}>
        <AnimatePresence mode="wait">
          <motion.div key={step} initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -12 }} transition={{ duration: 0.28, ease: easings.out }}>
            {step === 0 ? <CountDown /> : step === 1 ? <Painting /> : step === 2 ? <Stack /> : <Logo size={88} />}
          </motion.div>
        </AnimatePresence>
      </div>
      <div className="onb-text">
        {last ? (
          <Tid id="onboard-name"><TextField label={o.nameLabel} placeholder={o.namePlaceholder} hint={o.nameHint} value={name} onChange={setName} maxLength={24} autoCapitalize="words" autoComplete="given-name" autoFocus onEnter={() => void finish()} /></Tid>
        ) : (
          <motion.div key={s.id} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.32, ease: easings.out }}>
            <h1 ref={head} tabIndex={-1}>{s.title}</h1><p>{s.body}</p>
          </motion.div>
        )}
      </div>
      <div className="onb-foot">
        <div className="dots" aria-hidden="true">{[0, 1, 2, 3].map((i) => <i key={i} data-on={i === step || undefined} />)}</div>
        <Tid id="onboard-next"><Button size="lg" block busy={busy} onClick={next}>{last ? o.start : copy.common.next}</Button></Tid>
        <Tid id="onboard-simulate"><Button size="sm" variant="ghost" onClick={() => switchSim(true)}>{copy.permission.simulate}</Button></Tid>
      </div>
    </div>
  );
}

/** 86,400 falls away until thirty are left. */
function CountDown() {
  const still = useReducedMotion();
  const [n, setN] = useState(still ? 30 : 86_400);
  useEffect(() => {
    if (still) return;
    let raf = 0;
    const t0 = performance.now() + 900;
    const step = (t: number) => {
      const p = Math.min(1, Math.max(0, (t - t0) / 1900));
      setN(Math.round(30 + 86_370 * (1 - p) ** 4));
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [still]);
  return <BudgetRing ticks={ticks(0)} size={272}><span className="onb-num" aria-hidden="true">{n.toLocaleString('en-US')}</span><span className="today-unit">seconds</span></BudgetRing>;
}
function Painting() {
  const [n, setN] = useState(0);
  useEffect(() => { let i = 0; const t = setInterval(() => { i = i >= 25 ? 0 : i + (i % 3 ? 2 : 3); setN(Math.min(25, i)); }, 520); return () => clearInterval(t); }, []);
  return <BudgetRing ticks={ticks(n)} size={272}><span className="onb-num" aria-hidden="true">{30 - n}</span><span className="today-unit">seconds left</span></BudgetRing>;
}
function Stack() {
  return <div className="fan">{POSTERS.map((p, i) => (
    <motion.img key={p} src={p} alt="" initial={{ x: 0, rotate: 0, opacity: 0 }} animate={{ x: (i - 2) * 40, rotate: (i - 2) * 6, y: Math.abs(i - 2) * 10, opacity: 1 }} transition={{ delay: 0.1 + i * 0.07, type: 'spring', stiffness: 260, damping: 22 }} />
  ))}</div>;
}
