const q = new URLSearchParams(location.search);
export const isSim = q.get('sim') === '1';
export const isTest = q.get('test') === '1';
/** Entering or leaving a simulated day reloads the page, so nothing can leak between the sandbox and real days. */
export function switchSim(on: boolean) {
  const p = new URLSearchParams(location.search);
  if (on) p.set('sim', '1'); else p.delete('sim');
  const s = p.toString();
  location.href = location.pathname + (s ? `?${s}` : '');
}
