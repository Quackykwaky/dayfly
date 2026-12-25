/** The only place that knows about the native apps (android/ and ios/). All bridge methods are synchronous and exist only inside the shell. */
import { isSim } from './env';

export interface DayflyNativeBridge {
  platform?: 'ios';
  beginFile(name: string, mime: string): string;
  appendChunk(id: string, base64: string): boolean;
  finishSave(id: string): boolean;
  finishShare(id: string): boolean;
  haptic(kind: string): void;
  scheduleSealReminder(hour: number): void;
  hasCamera?(): boolean;
  keepAwake(on: boolean): void;
}
declare global { interface Window { DayflyNative?: DayflyNativeBridge; __dayflyBack?: () => boolean } }

export const isNative = () => typeof window.DayflyNative !== 'undefined';
export type SaveOutcome = 'saved' | 'shared' | 'cancelled';
const CHUNK = 510 * 1024; // under the 512 KB limit

const base64 = (b: Blob) => new Promise<string>((ok, no) => {
  const r = new FileReader();
  r.onload = () => ok(String(r.result).split(',', 2)[1] ?? '');
  r.onerror = () => no(r.error);
  r.readAsDataURL(b);
});

async function toNative(n: DayflyNativeBridge, blob: Blob, name: string): Promise<string> {
  const id = n.beginFile(name, blob.type.split(';')[0] || 'video/mp4');
  if (!id) throw new Error('The phone could not start the file');
  for (let at = 0; at < blob.size; at += CHUNK) {
    if (!n.appendChunk(id, await base64(blob.slice(at, at + CHUNK)))) throw new Error('The phone could not write the file');
    await new Promise((r) => setTimeout(r)); // let the UI breathe between chunks
  }
  return id;
}

export async function saveFile(blob: Blob, name: string): Promise<SaveOutcome> {
  const n = window.DayflyNative;
  if (n) {
    if (!n.finishSave(await toNative(n, blob, name))) throw new Error('The phone could not save the file');
    return 'saved';
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name; a.rel = 'noopener';
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000); // the browser reads it after the click
  return 'saved';
}

export async function shareFile(blob: Blob, name: string): Promise<SaveOutcome> {
  const n = window.DayflyNative;
  if (n) {
    if (!n.finishShare(await toNative(n, blob, name))) throw new Error('The phone could not share the file');
    return 'shared';
  }
  const file = new File([blob], name, { type: blob.type.split(';')[0] });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return 'shared'; }
    catch (e) { if ((e as DOMException).name === 'AbortError') return 'cancelled'; }
  }
  return saveFile(blob, name);
}

/** hour < 0 cancels. The shell asks for the notification permission itself. */
export function scheduleSealReminder(hour: number) {
  if (isSim) return;
  try { window.DayflyNative?.scheduleSealReminder(hour); } catch { /* a missing reminder must not break the app */ }
}

let awake = 0;
/** Nested callers are counted; the screen may sleep again when the last one lets go. Returns the release function. */
export function keepAwake(): () => void {
  let lock: WakeLockSentinel | undefined;
  let released = false;
  if (awake++ === 0) { try { window.DayflyNative?.keepAwake(true); } catch { /* optional */ } }
  if (!isNative()) navigator.wakeLock?.request('screen').then((l) => { if (released) void l.release(); else lock = l; }, () => {});
  return () => {
    if (released) return;
    released = true;
    void lock?.release();
    if (--awake === 0) { try { window.DayflyNative?.keepAwake(false); } catch { /* optional */ } }
  };
}
export const fileExt = (mime: string) => (mime.includes('webm') ? 'webm' : 'mp4');

/** Whether the phone has already granted the camera. null outside the native apps. */
export function nativeHasCamera(): boolean | null {
  try { return window.DayflyNative?.hasCamera?.() ?? null; } catch { return null; }
}
