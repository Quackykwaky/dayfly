import { useId } from 'react';

/** Geometry on a 64 grid. logo.svg holds the same paths for use outside the app. */
export const LOGO_PATHS = {
  left: 'M36.04 26.78A6.2 6.2 0 0 1 33.08 37.1L12.2 42.3A6.2 6.2 0 0 1 4.74 34.58L10.67 13.89A6.2 6.2 0 0 1 21.09 11.29Z',
  right: 'M27.96 26.78A6.2 6.2 0 0 0 30.92 37.1L51.8 42.3A6.2 6.2 0 0 0 59.26 34.58L53.33 13.89A6.2 6.2 0 0 0 42.91 11.29Z',
  body: 'M29.8 24.2a2.2 2.2 0 0 1 4.4 0L33 56a1 1 0 0 1-2 0Z',
} as const;

export interface LogoProps {
  size?: number;
  /** one ink: currentColor */
  mono?: boolean;
  /** 'film' turns the body white for dark grounds */
  tone?: 'paper' | 'film';
  /** accessible name; pass '' when a visible name sits beside it */
  title?: string;
}
export function Logo({ size = 32, mono, tone = 'paper', title = 'Dayfly' }: LogoProps) {
  const id = useId();
  const a11y = title ? { role: 'img', 'aria-label': title } : { 'aria-hidden': true as const };
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" style={{ flex: 'none', display: 'block' }} {...a11y}>
      <clipPath id={id}><path d={LOGO_PATHS.left} /></clipPath>
      <g fill={mono ? 'currentColor' : undefined} fillOpacity={mono ? 0.5 : undefined}>
        <path d={LOGO_PATHS.left} fill={mono ? undefined : '#FFC531'} />
        <path d={LOGO_PATHS.right} fill={mono ? undefined : '#2FBFEF'} />
        {!mono && <path d={LOGO_PATHS.right} fill="#8BD450" clipPath={`url(#${id})`} />}
      </g>
      <path d={LOGO_PATHS.body} fill={mono ? 'currentColor' : tone === 'film' ? '#FFFFFF' : '#101514'} />
    </svg>
  );
}

export interface WordmarkProps {
  /** font size of the name in px */
  size?: number;
  mono?: boolean;
  tone?: 'paper' | 'film';
}
export function Wordmark({ size = 28, mono, tone }: WordmarkProps) {
  return (
    <span className="df-wordmark" role="img" aria-label="Dayfly" style={{ fontSize: size, gap: size * 0.2 }}>
      <Logo size={size * 1.3} mono={mono} tone={tone} title="" />
      <span aria-hidden="true">dayfly</span>
    </span>
  );
}
