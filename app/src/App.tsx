import { useEffect, useRef } from 'react';
import { AnimatePresence, motion, MotionConfig } from 'motion/react';
import { copy } from './core/copy';
import { Button, Logo, NudgePill } from './design';
import './screens/app.css';
import { Camera } from './screens/Camera';
import { Days } from './screens/Days';
import { DayFilm, SwarmFilm } from './screens/Film';
import { Onboarding } from './screens/Onboarding';
import { Review } from './screens/Review';
import { Settings } from './screens/Settings';
import { SimBar } from './screens/SimBar';
import { Hangout, SwarmCamera, SwarmHome } from './screens/Swarm';
import { Today } from './screens/Today';
import { Tid } from './screens/ui';
import { isSim } from './state/env';
import { go, useRoute, type Route } from './state/router';
import { store, useApp } from './state/store';

function page(r: Route) {
  switch (r.name) {
    case 'camera': return <Camera />;
    case 'today': return <Today />;
    case 'days': return <Days />;
    case 'settings': return <Settings />;
    case 'review': return <Review dayKey={r.key} />;
    case 'film': return <DayFilm dayKey={r.key} />;
    case 'swarm': return <SwarmHome />;
    case 'join': return <SwarmHome joinCode={r.code} />;
    case 'hangout': return <Hangout code={r.code} />;
    case 'swarmcam': return <SwarmCamera code={r.code} />;
    case 'swarmfilm': return <SwarmFilm code={r.code} />;
  }
}

export function App() {
  const route = useRoute();
  const phase = useApp((s) => s.phase);
  const onboarded = useApp((s) => s.settings.onboarded);
  const pending = useApp((s) => s.pending);
  const nudge = useApp((s) => s.nudge);
  const view = useRef<HTMLDivElement>(null);
  const first = useRef(true);
  const id = `${route.name}/${'key' in route ? route.key : 'code' in route ? route.code : ''}`;

  // A take waiting for an answer always comes back to its own camera.
  useEffect(() => {
    if (phase !== 'ready' || !pending || !onboarded) return;
    go(pending.swarmCode ? `swarmcam/${pending.swarmCode}` : '');
  }, [phase, pending, onboarded, id]);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    const t = setTimeout(() => {
      const pages = view.current?.querySelectorAll<HTMLElement>('.page');
      const now = pages?.[pages.length - 1];
      if (now && !now.contains(document.activeElement) && !document.querySelector('[role=dialog]')) now.querySelector<HTMLElement>('h1')?.focus({ preventScroll: true });
    }, 60);
    return () => clearTimeout(t);
  }, [id]);

  const camera = route.name === 'camera' || route.name === 'swarmcam';
  return (
    <MotionConfig reducedMotion="user">
      <div className="app">
        {isSim && phase === 'ready' && <SimBar />}
        <div className="view" ref={view} data-sim={isSim || undefined}>
          {phase === 'loading' ? <div className="splash"><Logo size={72} /></div>
            : phase === 'blocked' ? <Blocked />
              : !onboarded ? <Onboarding />
                : (
                  <AnimatePresence initial={false}>
                    <motion.main key={id} className="page" initial={{ opacity: 0, y: camera ? 0 : 18 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, pointerEvents: 'none', transition: { duration: 0.14 } }}
                      transition={{ type: 'spring', stiffness: 420, damping: 38, opacity: { duration: 0.18 } }}>{page(route)}</motion.main>
                  </AnimatePresence>
                )}
          {phase === 'ready' && onboarded && <Tid id="nudge"><NudgePill nudge={(camera || route.name === 'today') && !pending && nudge?.id !== 'ready' ? nudge : null} onDone={() => store.set({ nudge: null })} /></Tid>}
          <Toast />
        </div>
      </div>
    </MotionConfig>
  );
}

function Blocked() {
  const m = copy.errors.storage;
  return <div className="screen"><div className="empty" role="alert"><h1>{m.title}</h1><p>{m.body}</p><Tid id="storage-retry"><Button onClick={() => void store.init()}>{m.action}</Button></Tid></div></div>;
}

function Toast() {
  const toast = useApp((s) => s.toast);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => store.set({ toast: null }), 2600 + toast.text.length * 35);
    return () => clearTimeout(t);
  }, [toast]);
  return (
    <div className="toasts" role="status">
      <AnimatePresence>
        {toast && <motion.p key={toast.id} data-testid="toast" initial={{ opacity: 0, y: -16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }}>{toast.text}</motion.p>}
      </AnimatePresence>
    </div>
  );
}
