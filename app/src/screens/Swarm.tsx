import { useEffect, useMemo, useState } from 'react';
import qrcode from 'qrcode-generator';
import { AnimatePresence, motion } from 'motion/react';
import { SWARM_SHARE_MS, type SwarmClip } from '../contracts';
import { budgetOf, chronological, tintOf } from '../core';
import { leftSec, usedSec } from '../core/budget';
import { copy } from '../core/copy';
import { CaptureStage } from '../camera/CaptureStage';
import { Avatar, BudgetRing, Button, Icon, IconButton, TextField } from '../design';
import { feel } from '../state/feedback';
import { fileExt, saveFile } from '../state/native';
import { back, go } from '../state/router';
import { store, useApp } from '../state/store';
import { netCode, swarmNow, swarms, useSwarms, type Upload } from '../state/swarm';
import { useObjectUrl } from '../state/urls';
import { Closed } from './Camera';
import { Flyer, Preview, costSec } from './Preview';
import { Viewer } from './Today';
import { Dialog, Header, Loading, Tid, time } from './ui';

const t = copy.swarm;
const errorOf = (e: unknown): { title: string; body: string } => (e as { status?: number })?.status === 429
  ? { title: 'Too many tries', body: 'Wait a minute, then try again.' } : copy.errors.net[netCode(e)] ?? copy.errors.net.server;

/** Create, join, or return to a swarm. */
export function SwarmHome({ joinCode }: { joinCode?: string }) {
  const settings = useApp((s) => s.settings);
  const saved = useSwarms((s) => s.swarms);
  const [name, setName] = useState(settings.name === 'You' ? '' : settings.name);
  const [title, setTitle] = useState('');
  const [code, setCode] = useState((joinCode ?? '').replace(/[^A-Z0-9]/g, '').slice(0, 5));
  const [mode, setMode] = useState<'create' | 'join' | null>(joinCode ? 'join' : null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ title: string; body: string } | null>(null);
  const known = joinCode ? saved[joinCode] : undefined;
  useEffect(() => { if (known) go(`hangout/${known.code}`, { replace: true }); }, [known]);

  const run = async (work: () => Promise<string>) => {
    if (busy) return;
    if (!name.trim()) { setError({ title: 'Tell them who you are', body: 'A first name is plenty.' }); return; }
    setBusy(true); setError(null);
    try {
      if (name.trim() !== settings.name) await store.updateSettings({ name: name.trim() });
      go(`hangout/${await work()}`, { replace: !!joinCode });
    } catch (e) { setError(errorOf(e)); }
    setBusy(false);
  };
  const open = (m: 'create' | 'join' | null) => { setError(null); setMode(m); };
  const nameField = <Tid id="swarm-name"><TextField label={t.nameLabel} value={name} onChange={setName} maxLength={24} autoCapitalize="words" placeholder={copy.onboarding.namePlaceholder} /></Tid>;
  const problem = error && <p className="problem" role="alert" data-testid="swarm-error"><b>{error.title}.</b> {error.body}</p>;
  const mine = Object.values(saved).sort((a, b) => b.swarm.createdAt - a.swarm.createdAt);
  return (
    <div className="screen" data-testid="screen-swarm">
      <Header title={t.title} />
      <div className="swarm-hero">
        <SwarmArt />
        <h2>{t.intro}</h2>
        <p>{t.introBody}</p>
      </div>
      {mine.length > 0 && <ul className="rows">
        {mine.map((s) => (
          <li key={s.code}><button type="button" data-testid={`swarm-${s.code}`} onClick={() => go(s.film ? `swarmfilm/${s.code}` : `hangout/${s.code}`)}>
            <Icon name={s.film ? 'play' : 'swarm'} size={22} /><span><b>{s.swarm.title}</b><small>{s.swarm.status === 'live' ? `${t.live}, ${t.people(s.swarm.members.length)}` : t.clips(s.swarm.clips.length)}</small></span><span className="mono">{s.code}</span>
          </button></li>
        ))}
      </ul>}
      <div className="foot">
        <Tid id="swarm-create"><Button size="lg" block onClick={() => open('create')}>{t.create}</Button></Tid>
        <Tid id="swarm-join"><Button size="lg" block variant="soft" onClick={() => open('join')}>{t.join}</Button></Tid>
        <small>{t.privacy}</small>
      </div>
      <Dialog open={mode === 'create'} onClose={() => open(null)} title={t.createTitle}>
        <div className="stack">
          <Tid id="swarm-title"><TextField label={t.titleLabel} placeholder={t.titlePlaceholder} value={title} onChange={setTitle} maxLength={40} autoCapitalize="sentences" autoFocus /></Tid>
          {nameField}{problem}
          <Tid id="swarm-create-go"><Button block size="lg" busy={busy} onClick={() => void run(() => swarms.create(title.trim() || 'Hangout'))}>{t.createAction}</Button></Tid>
        </div>
      </Dialog>
      <Dialog open={mode === 'join'} onClose={() => open(null)} title={t.joinTitle}>
        <div className="stack">
          <Tid id="swarm-code"><TextField code label={t.codeLabel} placeholder={t.codePlaceholder} value={code} maxLength={5} autoCapitalize="characters" autoFocus={!joinCode} onChange={(v) => setCode(v.toUpperCase().replace(/[^A-Z0-9]/g, ''))} /></Tid>
          {nameField}{problem}
          <Tid id="swarm-join-go"><Button block size="lg" busy={busy} disabled={code.length !== 5} onClick={() => void run(() => swarms.join(code))}>{t.joinAction}</Button></Tid>
        </div>
      </Dialog>
    </div>
  );
}

function SwarmArt() {
  const who = [['Mia', 0, 0, -34], ['Theo', 1, 38, 20], ['Ada', 2, -38, 20]] as const;
  return <div className="swarm-art" aria-hidden="true">{who.map(([n, c, x, y], i) => (
    <motion.span key={n} initial={{ x: 0, y: 0, opacity: 0 }} animate={{ x, y, opacity: 1 }} transition={{ delay: i * 0.08, type: 'spring', stiffness: 200, damping: 18 }}><Avatar name={n} color={c} size={64} /></motion.span>
  ))}</div>;
}

/** Keeps the live connection open while any screen of this swarm is showing. */
function useSwarm(code: string) {
  const saved = useSwarms((s) => s.swarms[code]);
  const loaded = useSwarms((s) => s.loaded);
  const link = useSwarms((s) => s.link[code] ?? 'connecting');
  const uploads = useSwarms((s) => s.uploads);
  const held = useApp((s) => s.pending?.swarmCode === code);
  const there = !!saved;
  useEffect(() => { if (loaded && !there && !held) go(`s/${code}`, { replace: true }); }, [loaded, there, held, code]);
  useEffect(() => { if (there) return swarms.watch(code); }, [there, code]);
  const waiting = useMemo(() => uploads.filter((u) => u.code === code), [uploads, code]);
  const budget = saved ? budgetOf({ budgetMs: saved.swarm.shareMs || SWARM_SHARE_MS }, swarms.myClips(code)) : null;
  return { saved, link, waiting, budget };
}

export function Hangout({ code }: { code: string }) {
  const { saved, link, waiting, budget } = useSwarm(code);
  const demo = useSwarms((s) => s.demoAllowed);
  const [invite, setInvite] = useState(false);
  const [ask, setAsk] = useState<'end' | 'leave' | null>(null);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<{ blob: Blob; takenAt: number; durationMs: number; own: string | null } | null>(null);
  const status = saved?.swarm.status;
  const [cameLive] = useState(() => status !== 'ended');
  const unsent = waiting.some((u) => !u.failed);
  useEffect(() => { void swarms.health(); }, []);
  // The host ended it: every phone makes its own copy of the film.
  useEffect(() => {
    if (cameLive && status === 'ended' && !unsent && swarms.needsFilm(code)) go(`swarmfilm/${code}`);
  }, [cameLive, status, unsent, code]);
  if (!saved || !budget) return <div className="screen"><Header title={t.title} /><Loading /></div>;

  const { swarm, meId } = saved;
  const host = swarm.hostId === meId;
  const left = leftSec(budget);
  const members = new Map(swarm.members.map((m) => [m.id, m]));
  const clips = chronological(swarm.clips as never) as unknown as SwarmClip[];
  const act = async (work: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(true);
    try { await work(); } catch (e) { const m = errorOf(e); store.say(`${m.title}. ${m.body}`); }
    setBusy(false);
  };
  const ended = swarm.status === 'ended';
  return (
    <div className="screen" data-testid="screen-hangout">
      <Header title={swarm.title} sub={ended ? t.endedTitle : undefined} onBack={() => go('swarm')} right={
        <span className="link" data-link={ended ? 'done' : link} data-testid="swarm-link" role="status">{ended ? t.clips(clips.length) : link === 'live' ? t.live : link === 'gone' ? 'Gone' : link === 'connecting' ? 'Connecting' : t.reconnecting}</span>} />
      <div className="lobby">
        <BudgetRing ticks={budget.ticks} size={132}><span className="lobby-num" data-testid="swarm-remaining">{left}</span></BudgetRing>
        <div>
          <p>{t.yourShare(left)}</p>
          {!ended && <button type="button" className="code" data-testid="swarm-invite" onClick={() => setInvite(true)} aria-label={`Code ${code}. ${t.shareCode}`}>{code}<Icon name="share" size={18} /></button>}
        </div>
      </div>
      <ul className="people" data-testid="members">
        {swarm.members.map((m) => (
          <li key={m.id}><Avatar name={m.name} color={m.color} size={48} online={m.online || m.id === meId} /><span>{m.id === meId ? t.you : m.name}</span><small>{Math.round(m.usedMs / 1000)} s</small></li>
        ))}
        {!ended && swarm.members.length < 8 && <li><Tid id="swarm-add"><IconButton label={t.shareCode} icon="plus" tone="soft" size={48} onClick={() => setInvite(true)} /></Tid><span>Invite</span><small>&nbsp;</small></li>}
      </ul>

      {link === 'gone' && <p className="problem" role="status">This swarm is no longer on the server. Swarms are kept for 48 hours.</p>}
      {waiting.map((u) => <Waiting key={u.id} u={u} />)}
      {!clips.length && !waiting.length ? (
        <div className="empty"><h2>{ended ? t.endedEmpty : swarm.members.length > 1 ? t.noClipsTitle : t.lobbyWaiting}</h2>{!ended && <p>{swarm.members.length > 1 ? t.noClipsBody : t.lobbyWaitingBody}</p>}</div>
      ) : (
        <ul className="live-grid" data-testid="swarm-timeline">
          <AnimatePresence initial={false}>
            {clips.map((c) => {
              const m = members.get(c.memberId);
              return (
                <motion.li key={c.id} layout initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }}>
                  <Tile code={code} clip={c} who={m?.name ?? 'A friend'} mine={c.memberId === meId} color={m?.color ?? 7} onOpen={(blob) => setOpen({ blob, takenAt: c.takenAt, durationMs: c.durationMs, own: ended && c.memberId === meId ? c.id : null })} />
                </motion.li>
              );
            })}
          </AnimatePresence>
        </ul>
      )}

      <div className="foot">
        {ended ? clips.length > 0 && <Tid id="swarm-film"><Button size="lg" block icon="play" onClick={() => go(`swarmfilm/${code}`)}>{saved.film ? 'Watch the film' : t.makeFilm}</Button></Tid>
          : <Tid id="swarm-record"><Button size="lg" block icon="camera" disabled={budget.full || link === 'gone'} onClick={() => go(`swarmcam/${code}`)}>{budget.full ? t.yourShare(0) : t.record}</Button></Tid>}
        {!ended && demo && swarm.members.length < 4 && <Tid id="swarm-demo"><Button block variant="soft" disabled={busy} onClick={() => void act(() => swarms.addFriends(code))}>{`${t.demoFriends} (demo)`}</Button></Tid>}
        <Tid id={host && !ended ? 'swarm-end' : 'swarm-leave'}><Button variant="ghost" size="sm" onClick={() => setAsk(host && !ended ? 'end' : 'leave')}>{host && !ended ? t.end : ended ? 'Remove from my list' : t.leave}</Button></Tid>
      </div>

      <Invite open={invite} onClose={() => setInvite(false)} code={code} title={swarm.title} />
      <Dialog open={ask === 'end'} onClose={() => setAsk(null)} title={t.endTitle}>
        <div className="stack"><p className="quiet">{t.endBody}</p>
          <Tid id="swarm-end-confirm"><Button block size="lg" busy={busy} onClick={() => void act(async () => { await swarms.end(code); setAsk(null); })}>{t.endConfirm}</Button></Tid>
          <Tid id="swarm-end-cancel"><Button block variant="soft" onClick={() => setAsk(null)}>{t.endCancel}</Button></Tid></div>
      </Dialog>
      <Dialog open={ask === 'leave'} onClose={() => setAsk(null)} title={ended ? 'Remove it from this device?' : t.leaveTitle}>
        <div className="stack"><p className="quiet">{waiting.length ? 'Your clips that were not sent yet will be deleted.' : ended ? 'Your friends keep theirs.' : t.leaveBody}</p>
          <Tid id="swarm-leave-confirm"><Button block size="lg" busy={busy} onClick={() => void act(async () => { await swarms.leave(code); go('swarm', { replace: true }); })}>{ended ? 'Remove' : t.leaveConfirm}</Button></Tid>
          <Tid id="swarm-leave-cancel"><Button block variant="soft" onClick={() => setAsk(null)}>{copy.common.cancel}</Button></Tid></div>
      </Dialog>
      {open && <Viewer clip={open} note="" onClose={() => setOpen(null)} action={open.own ? (
        <Tid id="swarm-remove-own"><Button tone="film" variant="soft" icon="trash" onClick={() => { const id = open.own!; setOpen(null); void act(() => swarms.removeClip(code, id)); }}>{t.removeOwn}</Button></Tid>) : null} />}
    </div>
  );
}

function Waiting({ u }: { u: Upload }) {
  const link = useSwarms((s) => s.link[u.code]);
  const title = u.failed ? copy.errors.net[u.failed].title : link === 'live' ? t.sending : t.sendFailed;
  return (
    <div className="waiting" data-testid="upload" data-failed={u.failed || undefined} role="status">
      <img src={u.rec.poster} alt="" />
      <span><b>{title}</b><small>{u.failed ? 'It is still on this device.' : `${time(u.takenAt)}, held on this device`}</small></span>
      {u.failed ? <>
        <Tid id="upload-save"><IconButton label="Save to this device" icon="download" size={44} onClick={() => { void saveFile(u.rec.blob, `dayfly-clip-${u.takenAt}.${fileExt(u.rec.mime)}`).then(() => store.say(copy.film.saved), () => store.say('That could not be saved.')); }} /></Tid>
        <Tid id="upload-drop"><IconButton label="Delete this clip" icon="trash" size={44} onClick={() => void swarms.dropUpload(u.id)} /></Tid>
      </> : null}
      {(!u.failed && link !== 'live') || u.failed === 'unauthorized' || u.failed === 'bad_request' ? <Tid id="upload-retry"><IconButton label={t.retrySend} icon="retake" size={44} onClick={() => void swarms.retryUpload(u.id)} /></Tid> : null}
    </div>
  );
}

function Tile({ code, clip, who, mine, color, onOpen }: { code: string; clip: SwarmClip; who: string; mine: boolean; color: number; onOpen: (b: Blob) => void }) {
  const [blob, setBlob] = useState<Blob | null>(null);
  useEffect(() => { let live = true; swarms.clipMedia(code, clip.id).then((b) => { if (live) setBlob(b); }, () => {}); return () => { live = false; }; }, [code, clip.id]);
  const url = useObjectUrl(blob);
  return (
    <button type="button" className="tile" data-tone="film" data-testid="swarm-clip" aria-label={`${who}, ${time(clip.takenAt)}`} onClick={() => { if (blob) { feel('tap'); onOpen(blob); } }}>
      {url && <video src={`${url}#t=0.1`} muted playsInline preload="metadata" tabIndex={-1} />}
      <span className="tile-by"><Avatar name={who} color={color} size={22} /><b>{mine ? t.you : who}</b></span>
      <span className="tile-at">{time(clip.takenAt)}</span>
    </button>
  );
}

function Invite({ open, onClose, code, title }: { open: boolean; onClose: () => void; code: string; title: string }) {
  const lan = useSwarms((s) => s.lanUrl);
  const link = useMemo(() => swarms.inviteLink(code), [code, lan, open]);
  const svg = useMemo(() => { const q = qrcode(0, 'M'); q.addData(link); q.make(); return q.createSvgTag({ cellSize: 4, margin: 0, scalable: true }); }, [link]);
  const copyLink = () => navigator.clipboard.writeText(link).then(() => store.say(t.linkCopied), () => store.say(link));
  const share = async () => {
    if (!navigator.share) { await copyLink(); return; }
    await navigator.share({ title, text: t.inviteText(title, code), url: link }).catch(() => {});
  };
  return (
    <Dialog open={open} onClose={onClose} title={t.lobbyWaitingBody}>
      <div className="stack invite">
        <div className="qr" role="img" aria-label={`QR code for swarm ${code}`} dangerouslySetInnerHTML={{ __html: svg }} />
        <p className="bigcode" data-testid="invite-code">{code}</p>
        <p className="quiet mono" data-testid="invite-link">{link}</p>
        <div className="row2">
          <Tid id="invite-copy"><Button block variant="soft" icon="link" onClick={() => void copyLink()}>{t.copyLink}</Button></Tid>
          <Tid id="invite-share"><Button block icon="share" onClick={() => void share()}>{copy.common.share}</Button></Tid>
        </div>
      </div>
    </Dialog>
  );
}

export function SwarmCamera({ code }: { code: string }) {
  const { saved, link, waiting, budget } = useSwarm(code);
  const pending = useApp((s) => s.pending);
  const [paintFrom, setPaintFrom] = useState<number>();
  const [fly, setFly] = useState<{ src: string; from: DOMRect } | null>(null);
  const [slot, setSlot] = useState<HTMLSpanElement | null>(null);
  const take = pending?.swarmCode === code ? pending : null;
  // The swarm is gone from this device but a clip filmed for it is not: it can still be saved.
  if (!saved || !budget) return take && <Preview take={take} cost={0} note="" keep={() => swarms.keepTake()} onKept={() => {}} />;
  const mine = swarms.myClips(code);
  const ended = saved.swarm.status === 'ended';
  const closed = ended ? (
    <Closed title={copy.errors.net.ended.title} body={t.endedBody(saved.swarm.members.length, saved.swarm.clips.length)}><Tid id="swarmcam-back"><Button tone="film" size="lg" onClick={back}>See it</Button></Tid></Closed>
  ) : budget.full ? (
    <Closed title={t.yourShare(0)} body="Now be there for the rest of it."><Tid id="swarmcam-back"><Button tone="film" size="lg" onClick={back}>Back to the swarm</Button></Tid></Closed>
  ) : null;
  return (
    <div className="page-camera" data-testid="screen-swarmcam">
      <h1 className="df-sr" tabIndex={-1}>{`Camera for ${saved.swarm.title}`}</h1>
      <CaptureStage ticks={budget.ticks} remainingSec={leftSec(budget)} maxMs={closed ? 0 : budget.maxNextClipMs} tint={tintOf(swarmNow())} closed={closed} full={budget.full && !ended} onFull={back}
        paintFrom={paintFrom} now={swarmNow} onTake={(x) => store.offerTake({ ...x, swarmCode: code })}
        top={<><span className="chip-film swarm-chip"><Icon name="swarm" size={18} />{saved.swarm.title}</span>{link !== 'live' && !ended && <span className="chip-film">{waiting.length ? t.sendFailed : t.reconnecting}</span>}</>}
        left={<span ref={setSlot}><Tid id="swarmcam-close"><IconButton label="Back to the swarm" icon="back" tone="soft" size={56} onClick={back} /></Tid></span>} />
      {take && <Preview key={take.id} take={take} cost={costSec(saved.swarm.shareMs || SWARM_SHARE_MS, mine, take)} note="Everyone in the swarm will see it."
        keep={() => { setPaintFrom(usedSec(budget)); return swarms.keepTake(); }} onKept={(from) => setFly({ src: take.rec.poster, from })} />}
      {fly && slot && <Flyer src={fly.src} from={fly.from} to={slot.getBoundingClientRect()} onDone={() => { setFly(null); }} />}
    </div>
  );
}
