import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { IconButton, Sheet, Spinner } from '../design';
import { back, useBackHandler } from '../state/router';
import { useObjectUrl } from '../state/urls';

/** Puts data-testid on the control inside a design component. Segmented options get `${id}-${index}`. */
export function Tid({ id, children }: { id: string; children: ReactNode }) {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const radios = ref.current?.querySelectorAll('[role=radio]');
    if (radios?.length) radios.forEach((r, i) => r.setAttribute('data-testid', `${id}-${i}`));
    else ref.current?.querySelector('button,input')?.setAttribute('data-testid', id);
  });
  return <span ref={ref} style={{ display: 'contents' }}>{children}</span>;
}

export function Header({ title, sub, onBack = back, right }: { title: string; sub?: string; onBack?: () => void; right?: ReactNode }) {
  return (
    <header className="hd">
      <Tid id="back"><IconButton label="Back" icon="back" tone="soft" size={44} onClick={onBack} /></Tid>
      <div className="hd-text"><h1 tabIndex={-1}>{title}</h1>{sub && <p>{sub}</p>}</div>
      <div className="hd-right">{right}</div>
    </header>
  );
}

/** Design's sheet, plus the Android back button. */
export function Dialog(p: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  useBackHandler(p.open, p.onClose);
  return <Sheet {...p} />;
}

export function Loading({ children }: { children?: ReactNode }) {
  return <div className="loading" role="status"><Spinner size={28} />{children && <p>{children}</p>}</div>;
}

export const time = (ms: number) => new Date(ms).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
export const longDate = (ms: number) => new Date(ms).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });

interface MovieProps {
  blob: Blob | null | undefined; poster?: string; loop?: boolean; paused?: boolean; muted?: boolean; mirror?: boolean;
  /** show the whole picture over a blurred copy of itself when it does not match the frame */
  whole?: boolean;
  /** ms. Recordings run a moment longer than the clip; playback ends here. */
  until?: number; onEnded?: () => void; onTime?: (at: number, of: number) => void; testid?: string; label?: string; className?: string; style?: CSSProperties;
}
/** Fill the frame when the shapes are close, as the film does. Otherwise nothing may be cropped away. */
export const nearly = (w: number, h: number, box: Element) => {
  const r = (w / h) / (box.clientWidth / Math.max(1, box.clientHeight));
  return r < 1.35 && r > 1 / 1.35;
};
/** Plays a blob, falling back to silent playback where the browser refuses sound before a tap. */
export function Movie({ blob, poster, loop, paused, muted, mirror, whole, until, onEnded, onTime, testid, label, className, style }: MovieProps) {
  const url = useObjectUrl(blob);
  const ref = useRef<HTMLVideoElement>(null);
  const [hushed, setHushed] = useState(false);
  useEffect(() => {
    const v = ref.current;
    if (!v || !url) return;
    if (paused) { v.pause(); return; }
    let live = true;
    v.play().catch((e: DOMException) => {
      if (!live || e.name !== 'NotAllowedError') return;
      setHushed(true);
      v.muted = true;
      v.play().catch(() => {});
    });
    return () => { live = false; };
  }, [url, paused]);
  useEffect(() => {
    const v = ref.current;
    if (!v || !whole) return;
    const fit = () => { if (v.videoWidth) v.style.objectFit = nearly(v.videoWidth, v.videoHeight, v) ? 'cover' : 'contain'; };
    const ro = new ResizeObserver(fit);
    ro.observe(v);
    v.addEventListener('loadedmetadata', fit);
    return () => { ro.disconnect(); v.removeEventListener('loadedmetadata', fit); };
  }, [whole]);
  const ended = useRef(onEnded);
  ended.current = onEnded;
  useEffect(() => {
    const v = ref.current;
    if (!v || !until || !url || paused) return;
    let raf = requestAnimationFrame(function look() {
      if (v.currentTime * 1000 >= until) {
        if (loop) v.currentTime = 0; else { v.pause(); ended.current?.(); return; }
      }
      raf = requestAnimationFrame(look);
    });
    return () => cancelAnimationFrame(raf);
  }, [until, url, paused, loop]);
  return (
    <div className={`movie ${className ?? ''}`} style={style} data-whole={whole || undefined}>
      {whole && poster && <img className="movie-blur" src={poster} alt="" />}
      <video ref={ref} data-testid={testid} aria-label={label} src={url} poster={poster} loop={loop && !until} muted={muted || hushed} playsInline preload="auto"
        style={mirror ? { transform: 'scaleX(-1)' } : undefined} onEnded={(e) => { if (loop) { e.currentTarget.currentTime = 0; void e.currentTarget.play().catch(() => {}); } else onEnded?.(); }}
        onTimeUpdate={(e) => onTime?.(e.currentTarget.currentTime, e.currentTarget.duration)} />
      {hushed && !muted && (
        <button type="button" className="chip-film movie-sound" onClick={() => { setHushed(false); if (ref.current) ref.current.muted = false; }}>Sound on</button>
      )}
    </div>
  );
}
