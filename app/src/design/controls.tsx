import { useId, useRef, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import type { HourTint } from '../contracts';
import { Icon, type IconName } from './Icon';
import { springs } from './motion';

const cx = (...c: (string | false | undefined)[]) => c.filter(Boolean).join(' ');

/** Eight ticks chasing each other: the ring, waiting. */
export function Spinner({ size = 20 }: { size?: number }) {
  return (
    <svg className="df-spinner" width={size} height={size} viewBox="0 0 20 20" aria-hidden="true">
      {Array.from({ length: 8 }, (_, i) => (
        <line key={i} x1="10" y1="2.4" x2="10" y2="5.8" stroke="currentColor" strokeWidth="2" strokeLinecap="round"
          transform={`rotate(${i * 45} 10 10)`} opacity={0.2 + (i / 7) * 0.8} />
      ))}
    </svg>
  );
}

export interface ButtonProps {
  variant?: 'primary' | 'soft' | 'ghost';
  /** heights: sm 44, md 50, lg 58 */
  size?: 'sm' | 'md' | 'lg';
  onClick?: () => void;
  children: ReactNode;
  disabled?: boolean;
  busy?: boolean;
  icon?: IconName;
  /** fill the container width */
  block?: boolean;
  /** 'film' inverts for use over video */
  tone?: 'paper' | 'film';
  type?: 'button' | 'submit';
  className?: string;
}
export function Button({
  variant = 'primary', size = 'md', onClick, children, disabled, busy, icon, block, tone = 'paper', type = 'button', className,
}: ButtonProps) {
  return (
    <button type={type} className={cx('df-btn', className)} data-variant={variant} data-size={size} data-tone={tone}
      data-block={block || undefined} disabled={disabled} aria-disabled={busy || undefined} aria-busy={busy || undefined}
      onClick={(e) => { if (busy) { e.preventDefault(); return; } onClick?.(); }}>
      {busy ? <Spinner /> : icon ? <Icon name={icon} size={20} /> : null}
      <span>{children}</span>
    </button>
  );
}

export interface IconButtonProps {
  /** required: read by screen readers */
  label: string;
  icon: IconName;
  onClick?: () => void;
  /** plain: no background. soft: mist disc. film: dark disc for use over video. */
  tone?: 'plain' | 'soft' | 'film';
  /** diameter in px, never below 44 */
  size?: number;
  disabled?: boolean;
  /** for toggling buttons */
  pressed?: boolean;
  className?: string;
}
export function IconButton({ label, icon, onClick, tone = 'plain', size = 48, disabled, pressed, className }: IconButtonProps) {
  const d = Math.max(44, size);
  return (
    <button type="button" className={cx('df-iconbtn', className)} data-tone={tone} aria-label={label} title={label}
      aria-pressed={pressed} disabled={disabled} onClick={() => onClick?.()} style={{ width: d, height: d }}>
      <Icon name={icon} size={Math.round(d * 0.5)} />
    </button>
  );
}

export interface SegmentedOption<T extends string | number = string> { value: T; label: string }
export interface SegmentedProps<T extends string | number = string> {
  value: T;
  options: readonly SegmentedOption<T>[];
  onChange: (value: T) => void;
  /** accessible name of the group */
  label?: string;
  disabled?: boolean;
}
export function Segmented<T extends string | number>({ value, options, onChange, label, disabled }: SegmentedProps<T>) {
  const id = useId();
  const reduce = useReducedMotion();
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const at = options.findIndex((o) => o.value === value);
  const onKey = (e: KeyboardEvent) => {
    const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
    if (!step || !options.length) return;
    e.preventDefault();
    const n = (Math.max(at, 0) + step + options.length) % options.length;
    onChange(options[n].value);
    refs.current[n]?.focus();
  };
  return (
    <div className="df-seg" role="radiogroup" aria-label={label} onKeyDown={onKey}>
      {options.map((o, i) => (
        <button key={String(o.value)} ref={(el) => { refs.current[i] = el; }} type="button" role="radio" aria-checked={i === at}
          tabIndex={i === at || (at < 0 && i === 0) ? 0 : -1} disabled={disabled} onClick={() => i !== at && onChange(o.value)}>
          {i === at && <motion.i layoutId={id} className="df-seg-thumb" transition={reduce ? { duration: 0 } : springs.snappy} />}
          <span>{o.label}</span>
        </button>
      ))}
    </div>
  );
}

export interface ToggleProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  /** one quiet line under the label */
  hint?: string;
  disabled?: boolean;
}
export function Toggle({ checked, onChange, label, hint, disabled }: ToggleProps) {
  const id = useId();
  return (
    <button type="button" role="switch" aria-checked={checked} aria-labelledby={`${id}l`} aria-describedby={hint ? `${id}h` : undefined}
      className="df-toggle" disabled={disabled} onClick={() => onChange(!checked)}>
      <span className="df-toggle-text">
        <span id={`${id}l`}>{label}</span>
        {hint && <small id={`${id}h`}>{hint}</small>}
      </span>
      <i className="df-switch" aria-hidden="true"><i /></i>
    </button>
  );
}

/** Indexed by SwarmMember.color (0..7) */
export const AVATAR_COLORS = ['#2FBFEF', '#FFC531', '#FF7A45', '#8BD450', '#FF9DB0', '#6B6BF2', '#25C2A0', '#C9B28F'] as const;
export interface AvatarProps {
  name: string;
  /** 0..7, wraps */
  color?: number;
  size?: number;
  /** false dims the avatar; the name then reads "Mia, away" */
  online?: boolean;
}
export function Avatar({ name, color = 0, size = 40, online = true }: AvatarProps) {
  const i = ((Math.trunc(color) % 8) + 8) % 8;
  const initial = [...name.trim()][0]?.toLocaleUpperCase() ?? '?';
  const style: CSSProperties = {
    width: size, height: size, fontSize: size * 0.44, background: AVATAR_COLORS[i], color: i === 5 ? '#fff' : 'var(--ink)',
  };
  return <span className="df-avatar" role="img" aria-label={online ? name : `${name}, away`} data-away={!online || undefined} style={style}>{initial}</span>;
}

export interface ScreenProps {
  children: ReactNode;
  /** sets --tint, --tint-ink and --tint-soft for everything inside. Does not colour the page. */
  tint?: HourTint;
  className?: string;
  /** 'film' is the dark ground for viewfinder and playback */
  tone?: 'paper' | 'film';
  /** drop gutters and safe-area padding for edge-to-edge video */
  bleed?: boolean;
}
export function Screen({ children, tint, className, tone = 'paper', bleed }: ScreenProps) {
  return <main className={cx('df-screen', className)} data-tint={tint} data-tone={tone} data-bleed={bleed || undefined}>{children}</main>;
}

export interface TextFieldProps {
  value: string;
  onChange: (value: string) => void;
  label: string;
  placeholder?: string;
  maxLength?: number;
  autoCapitalize?: 'off' | 'none' | 'sentences' | 'words' | 'characters';
  hint?: string;
  error?: string;
  /** large, spaced and centred, for the 5-letter Swarm code */
  code?: boolean;
  autoFocus?: boolean;
  autoComplete?: string;
  onEnter?: () => void;
}
export function TextField({
  value, onChange, label, placeholder, maxLength, autoCapitalize, hint, error, code, autoFocus, autoComplete = 'off', onEnter,
}: TextFieldProps) {
  const id = useId();
  const note = error ?? hint;
  return (
    <div className="df-field" data-code={code || undefined}>
      <label htmlFor={id}>{label}</label>
      <input id={id} type="text" value={value} placeholder={placeholder} maxLength={maxLength} autoCapitalize={autoCapitalize}
        autoComplete={autoComplete} autoCorrect={code ? 'off' : undefined} spellCheck={code ? false : undefined} autoFocus={autoFocus}
        aria-invalid={error ? true : undefined} aria-describedby={note ? `${id}n` : undefined} enterKeyHint={onEnter ? 'go' : undefined}
        onChange={(e) => onChange(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) onEnter?.(); }} />
      {note && <small id={`${id}n`} role={error ? 'alert' : undefined} data-error={error ? true : undefined}>{note}</small>}
    </div>
  );
}
