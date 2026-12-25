import type { CameraErrorCode } from '../contracts';

export class CameraError extends Error {
  readonly code: CameraErrorCode;
  constructor(code: CameraErrorCode, message?: string, options?: ErrorOptions) {
    super(message ?? code, options);
    this.name = 'CameraError';
    this.code = code;
  }
}

export function toCameraError(e: unknown): CameraError {
  if (e instanceof CameraError) return e;
  const name = (e as { name?: string } | null)?.name ?? '';
  const code: CameraErrorCode =
    /^(NotAllowed|PermissionDenied|PermissionDismissed|Security)Error$/.test(name) ? 'denied'
    : /^(NotFound|DevicesNotFound|Overconstrained)Error$/.test(name) ? 'missing'
    : /^(NotReadable|TrackStart|Abort)Error$/.test(name) ? 'busy'
    : 'unknown';
  return new CameraError(code, (e as Error | null)?.message || name || code, { cause: e });
}

export const abortError = () => new DOMException('Cancelled', 'AbortError');
