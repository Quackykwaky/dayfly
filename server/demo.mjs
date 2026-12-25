// SIMULATED. Nobody here is real. Adds three pretend friends to a swarm so one person can try the hangout mode
// alone. Their "captures" are copies of the stock sample clips in app/public/samples.
import { copyFile, readFile, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import { SHARE_MS } from './store.mjs';

const FRIENDS = ['Maya', 'Theo', 'Ines'];

/** Reads the sample list at call time. An absent or broken manifest simply means no clips. */
async function loadSamples(dirs) {
  for (const dir of dirs) {
    try {
      const { samples } = JSON.parse(await readFile(path.join(dir, 'manifest.json'), 'utf8'));
      const found = [];
      for (const s of samples) {
        const file = path.join(dir, path.basename(String(s.file)));
        const info = await stat(file).catch(() => null);
        if (!info?.isFile() || !(s.durationMs >= 1000)) continue;
        const [width, height] = s.width && s.height ? [s.width, s.height]
          : s.orientation === 'landscape' ? [1280, 720] : [720, 1280];
        found.push({
          file, size: info.size, width, height, durationMs: Math.min(5000, Math.round(s.durationMs)),
          mime: file.endsWith('.webm') ? 'video/webm' : 'video/mp4',
        });
      }
      if (found.length) return found;
    } catch { /* try the next folder */ }
  }
  return [];
}

const shuffle = (list) => list.map((v) => [Math.random(), v]).sort((a, b) => a[0] - b[0]).map(([, v]) => v);

export function createDemo({ store, live, sampleDirs, spanMs, now }) {
  const timers = new Set();

  async function capture(code, memberId, sample, n) {
    if (store.swarm(code)?.status !== 'live') return;
    const tmp = store.tmpFile();
    try {
      await copyFile(sample.file, tmp);
      if (store.swarm(code)?.status !== 'live') return;
      if (store.usedMs(code, memberId) + sample.durationMs > SHARE_MS) return;
      store.commitClip(code, memberId, `simulated-${n}`, tmp, { ...sample, takenAt: now() });
      live.broadcast(code);
    } finally {
      await rm(tmp, { force: true });
    }
  }

  return {
    /** Returns false when there is no room. Asking twice does not add them twice. */
    async addFriends(code) {
      if (store.hasSimulated(code)) return true;
      const samples = shuffle(await loadSamples(sampleDirs));
      if (store.swarm(code)?.status !== 'live' || store.hasSimulated(code)) return true;
      const ids = [];
      for (const name of FRIENDS) {
        const { id } = store.addDevice(name, true);
        if (!store.addMember(code, id)) break;
        ids.push(id);
      }
      if (!ids.length) return false;
      live.broadcast(code);

      // One clip each, then a second for the first two, spread over the span.
      const captures = [...ids, ...ids.slice(0, 2)].map((id, n) => ({ id, n }));
      for (const { id, n } of samples.length ? captures : []) {
        const delay = (spanMs * (n + 0.4 + Math.random() * 0.5)) / captures.length;
        const timer = setTimeout(() => {
          timers.delete(timer);
          capture(code, id, samples[n % samples.length], n).catch(() => {});
        }, delay);
        timers.add(timer);
      }
      return true;
    },
    stop() { timers.forEach(clearTimeout); timers.clear(); },
  };
}
