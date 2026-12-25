import { motion } from 'motion/react';
import { chronological, dayBounds, daySummary, tintOf } from '../core';
import { copy } from '../core/copy';
import { Icon, Spinner } from '../design';
import { go } from '../state/router';
import { store, useApp } from '../state/store';
import { useSwarms } from '../state/swarm';
import { Header } from './ui';

const short = (ms: number) => new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
const weekday = (ms: number) => new Date(ms).toLocaleDateString('en-GB', { weekday: 'long' });

export function Days() {
  const { days, clips, jobs, today } = useApp((s) => s);
  const saved = useSwarms((s) => s.swarms);
  const list = Object.values(days).filter((d) => (clips[d.key]?.length ?? 0) > 0 && (d.key !== today || d.status === 'sealed')).sort((a, b) => (a.key < b.key ? 1 : -1));
  const hangouts = Object.values(saved).filter((s) => s.film).sort((a, b) => b.swarm.createdAt - a.swarm.createdAt);
  const yesterday = dayBounds(today).start - 3_600_000;
  return (
    <div className="screen" data-testid="screen-days">
      <Header title={copy.timeline.pastTitle} />
      {!list.length && !hangouts.length && <div className="empty"><h2>{copy.past.emptyTitle}</h2><p>{copy.past.emptyBody}</p></div>}
      {list.length > 0 && <ul className="grid">
        {list.map((d, i) => {
          const start = dayBounds(d.key).start;
          const mine = clips[d.key];
          const kept = chronological(mine);
          const job = jobs[d.key];
          const sum = daySummary(d, mine);
          return (
            <motion.li key={d.key} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i, 8) * 0.04 }}>
              <button type="button" className="card" data-testid={`day-${d.key}`} onClick={() => {
                if (d.status !== 'sealed' && job?.state !== 'running') void store.seal(d.key);
                go(`film/${d.key}`);
              }}>
                <span className="card-pic" data-tone="film">
                  {(kept[0] ?? mine[0]).poster && <img src={(kept[0] ?? mine[0]).poster} alt="" data-quiet={!kept.length || undefined} />}
                  {job?.state === 'running' ? <span className="card-state"><Spinner size={26} />{copy.film.progress(job.progress)}</span>
                    : d.status !== 'sealed' ? <span className="card-state">{copy.swarm.makeFilm}</span>
                      : d.film ? <Icon name="play" size={26} /> : null}
                  <span className="hues" aria-hidden="true">{kept.map((c) => <i key={c.id} data-tint={tintOf(c.takenAt)} style={{ flexGrow: c.durationMs }} />)}</span>
                </span>
                <b>{d.key === today ? copy.past.today : start < yesterday && start > yesterday - 86_400_000 ? copy.past.yesterday : weekday(start)}</b>
                <small>{short(start)}, {sum.keptSec} s</small>
              </button>
            </motion.li>
          );
        })}
      </ul>}
      {hangouts.length > 0 && <>
        <h2 className="section">Swarms</h2>
        <ul className="grid">
          {hangouts.map((s) => (
            <li key={s.code}><button type="button" className="card card-swarm" data-testid={`swarmfilm-${s.code}`} onClick={() => go(`swarmfilm/${s.code}`)}>
              <Icon name="swarm" size={26} /><b>{s.swarm.title}</b>
              <small>{short(s.swarm.createdAt)}, {copy.swarm.clips(s.swarm.clips.length)}</small>
            </button></li>
          ))}
        </ul>
      </>}
    </div>
  );
}
