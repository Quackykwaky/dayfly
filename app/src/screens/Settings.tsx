import { useEffect, useState, type ReactNode } from 'react';
import type { Settings as S } from '../contracts';
import { copy } from '../core/copy';
import { Button, Segmented, TextField, Toggle } from '../design';
import { feel } from '../state/feedback';
import { isSim, switchSim } from '../state/env';
import { store, useApp } from '../state/store';
import { Header, Tid } from './ui';

const t = copy.settings;
const HOURS = [18, 19, 20, 21, 22, 23];

export function Settings() {
  const s = useApp((x) => x.settings);
  const set = (p: Partial<S>) => { void store.updateSettings(p).then(() => feel('tap'), () => {}); };
  return (
    <div className="screen" data-testid="screen-settings">
      <Header title={t.title} />
      <div className="set">
        <LazyField id="set-name" label={t.name} value={s.name} maxLength={24} caps="words" save={(name) => set({ name })} />
        <Row label={t.budget} hint={t.budgetHint}>
          <Tid id="set-budget"><Segmented label={t.budget} value={s.budgetSec} options={([15, 30, 45, 60] as const).map((v) => ({ value: v, label: String(v) }))} onChange={(budgetSec) => set({ budgetSec })} /></Tid>
        </Row>
        <Row label={t.countdown}>
          <Tid id="set-countdown"><Segmented label={t.countdown} value={s.countdownSec} options={([0, 3] as const).map((v) => ({ value: v, label: t.countdownOptions[v] }))} onChange={(countdownSec) => set({ countdownSec })} /></Tid>
        </Row>
        <Row label={t.sealHour} hint={t.sealHourHint}>
          <Tid id="set-seal"><Segmented label={t.sealHour} value={s.sealHour} options={HOURS.map((v) => ({ value: v, label: String(v) }))} onChange={(sealHour) => set({ sealHour })} /></Tid>
        </Row>
      </div>
      <div className="set set-lines">
        <Tid id="set-timestamps"><Toggle label={t.timestamps} hint={t.timestampsHint} checked={s.timestamps} onChange={(timestamps) => set({ timestamps })} /></Tid>
        <Tid id="set-nudges"><Toggle label={t.nudges} hint={t.nudgesHint} checked={s.nudges} onChange={(nudges) => set({ nudges })} /></Tid>
        <Tid id="set-haptics"><Toggle label={t.haptics} checked={s.haptics} onChange={(haptics) => set({ haptics })} /></Tid>
        <Tid id="set-sounds"><Toggle label={t.sounds} checked={s.sounds} onChange={(sounds) => set({ sounds })} /></Tid>
        <Tid id="set-sim"><Toggle label={t.simulate} hint={t.simulateHint} checked={isSim} onChange={switchSim} /></Tid>
      </div>
      {isSim && <div className="set"><Tid id="sim-reset"><Button variant="soft" icon="undo" block onClick={() => void store.resetSim()}>Start the simulation over</Button></Tid></div>}
      <div className="set">
        <LazyField id="set-server" label={t.swarmServer} hint={t.swarmServerHint} value={s.swarmServer} placeholder="https://" caps="off" save={(v) => set({ swarmServer: v.trim() })} />
      </div>
      <div className="about"><b>{t.about}</b><p>{t.aboutBody}</p><p>{t.privacy}</p></div>
    </div>
  );
}

function Row({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return <div className="set-row"><span className="set-label">{label}</span>{children}{hint && <small>{hint}</small>}</div>;
}
/** Saves when you leave the field, not on every letter. */
function LazyField({ id, label, hint, value, save, maxLength, placeholder, caps }: { id: string; label: string; hint?: string; value: string; save: (v: string) => void; maxLength?: number; placeholder?: string; caps: 'words' | 'off' }) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  const done = () => { if (v.trim() !== value) save(v.trim()); };
  return <div onBlur={done}><Tid id={id}><TextField label={label} hint={hint} value={v} onChange={setV} maxLength={maxLength} placeholder={placeholder} autoCapitalize={caps} onEnter={done} /></Tid></div>;
}
