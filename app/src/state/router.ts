import { useEffect, useRef, useSyncExternalStore } from 'react';
/** Tiny hash router, so the browser and Android back buttons do what people expect. */
export type Route =
  | { name: 'camera' } | { name: 'today' } | { name: 'days' } | { name: 'settings' } | { name: 'swarm' }
  | { name: 'review' | 'film'; key: string } | { name: 'hangout' | 'join' | 'swarmcam' | 'swarmfilm'; code: string };

export function parse(hash: string): Route {
  const [a, b] = hash.replace(/^#\/?/, '').split('/');
  let arg = b ?? '';
  try { arg = decodeURIComponent(arg); } catch { /* keep as typed */ }
  switch (a) {
    case 'today': case 'days': case 'settings': case 'swarm': return { name: a };
    case 'review': case 'film': return /^\d{4}-\d\d-\d\d$/.test(arg) ? { name: a, key: arg } : { name: 'camera' };
    case 's': return arg ? { name: 'join', code: arg.toUpperCase() } : { name: 'swarm' };
    case 'hangout': case 'swarmcam': case 'swarmfilm': return arg ? { name: a, code: arg.toUpperCase() } : { name: 'swarm' };
    default: return { name: 'camera' };
  }
}
/** Where "back" leads when there is no in-app history, for example after opening a link. */
function parentOf(r: Route): string {
  switch (r.name) {
    case 'review': return 'today';
    case 'film': return 'days';
    case 'hangout': case 'join': return 'swarm';
    case 'swarmcam': case 'swarmfilm': return `hangout/${r.code}`;
    default: return '';
  }
}
let current = parse(location.hash);
const subs = new Set<() => void>();
window.addEventListener('hashchange', () => { current = parse(location.hash); subs.forEach((s) => s()); });
/** Depth lives in history.state so it stays right after the browser's own back, forward and reload. */
const depth = () => (history.state as { d?: number } | null)?.d ?? 0;
export function go(path: string, opts: { replace?: boolean } = {}) {
  const h = `#/${path}`;
  if (location.hash === h || (!path && !location.hash)) return;
  const d = depth();
  if (opts.replace) history.replaceState({ d }, '', h); else history.pushState({ d: d + 1 }, '', h);
  current = parse(h);
  subs.forEach((s) => s());
}
export function back() {
  if (depth() > 0) history.back(); else go(parentOf(current), { replace: true });
}
export const getRoute = () => current;
export const useRoute = () => useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => current);

/** Overlays (sheets, preview, countdown) get the Android back button and Escape first. */
const stack: { current: () => void }[] = [];
export function useBackHandler(active: boolean, fn: () => void) {
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => {
    if (!active) return;
    stack.push(ref);
    return () => { stack.splice(stack.indexOf(ref), 1); };
  }, [active]);
}
const closeTop = () => { const top = stack.at(-1); top?.current(); return !!top; };
window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !e.defaultPrevented) closeTop(); });
window.__dayflyBack = () => {
  if (closeTop()) return true;
  if (current.name === 'camera') return false;
  back();
  return true;
};
