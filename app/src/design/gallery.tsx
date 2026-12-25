/** Development only: every component and state. Serve with `npx vite app --port 5181 --strictPort`, open /src/design/gallery.html
 *  ?view=camera shows the shutter in place; add &tone=paper, &run=1 to play a clip. */
import { StrictMode, useEffect, useRef, useState, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import type { HourTint, Nudge } from '../contracts';
import {
  Avatar, AVATAR_COLORS, BudgetRing, Button, Countdown, haptic, Icon, IconButton, ICON_NAMES, Logo, NudgePill, playSound, Screen,
  Segmented, Sheet, Shutter, TextField, TINTS, Toggle, Wordmark, type ShutterState, type SoundKind,
} from './index';

const day = (n: number, parts: [HourTint, number][]) => {
  const t: (HourTint | null)[] = parts.flatMap(([h, c]) => Array<HourTint>(c).fill(h));
  return Array.from({ length: n }, (_, i) => t[i] ?? null);
};
const HALF = day(30, [['dawn', 3], ['morning', 4], ['noon', 5]]);
const FULL = day(30, [['dawn', 3], ['morning', 5], ['noon', 6], ['afternoon', 5], ['evening', 7], ['night', 4]]);
const left = (t: (HourTint | null)[]) => t.filter((x) => !x).length;

function Block({ title, children, col }: { title: string; children: ReactNode; col?: boolean }) {
  return (
    <section style={{ padding: '28px 0', borderTop: '1px solid var(--line)' }}>
      <h2 style={{ font: 'var(--text-small)', color: 'var(--ink-2)', marginBottom: 16 }}>{title}</h2>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, alignItems: 'center', ...(col ? { flexDirection: 'column', alignItems: 'stretch' } : {}) }}>{children}</div>
    </section>
  );
}

const NUDGES: Nudge[] = [
  { id: 'a', title: '12 of 30 seconds used', body: 'Save some for the unexpected.', tone: 'calm' },
  { id: 'b', title: 'Good one', tone: 'play' },
  { id: 'c', title: 'Your day is ready', body: 'Nine moments, and a whole day around them.', tone: 'done' },
];

function Gallery() {
  const q = new URLSearchParams(location.search);
  const [seg, setSeg] = useState<15 | 30 | 45 | 60>(30);
  const [on, setOn] = useState(true);
  const [name, setName] = useState('');
  const [code, setCode] = useState('KM7QX');
  const [sheet, setSheet] = useState(q.has('sheet'));
  const [nudge, setNudge] = useState<Nudge | null>(q.has('nudge') ? NUDGES[+(q.get('nudge') || 0)] : null);
  const nop = () => {};
  return (
    <Screen>
      <div style={{ width: '100%', maxWidth: 760, margin: '0 auto' }}>
        <header style={{ padding: '12px 0 28px' }}><Wordmark size={34} /></header>
        <Block title="Logo">
          <Logo size={96} /><Logo size={48} /><Logo size={24} /><Logo size={96} mono /><Logo size={24} mono />
          <span style={{ background: 'var(--ink)', color: '#fff', padding: 12, borderRadius: 14 }}><Logo size={48} mono /></span>
          <span style={{ background: 'var(--ink)', color: '#fff', padding: 12, borderRadius: 14 }}><Wordmark size={30} tone="film" /></span>
        </Block>
        <Block title="Shutter: idle, countdown, recording 0.6 s, recording 3.4 s, full">
          <Shutter ticks={HALF} remainingSec={18} state="idle" onPress={nop} tint="afternoon" />
          <Shutter ticks={HALF} remainingSec={18} state="countdown" onPress={nop} tint="afternoon" />
          <Shutter ticks={HALF} remainingSec={18} state="recording" recordingMs={600} onPress={nop} tint="afternoon" />
          <Shutter ticks={HALF} remainingSec={18} state="recording" recordingMs={3400} onPress={nop} tint="night" />
          <Shutter ticks={FULL} remainingSec={0} state="full" onPress={nop} />
        </Block>
        <Block title="Shutter on film">
          <div data-tone="film" style={{ background: '#4b5a55', borderRadius: 20, padding: 12, display: 'flex', flexWrap: 'wrap', gap: 12 }}>
            <Shutter tone="film" ticks={HALF} remainingSec={18} state="idle" onPress={nop} />
            <Shutter tone="film" ticks={HALF} remainingSec={18} state="recording" recordingMs={2400} onPress={nop} tint="evening" />
            <Shutter tone="film" ticks={FULL} remainingSec={0} state="full" onPress={nop} />
          </div>
        </Block>
        <Block title="Budgets of 15, 45, 60 and a 104 px button">
          <Shutter ticks={day(15, [['morning', 4]])} remainingSec={11} state="recording" recordingMs={1500} onPress={nop} tint="noon" />
          <Shutter ticks={day(45, [['morning', 9], ['noon', 8]])} remainingSec={28} state="idle" onPress={nop} />
          <Shutter ticks={day(60, [['dawn', 8], ['morning', 9], ['noon', 8]])} remainingSec={35} state="idle" onPress={nop} size={84} />
          <Shutter ticks={HALF} remainingSec={18} state="idle" onPress={nop} size={104} />
        </Block>
        <Block title="Budget ring">
          <BudgetRing ticks={FULL} size={200} paintFrom={0}><b style={{ font: '600 44px/1 var(--font)', letterSpacing: '-0.04em' }}>30</b><small style={{ font: 'var(--text-small)', color: 'var(--ink-2)' }}>seconds kept</small></BudgetRing>
          <BudgetRing ticks={HALF} size={96}><b style={{ font: '600 24px/1 var(--font)' }}>12</b></BudgetRing>
          <BudgetRing ticks={HALF} size={44} />
        </Block>
        <Block title="Buttons">
          <Button size="lg">Make today's film</Button><Button>Keep</Button><Button size="sm">Join</Button>
          <Button variant="soft" icon="retake">Retake</Button><Button variant="ghost">Not now</Button>
          <Button busy>Making your film</Button><Button disabled>Keep</Button>
        </Block>
        <Block title="Icon buttons">
          <IconButton label="Flip camera" icon="flip" /><IconButton label="Timeline" icon="timeline" tone="soft" />
          <IconButton label="Share" icon="share" tone="soft" size={56} /><IconButton label="More" icon="more" tone="film" /><IconButton label="Undo" icon="undo" tone="soft" disabled />
        </Block>
        <Block title="Icons">
          {ICON_NAMES.map((n) => <span key={n} style={{ width: 64, textAlign: 'center', font: 'var(--text-small)' }}><Icon name={n} size={28} /><br />{n}</span>)}
        </Block>
        <Block title="Controls" col>
          <Segmented label="Budget" value={seg} onChange={setSeg} options={[15, 30, 45, 60].map((v) => ({ value: v as 15, label: `${v} s` }))} />
          <Toggle label="Timestamps" hint="Small times burned into the film" checked={on} onChange={setOn} />
          <Toggle label="Sounds" checked={!on} onChange={(v) => setOn(!v)} />
          <TextField label="Your name" value={name} onChange={setName} placeholder="What friends call you" maxLength={24} autoCapitalize="words" />
          <TextField label="Swarm code" value={code} onChange={(v) => setCode(v.toUpperCase())} code maxLength={5} autoCapitalize="characters" error={code === 'KM7QX' ? undefined : 'No swarm with that code'} />
        </Block>
        <Block title="Avatars">{AVATAR_COLORS.map((_, i) => <Avatar key={i} name={'Mia Tom Ana Jo Lee Kai Zoe Bo'.split(' ')[i]} color={i} online={i !== 7} />)}</Block>
        <Block title="Hours: fill, soft and readable text">
          {TINTS.map((t) => (
            <div key={t} data-tint={t} style={{ width: 104, borderRadius: 14, overflow: 'hidden', background: 'var(--tint-soft)' }}>
              <div style={{ height: 52, background: 'var(--tint)', color: 'var(--on-tint)', padding: 10, font: '600 22px/1 var(--font)' }}>18</div>
              <div style={{ padding: 10, color: 'var(--tint-ink)', font: 'var(--text-label)' }}>{t}</div>
            </div>
          ))}
        </Block>
        <Block title="Type" col>
          <p style={{ font: 'var(--text-display)', letterSpacing: 'var(--track-display)' }}>Days fly. Keep thirty seconds.</p>
          <p style={{ font: 'var(--text-title)', letterSpacing: 'var(--track-title)' }}>3 h 10 min, just lived</p>
          <p style={{ font: 'var(--text-heading)' }}>Your day is ready</p>
          <p>A day has 86,400 seconds. You keep thirty. The other 86,370 are for living.</p>
          <p style={{ font: 'var(--text-small)', color: 'var(--ink-2)' }}>Joined at 19:42</p>
        </Block>
        <Block title="Nudge and sheet">
          {NUDGES.map((n) => <Button key={n.id} size="sm" variant="soft" onClick={() => setNudge(n)}>{n.tone}</Button>)}
          <Button size="sm" onClick={() => setSheet(true)}>Open sheet</Button>
        </Block>
        <Block title="Sounds">
          {(['tap', 'tick', 'start', 'stop', 'accept', 'full', 'film'] as SoundKind[]).map((k) => (
            <Button key={k} size="sm" variant="soft" onClick={() => { playSound(k); if (k !== 'tick') haptic(k); }}>{k}</Button>
          ))}
        </Block>
      </div>
      <NudgePill nudge={nudge} onDone={() => setNudge(null)} />
      <Sheet open={sheet} onClose={() => setSheet(false)} title="Start a swarm">
        <div style={{ display: 'grid', gap: 20 }}>
          <p style={{ color: 'var(--ink-2)' }}>Everyone gets fifteen seconds. One film at the end.</p>
          <TextField label="What is the occasion" value={name} onChange={setName} placeholder="Beach, Sunday" />
          <Button size="lg" block onClick={() => setSheet(false)}>Start</Button>
        </div>
      </Sheet>
    </Screen>
  );
}

/** The recording loop, driven by a fake clock. */
function CameraDemo() {
  const q = new URLSearchParams(location.search);
  const tone = q.get('tone') === 'paper' ? 'paper' : 'film';
  const [ticks, setTicks] = useState(HALF);
  const [state, setState] = useState<ShutterState>('idle');
  const [count, setCount] = useState<number | null>(q.has('count') ? 3 : null);
  const [ms, setMs] = useState(0);
  const t0 = useRef(0);
  const maxMs = Math.min(5000, left(ticks) * 1000);
  useEffect(() => {
    if (state !== 'countdown') return;
    if (count === 0) { t0.current = performance.now(); setCount(null); setMs(0); setState('recording'); return; }
    playSound('tick');
    const t = setTimeout(() => setCount((c) => (c ?? 1) - 1), 800);
    return () => clearTimeout(t);
  }, [state, count]);
  const finish = (n: number) => {
    const s = Math.max(1, Math.round(n / 1000));
    let k = 0;
    const next = ticks.map((t) => (t === null && k < s ? (k++, 'evening' as HourTint) : t));
    playSound('accept'); haptic('accept');
    setTicks(next); setMs(0); setState(left(next) ? 'idle' : 'full');
  };
  useEffect(() => {
    if (state !== 'recording') return;
    const id = setInterval(() => { const n = performance.now() - t0.current; if (n >= maxMs) finish(maxMs); else setMs(n); }, 33);
    return () => clearInterval(id);
  });
  const press = () => {
    if (state === 'idle') { setCount(3); setState('countdown'); }
    else if (state === 'countdown') { setCount(null); setState('idle'); }
    else if (state === 'recording' && ms >= 1000) finish(ms);
    else if (state === 'full') { setTicks(HALF); setState('idle'); }
  };
  const side = tone === 'film' ? 'film' : 'soft';
  return (
    <Screen tone={tone} bleed tint="evening">
      <style>{`.cam{position:relative;height:100dvh;display:flex;flex-direction:column}.cam .vf{position:relative;flex:1;min-height:0;overflow:hidden;background:linear-gradient(170deg,#7f958c,#3d4c49 55%,#2a3331)}
      .cam .bar{display:flex;align-items:center;justify-content:space-evenly;padding:12px 8px 20px}.cam[data-tone=film] .bar{position:absolute;left:0;right:0;bottom:0}
      @media (orientation:landscape) and (max-height:500px){.cam{flex-direction:row}.cam .bar,.cam[data-tone=film] .bar{flex-direction:column;padding:8px 20px;left:auto;right:0;top:0;bottom:0}}`}</style>
      <div className="cam" data-tone={tone}>
        <div className="vf"><Countdown value={count} /></div>
        <div className="bar">
          <IconButton label="Timeline" icon="timeline" tone={side} />
          <Shutter ticks={ticks} remainingSec={left(ticks)} recordingMs={ms} maxMs={maxMs} state={state} onPress={press} tint="evening" tone={tone} />
          <IconButton label="Flip camera" icon="flip" tone={side} />
        </div>
      </div>
      <NudgePill nudge={q.has('nudge') ? NUDGES[0] : null} onDone={() => {}} duration={1e8} />
    </Screen>
  );
}
const view = new URLSearchParams(location.search).get('view');
createRoot(document.getElementById('root')!).render(<StrictMode>{view === 'camera' ? <CameraDemo /> : <Gallery />}</StrictMode>);
