import { feel } from '../state/feedback';
import { store, useApp } from '../state/store';
import { time } from './ui';

/** Always on screen in a simulated day, so it can never be mistaken for a real one. */
export function SimBar() {
  const { now, capturing, pending } = useApp((s) => s);
  const next = store.nextMoment();
  const held = capturing || !!pending;
  const jump = (k: Parameters<typeof store.simJump>[0]) => () => { feel('tap'); store.simJump(k); };
  return (
    <aside className="sim" aria-label="Simulated day controls" data-testid="sim-bar">
      <div className="sim-id"><b data-testid="sim-time">{time(now)}</b><span>Simulated day</span></div>
      <div className="sim-row">
        <button type="button" data-testid="sim-next" disabled={held || !next} onClick={jump('moment')} title={next ? `${next.sample.title}, ${time(next.at)}` : undefined}>Next moment</button>
        <button type="button" data-testid="sim-hour" disabled={held} onClick={jump('hour')}>+1 h</button>
        <button type="button" data-testid="sim-evening" disabled={held || now >= store.eveningAt()} onClick={jump('evening')}>Skip to evening</button>
        <button type="button" data-testid="sim-tomorrow" disabled={held} onClick={jump('tomorrow')}>Next day</button>
      </div>
    </aside>
  );
}
