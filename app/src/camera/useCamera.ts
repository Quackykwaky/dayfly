import { useCallback, useEffect, useRef, useState } from 'react';
import type { CameraErrorCode, CameraSource, Facing } from '../contracts';
import { createLiveCamera, createSimCamera } from '../video/camera';
import { isSim } from '../state/env';
import { nativeHasCamera } from '../state/native';
import { store, useApp } from '../state/store';

export type CameraStatus = 'off' | 'ask' | 'starting' | 'live' | 'error';
const SLOW_MS = 12_000;
const GRANTED = 'dayfly.camera';
const CODES: CameraErrorCode[] = ['denied', 'missing', 'busy', 'insecure', 'unknown'];

const codeOf = (e: unknown): CameraErrorCode => {
  const c = (e as { code?: CameraErrorCode })?.code;
  return c && CODES.includes(c) ? c : 'unknown';
};
/** Only ask in context: open straight away when permission is already there. */
async function alreadyAllowed() {
  if (isSim) return true;
  const native = nativeHasCamera();
  if (native !== null) return native;
  try { return (await navigator.permissions.query({ name: 'camera' as PermissionName })).state !== 'prompt'; }
  catch { return localStorage.getItem(GRANTED) === '1'; }
}

function useVisible() {
  const [v, set] = useState(!document.hidden);
  useEffect(() => {
    const f = () => set(!document.hidden);
    document.addEventListener('visibilitychange', f);
    return () => document.removeEventListener('visibilitychange', f);
  }, []);
  return v;
}

/** Owns one CameraSource. `wanted` turns it on; `busy` keeps it on while a recording is being finished in the background. */
export function useCamera(wanted: boolean, busy: boolean) {
  const visible = useVisible();
  const on = wanted && (visible || busy);
  const [status, setStatus] = useState<CameraStatus>('off');
  const [error, setError] = useState<CameraErrorCode>('unknown');
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [facing, setFacing] = useState<Facing>('environment');
  const source = useRef<CameraSource | null>(null);
  const want = useRef<Facing>('environment');
  const run = useRef(0);
  const simSample = useApp((s) => s.simSample);

  const start = useCallback(async (how: 'open' | 'flip') => {
    const me = ++run.current;
    setStatus('starting');
    // A camera that never answers must not leave an endless spinner. If it does answer later, the picture simply appears.
    const slow = setTimeout(() => { if (me === run.current) { setError('busy'); setStatus('error'); } }, SLOW_MS);
    try {
      if (isSim) await store.loadSamples();
      source.current ??= isSim ? createSimCamera(() => store.pickSample(want.current)) : createLiveCamera();
      const s = how === 'flip' ? await source.current.flip() : await source.current.open(want.current);
      if (me !== run.current) return;
      if (!isSim) try { localStorage.setItem(GRANTED, '1'); } catch { /* only a hint */ }
      want.current = source.current.facing;
      setFacing(source.current.facing);
      setStream(s);
      setStatus('live');
      s.getVideoTracks()[0]?.addEventListener('ended', () => {
        if (me !== run.current) return;
        setError('busy'); setStatus('error'); setStream(null);
      });
    } catch (e) {
      if (me !== run.current) return;
      console.warn('Camera', e);
      setStream(null); setError(codeOf(e)); setStatus('error');
    } finally { clearTimeout(slow); }
  }, []);
  const stop = useCallback(() => {
    run.current++;
    source.current?.close();
    source.current = null;
    setStream(null);
    setStatus('off');
  }, []);

  useEffect(() => {
    if (!on) return;
    let live = true;
    if (isSim && simSample) want.current = store.pickSample().facing;
    void alreadyAllowed().then((ok) => { if (live) { if (ok) void start('open'); else setStatus('ask'); } });
    return () => { live = false; stop(); };
  }, [on, start, stop, simSample]);

  const flip = useCallback(() => {
    want.current = want.current === 'user' ? 'environment' : 'user';
    void start('flip');
  }, [start]);
  const retry = useCallback(() => { source.current?.close(); source.current = null; void start('open'); }, [start]);
  return { status, error, stream, facing, flip, retry };
}
