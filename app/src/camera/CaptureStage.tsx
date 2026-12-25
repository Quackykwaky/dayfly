import { useEffect, useRef, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import type { HourTint } from '../contracts';
import { copy } from '../core/copy';
import { Button, Countdown, IconButton, Shutter, Spinner, springs } from '../design';
import { feel } from '../state/feedback';
import { isSim, switchSim } from '../state/env';
import { useBackHandler } from '../state/router';
import { useApp } from '../state/store';
import type { PendingTake } from '../state/store';
import { Tid, nearly } from '../screens/ui';
import { useCamera } from './useCamera';
import { useCapture } from './useCapture';

interface Props {
  ticks: (HourTint | null)[]; remainingSec: number; maxMs: number; tint: HourTint;
  /** replaces the live picture and turns the camera off: day full, closed, and so on */
  closed?: ReactNode;
  full?: boolean; fullLabel?: string; onFull?: () => void;
  /** shown over the live picture while nothing is being recorded */
  overlay?: ReactNode; top?: ReactNode; left: ReactNode;
  paintFrom?: number; now?: () => number; onTake: (t: PendingTake) => void;
}

/** Viewfinder, shutter and countdown. The day and a swarm both record through this. */
export function CaptureStage(props: Props) {
  const countdownSec = useApp((s) => s.settings.countdownSec);
  const pending = useApp((s) => !!s.pending);
  const capturing = useApp((s) => s.capturing);
  // If the day or swarm closes in the middle of a recording, the curtain waits, so the clip can still be saved.
  const p = capturing ? { ...props, closed: undefined, full: false } : props;
  const cam = useCamera(!p.closed, capturing);
  const cap = useCapture({ stream: cam.stream, facing: cam.facing, maxMs: p.maxMs, countdownSec, onTake: p.onTake, now: p.now });
  const busy = cap.phase !== 'idle';
  useBackHandler(busy, () => { if (cap.phase === 'countdown' || cap.phase === 'warming') cap.cancel(); else cap.stop(); });

  const mirror = !isSim && cam.facing === 'user';
  const err = isSim ? { title: 'The sample clips did not load', body: 'They need a connection. Your own camera does not.', action: copy.common.tryAgain } : copy.errors.camera[cam.error];
  const shutterState = p.full ? 'full' : cap.phase === 'countdown' || cap.phase === 'warming' ? 'countdown' : busy ? 'recording' : 'idle';
  const hint = cap.phase === 'warming' ? copy.common.loading : cap.phase === 'countdown' ? copy.camera.cancelCountdown
    : cap.phase === 'recording' && cap.ms >= 1000 ? copy.camera.tapToStop : null;
  const label = p.full ? p.fullLabel ?? 'all kept' : p.remainingSec === 1 ? 'second left' : 'seconds left';

  return (
    <div className="cam" data-busy={busy || undefined}>
      <section className="finder" data-tone="film" aria-label="Viewfinder" onClick={() => { if (cap.phase === 'countdown') cap.press(); }}>
        {!p.closed && <LivePicture stream={cam.stream} mirror={mirror} dim={pending} />}
        {!p.closed && cam.status === 'starting' && !cam.stream && <div className="finder-mid"><Spinner size={28} /></div>}
        {!p.closed && cam.status === 'ask' && (
          <div className="finder-mid finder-text">
            <h2>{copy.permission.title}</h2>
            <p>{copy.permission.body}</p>
            <Tid id="camera-allow"><Button tone="film" size="lg" onClick={cam.retry}>{copy.permission.allow}</Button></Tid>
            <Tid id="camera-simulate"><Button tone="film" variant="ghost" onClick={() => switchSim(true)}>{copy.permission.simulate}</Button></Tid>
          </div>
        )}
        {!p.closed && cam.status === 'error' && (
          <div className="finder-mid finder-text" role="alert">
            <h2>{err.title}</h2>
            <p>{err.body}</p>
            <Tid id="camera-retry"><Button tone="film" size="lg" onClick={cam.retry}>{err.action}</Button></Tid>
            {!isSim && <Tid id="camera-simulate"><Button tone="film" variant="ghost" onClick={() => switchSim(true)}>{copy.permission.simulate}</Button></Tid>}
          </div>
        )}
        {p.closed}
        <AnimatePresence>
          {!busy && <motion.div key="top" className="finder-top" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>{p.top}</motion.div>}
        </AnimatePresence>
        {!busy && !p.closed && cam.status === 'live' && p.overlay}
        <AnimatePresence>
          {cap.phase === 'countdown' && <motion.div key="shade" className="finder-shade" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} />}
        </AnimatePresence>
        <Countdown value={cap.phase === 'countdown' ? cap.count : null} />
        <AnimatePresence>
          {hint && (
            <motion.p key={hint} className="chip-film finder-hint" initial={{ opacity: 0, y: 8, x: '-50%' }} animate={{ opacity: 1, y: 0, x: '-50%' }} exit={{ opacity: 0, x: '-50%' }} transition={springs.snappy}>{hint}</motion.p>
          )}
        </AnimatePresence>
        <span className="df-sr" aria-live="polite">{cap.phase === 'recording' ? 'Recording' : ''}</span>
      </section>
      <div className="cam-bar">
        <div className="cam-side" data-hidden={busy || undefined}>{p.left}</div>
        <div className="cam-shutter">
          <Tid id="shutter">
            <Shutter ticks={p.ticks} remainingSec={p.remainingSec} recordingMs={cap.ms} maxMs={p.maxMs} state={shutterState} finishing={cap.phase === 'finishing' || cap.phase === 'saving'} tint={p.tint} size={84}
              paintFrom={p.paintFrom} disabled={!p.full && !busy && (cam.status !== 'live' || !!p.closed)}
              onPress={() => { if (p.full) { feel('tap'); p.onFull?.(); } else cap.press(); }} />
          </Tid>
          <span className="cam-caption" aria-hidden="true">{label}</span>
        </div>
        <div className="cam-side" data-hidden={busy || undefined}>
          {!p.closed && <Tid id="flip"><IconButton label={copy.camera.flip} icon="flip" tone="soft" size={56} disabled={cam.status !== 'live' || busy} onClick={() => { feel('tap'); cam.flip(); }} /></Tid>}
        </div>
      </div>
    </div>
  );
}

/** The picture as it will be in the film: filling the frame when shapes match, whole over a blurred copy when they do not. */
function LivePicture({ stream, mirror, dim }: { stream: MediaStream | null; mirror: boolean; dim: boolean }) {
  const main = useRef<HTMLVideoElement>(null);
  const blur = useRef<HTMLVideoElement>(null);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    for (const v of [main.current, blur.current]) if (v) { v.srcObject = stream; if (stream) v.play().catch(() => {}); }
    return () => { for (const v of [main.current, blur.current]) if (v) v.srcObject = null; };
  }, [stream]);
  useEffect(() => {
    const v = main.current, b = box.current;
    if (!v || !b) return;
    const fit = () => {
      if (!v.videoWidth) return;
      b.toggleAttribute('data-whole', !nearly(v.videoWidth, v.videoHeight, b));
    };
    const ro = new ResizeObserver(fit);
    ro.observe(b);
    v.addEventListener('resize', fit);
    v.addEventListener('loadedmetadata', fit);
    return () => { ro.disconnect(); v.removeEventListener('resize', fit); v.removeEventListener('loadedmetadata', fit); };
  }, []);
  const flip = mirror ? { transform: 'scaleX(-1)' } : undefined;
  return (
    <div ref={box} className="live" data-on={stream && !dim ? true : undefined}>
      <video ref={blur} className="live-blur" muted playsInline aria-hidden="true" />
      <video ref={main} className="live-main" data-testid="viewfinder" muted playsInline aria-hidden="true" style={flip} />
    </div>
  );
}
