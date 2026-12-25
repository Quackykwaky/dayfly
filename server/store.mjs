// Metadata in SQLite, media as plain files next to it. All calls are synchronous, so each method is atomic
// with respect to other requests in this single process. The upload race guard relies on that.
import { createHash, randomBytes, randomInt, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, renameSync, rmSync } from 'node:fs';
import path from 'node:path';

// Keep in step with app/src/contracts.ts
export const SHARE_MS = 15_000;
export const MAX_MEMBERS = 8;
export const SWARM_LIFE_MS = 48 * 3_600_000;
const DEVICE_IDLE_MS = 30 * 86_400_000;

// Consonants only: nothing that looks like another character, and no accidental words.
const CODE_LETTERS = 'BCDFGHJKMNPQRSTVWXYZ';
export const CODE_PATTERN = /^[A-Z0-9]{5}$/;

export const hashToken = (token) => createHash('sha256').update(token).digest('hex');
const newCode = () => Array.from({ length: 5 }, () => CODE_LETTERS[randomInt(CODE_LETTERS.length)]).join('');

/** node:sqlite prints an "experimental" warning on first load. Hide just that one. */
function loadSqlite() {
  const original = process.emitWarning;
  process.emitWarning = function (warning, ...rest) {
    if (/sqlite/i.test(String(warning?.message ?? warning))) return;
    original.call(process, warning, ...rest);
  };
  try { return process.getBuiltinModule('node:sqlite'); } finally { process.emitWarning = original; }
}

const SCHEMA = `
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;
  CREATE TABLE IF NOT EXISTS devices (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, token_hash TEXT UNIQUE NOT NULL,
    simulated INTEGER NOT NULL DEFAULT 0, seen_at INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS swarms (
    code TEXT PRIMARY KEY, title TEXT NOT NULL, host_id TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'live',
    created_at INTEGER NOT NULL, ended_at INTEGER);
  CREATE TABLE IF NOT EXISTS members (
    code TEXT NOT NULL REFERENCES swarms(code) ON DELETE CASCADE,
    device_id TEXT NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
    color INTEGER NOT NULL, left_at INTEGER, PRIMARY KEY (code, device_id));
  CREATE TABLE IF NOT EXISTS clips (
    id TEXT PRIMARY KEY, code TEXT NOT NULL REFERENCES swarms(code) ON DELETE CASCADE,
    member_id TEXT NOT NULL, client_id TEXT NOT NULL, taken_at INTEGER NOT NULL, duration_ms INTEGER NOT NULL,
    mime TEXT NOT NULL, width INTEGER NOT NULL, height INTEGER NOT NULL, size INTEGER NOT NULL,
    UNIQUE (code, member_id, client_id));
`;

export function openStore(dataDir, now) {
  const mediaDir = path.join(dataDir, 'media');
  const tmpDir = path.join(dataDir, 'tmp');
  rmSync(tmpDir, { recursive: true, force: true }); // half-finished uploads from a previous run
  mkdirSync(mediaDir, { recursive: true });
  mkdirSync(tmpDir, { recursive: true });

  const { DatabaseSync } = loadSqlite();
  const db = new DatabaseSync(path.join(dataDir, 'dayfly.sqlite'));
  db.exec(SCHEMA);
  const prepared = new Map();
  const sql = (text) => {
    if (!prepared.has(text)) prepared.set(text, db.prepare(text));
    return prepared.get(text);
  };
  const extension = (mime) => (mime === 'video/webm' ? '.webm' : '.mp4');
  const toClip = (r) => ({
    id: r.id, memberId: r.member_id, takenAt: r.taken_at, durationMs: r.duration_ms,
    mime: r.mime, width: r.width, height: r.height, size: r.size,
  });

  const store = {
    tmpFile: () => path.join(tmpDir, randomUUID()),

    // ----- devices -----
    addDevice(name, simulated = false) {
      const token = randomBytes(32).toString('base64url');
      const id = randomUUID();
      // The token itself is never stored, so a copied database cannot be used to sign in.
      sql('INSERT INTO devices VALUES (?, ?, ?, ?, ?)').run(id, name, hashToken(token), simulated ? 1 : 0, now());
      return { id, name, token };
    },
    deviceByToken(token) {
      const device = sql('SELECT id, name FROM devices WHERE token_hash = ? AND simulated = 0').get(hashToken(token));
      if (device) sql('UPDATE devices SET seen_at = ? WHERE id = ?').run(now(), device.id);
      return device;
    },
    renameDevice: (id, name) => sql('UPDATE devices SET name = ? WHERE id = ?').run(name, id),
    swarmsOf: (id) => sql('SELECT code FROM members WHERE device_id = ? AND left_at IS NULL').all(id).map((r) => r.code),

    // ----- swarms -----
    /** The raw row, or undefined once 48 hours have passed even if the sweep has not run yet. */
    swarm(code) {
      const row = sql('SELECT * FROM swarms WHERE code = ?').get(code);
      return row && now() < row.created_at + SWARM_LIFE_MS ? row : undefined;
    },
    createSwarm(title, hostId) {
      let code = newCode();
      while (sql('SELECT 1 FROM swarms WHERE code = ?').get(code)) code = newCode();
      sql('INSERT INTO swarms (code, title, host_id, created_at) VALUES (?, ?, ?, ?)').run(code, title, hostId, now());
      store.addMember(code, hostId);
      return code;
    },
    endSwarm: (code) => sql("UPDATE swarms SET status = 'ended', ended_at = ? WHERE code = ? AND status = 'live'").run(now(), code),
    deleteSwarm(code) {
      sql('DELETE FROM swarms WHERE code = ?').run(code);
      rmSync(path.join(mediaDir, code), { recursive: true, force: true, maxRetries: 3 });
    },

    // ----- members -----
    member: (code, id) => sql('SELECT * FROM members WHERE code = ? AND device_id = ?').get(code, id),
    activeCount: (code) => sql('SELECT COUNT(*) AS n FROM members WHERE code = ? AND left_at IS NULL').get(code).n,
    /** Adds or brings back a member. False when the swarm is full. Coming back does not refill the share. */
    addMember(code, deviceId) {
      if (store.activeCount(code) >= MAX_MEMBERS) return false;
      const taken = new Set(sql('SELECT color FROM members WHERE code = ? AND left_at IS NULL').all(code).map((r) => r.color));
      const free = Array.from({ length: MAX_MEMBERS }, (_, i) => i).find((c) => !taken.has(c));
      const before = store.member(code, deviceId);
      if (before) {
        const color = taken.has(before.color) ? free : before.color;
        sql('UPDATE members SET left_at = NULL, color = ? WHERE code = ? AND device_id = ?').run(color, code, deviceId);
      } else {
        sql('INSERT INTO members (code, device_id, color) VALUES (?, ?, ?)').run(code, deviceId, free);
      }
      return true;
    },
    /** Marks someone as gone and hands over hosting. Deletes the swarm when no real person is left. */
    leave(code, deviceId) {
      sql('UPDATE members SET left_at = ? WHERE code = ? AND device_id = ?').run(now(), code, deviceId);
      const next = sql(`SELECT m.device_id AS id FROM members m JOIN devices d ON d.id = m.device_id
        WHERE m.code = ? AND m.left_at IS NULL AND d.simulated = 0 ORDER BY m.rowid LIMIT 1`).get(code);
      if (!next) {
        store.deleteSwarm(code);
        return 'deleted';
      }
      sql('UPDATE swarms SET host_id = ? WHERE code = ? AND host_id = ?').run(next.id, code, deviceId);
      return 'left';
    },
    hasSimulated: (code) => Boolean(sql(`SELECT 1 FROM members m JOIN devices d ON d.id = m.device_id
      WHERE m.code = ? AND d.simulated = 1`).get(code)),

    // ----- clips -----
    clip: (code, id) => sql('SELECT * FROM clips WHERE code = ? AND id = ?').get(code, id),
    clipByClientId(code, memberId, clientId) {
      const row = sql('SELECT * FROM clips WHERE code = ? AND member_id = ? AND client_id = ?').get(code, memberId, clientId);
      return row && toClip(row);
    },
    usedMs: (code, memberId) =>
      sql('SELECT COALESCE(SUM(duration_ms), 0) AS n FROM clips WHERE code = ? AND member_id = ?').get(code, memberId).n,
    clipFile: (row) => path.join(mediaDir, row.code, row.id + extension(row.mime)),
    /** Budget check, file move and insert with no await in between: concurrent uploads cannot overspend. */
    commitClip(code, memberId, clientId, tmpFile, meta) {
      if (store.usedMs(code, memberId) + meta.durationMs > SHARE_MS) return null;
      const id = randomUUID();
      const file = store.clipFile({ code, id, mime: meta.mime });
      mkdirSync(path.dirname(file), { recursive: true });
      renameSync(tmpFile, file);
      try {
        sql('INSERT INTO clips VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').run(
          id, code, memberId, clientId, meta.takenAt, meta.durationMs, meta.mime, meta.width, meta.height, meta.size);
      } catch (error) {
        rmSync(file, { force: true });
        throw error;
      }
      return toClip(store.clip(code, id));
    },
    removeClip(row) {
      sql('DELETE FROM clips WHERE id = ?').run(row.id);
      rmSync(store.clipFile(row), { force: true, maxRetries: 3 });
    },

    /** The Swarm shape from contracts.ts. People who left stay listed only while their clips need a name. */
    snapshot(code, isOnline) {
      const swarm = store.swarm(code);
      if (!swarm) return null;
      const clips = sql('SELECT * FROM clips WHERE code = ? ORDER BY taken_at, id').all(code).map(toClip);
      const used = new Map();
      for (const c of clips) used.set(c.memberId, (used.get(c.memberId) ?? 0) + c.durationMs);
      const members = sql(`SELECT d.id, d.name, d.simulated, m.color, m.left_at FROM members m
        JOIN devices d ON d.id = m.device_id WHERE m.code = ? ORDER BY m.rowid`).all(code)
        .filter((m) => m.left_at === null || used.has(m.id))
        .map((m) => ({
          id: m.id, name: m.name, color: m.color, usedMs: used.get(m.id) ?? 0,
          online: m.left_at === null && (m.simulated ? swarm.status === 'live' : isOnline(code, m.id)),
        }));
      return {
        code, title: swarm.title, hostId: swarm.host_id, createdAt: swarm.created_at,
        status: swarm.status, members, clips, shareMs: SHARE_MS,
      };
    },

    /** Deletes everything past its time. Returns the codes that went away. */
    sweep() {
      const expired = sql('SELECT code FROM swarms WHERE created_at <= ?').all(now() - SWARM_LIFE_MS).map((r) => r.code);
      expired.forEach(store.deleteSwarm);
      sql(`DELETE FROM devices WHERE id NOT IN (SELECT device_id FROM members)
        AND (simulated = 1 OR seen_at < ?)`).run(now() - DEVICE_IDLE_MS);
      // Media whose swarm is gone, for example after a crash half way through a delete.
      for (const dir of existsSync(mediaDir) ? readdirSync(mediaDir) : []) {
        if (!sql('SELECT 1 FROM swarms WHERE code = ?').get(dir)) rmSync(path.join(mediaDir, dir), { recursive: true, force: true });
      }
      return expired;
    },
    close: () => db.close(),
  };
  return store;
}
