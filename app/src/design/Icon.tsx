import type { ReactNode } from 'react';

export type IconName =
  | 'flip' | 'close' | 'check' | 'retake' | 'timeline' | 'play' | 'pause' | 'share' | 'download' | 'settings'
  | 'swarm' | 'plus' | 'back' | 'trash' | 'undo' | 'camera' | 'clock' | 'link' | 'more';

export interface IconProps { name: IconName; size?: number;
  /** stroke width on the 24 grid, default 1.75 */
  weight?: number;
  className?: string }

const dot = (cx: number, cy: number, r = 1.4) => <circle cx={cx} cy={cy} r={r} fill="currentColor" stroke="none" />;

// 24 px grid, 20 px live area, 1.75 stroke, round ends.
const P: Record<IconName, ReactNode> = {
  flip: <><path d="M4 11.2a8 8 0 0 1 13.9-4.6L20 8.8" /><path d="M20 4.2v4.6h-4.6" /><path d="M20 12.8a8 8 0 0 1-13.9 4.6L4 15.2" /><path d="M4 19.8v-4.6h4.6" /></>,
  close: <path d="M6 6l12 12M18 6L6 18" />,
  check: <path d="M4.8 12.8l4.7 4.7L19.4 7" />,
  retake: <><path d="M4.2 9.2A8.3 8.3 0 1 1 3.7 13" /><path d="M4 4.2v5h5" /></>,
  timeline: <><path d="M5.5 4v3M5.5 10.5v3M5.5 17v3" /><path d="M10.5 5.5H20M10.5 12h6.5M10.5 18.5H20" /></>,
  play: <path d="M7.5 5.6v12.8a1 1 0 0 0 1.53.85l10.2-6.4a1 1 0 0 0 0-1.7L9.03 4.75a1 1 0 0 0-1.53.85z" fill="currentColor" />,
  pause: <path d="M8.5 5.5v13M15.5 5.5v13" strokeWidth={3.4} />,
  share: <><path d="M12 14.5V3.8" /><path d="M8 7.4l4-3.9 4 3.9" /><path d="M7.5 10.8H6.6A1.6 1.6 0 0 0 5 12.4v6.2a1.6 1.6 0 0 0 1.6 1.6h10.8a1.6 1.6 0 0 0 1.6-1.6v-6.2a1.6 1.6 0 0 0-1.6-1.6h-.9" /></>,
  download: <><path d="M12 4v11" /><path d="M7.6 11l4.4 4.3 4.4-4.3" /><path d="M5 19.8h14" /></>,
  settings: <><path d="M4 8h8.2M17.8 8H20M4 16h2.2M11.8 16H20" /><circle cx="15" cy="8" r="2.6" /><circle cx="9" cy="16" r="2.6" /></>,
  swarm: <><circle cx="12" cy="7.4" r="3.4" /><circle cx="6.6" cy="16.6" r="3.4" /><circle cx="17.4" cy="16.6" r="3.4" /></>,
  plus: <path d="M12 5v14M5 12h14" />,
  back: <path d="M14.8 5L8 12l6.8 7" />,
  trash: <><path d="M4.5 6.8h15" /><path d="M9.2 6.6V5.2a1.4 1.4 0 0 1 1.4-1.4h2.8a1.4 1.4 0 0 1 1.4 1.4v1.4" /><path d="M6.4 6.8l.8 11.6a1.8 1.8 0 0 0 1.8 1.7h6a1.8 1.8 0 0 0 1.8-1.7l.8-11.6" /><path d="M10.2 11v5M13.8 11v5" /></>,
  undo: <><path d="M4.5 9h9.8a5.2 5.2 0 0 1 0 10.4H9" /><path d="M8.4 4.9L4.3 9l4.1 4.1" /></>,
  camera: <><rect x="2.8" y="6.4" width="12.4" height="11.2" rx="3" /><path d="M15.4 11.2l4.3-2.7a1 1 0 0 1 1.5.85v5.3a1 1 0 0 1-1.5.85l-4.3-2.7" /></>,
  clock: <><circle cx="12" cy="12" r="8.4" /><path d="M12 7.4V12l3 2.2" /></>,
  link: <><path d="M10.2 13.8a3.9 3.9 0 0 0 5.6 0l3-3a3.95 3.95 0 0 0-5.6-5.6l-1.1 1.1" /><path d="M13.8 10.2a3.9 3.9 0 0 0-5.6 0l-3 3a3.95 3.95 0 0 0 5.6 5.6l1.1-1.1" /></>,
  more: <>{dot(5.5, 12, 1.6)}{dot(12, 12, 1.6)}{dot(18.5, 12, 1.6)}</>,
};
export const ICON_NAMES = Object.keys(P) as IconName[];

export function Icon({ name, size = 24, weight = 1.75, className }: IconProps) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth={weight} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false" style={{ flex: 'none' }}>
      {P[name]}
    </svg>
  );
}
