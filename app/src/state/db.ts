/** Small promise layer over IndexedDB. A write resolves only once its transaction has completed (durability: strict). */
export type Namespace = 'dayfly' | 'dayfly-sim';
export type StoreName = 'days' | 'clips' | 'kv' | 'uploads' | 'swarms' | 'media';
const VERSION = 1;

export type StorageErrorCode = 'quota' | 'unavailable' | 'failed';
export class StorageError extends Error {
  code: StorageErrorCode;
  constructor(code: StorageErrorCode, cause?: unknown) {
    super(`storage: ${code}`, { cause });
    this.code = code;
    this.name = 'StorageError';
  }
}
export function toStorageError(e: unknown): StorageError {
  if (e instanceof StorageError) return e;
  const name = (e as DOMException | null)?.name;
  return new StorageError(name === 'QuotaExceededError' ? 'quota' : 'failed', e);
}

export interface Tx {
  get<T>(store: StoreName, key: IDBValidKey): Promise<T | undefined>;
  all<T>(store: StoreName): Promise<T[]>;
  byDay<T>(dayKey: string): Promise<T[]>;
  put(store: StoreName, value: unknown, key?: IDBValidKey): void;
  del(store: StoreName, key: IDBValidKey): void;
}

const req = <T>(r: IDBRequest<T>) => new Promise<T>((ok, no) => {
  r.onsuccess = () => ok(r.result);
  r.onerror = () => no(r.error);
});

export class Db {
  private idb: IDBDatabase;
  private constructor(idb: IDBDatabase) { this.idb = idb; }

  static open(name: Namespace): Promise<Db> {
    return new Promise((ok, no) => {
      let r: IDBOpenDBRequest;
      try { r = indexedDB.open(name, VERSION); } catch (e) { no(new StorageError('unavailable', e)); return; }
      r.onupgradeneeded = () => {
        const d = r.result;
        d.createObjectStore('days', { keyPath: 'key' });
        d.createObjectStore('clips', { keyPath: 'id' }).createIndex('dayKey', 'dayKey');
        d.createObjectStore('kv');
        d.createObjectStore('uploads', { keyPath: 'id' });
        d.createObjectStore('swarms', { keyPath: 'code' });
        d.createObjectStore('media');
      };
      r.onsuccess = () => {
        r.result.onversionchange = () => r.result.close();
        ok(new Db(r.result));
      };
      r.onerror = () => no(new StorageError('unavailable', r.error));
    });
  }

  /** Runs `body` in one atomic transaction and resolves with its result after the commit. If `body` throws, nothing is written. */
  tx<T>(stores: StoreName[], mode: 'readonly' | 'readwrite', body: (t: Tx) => Promise<T>): Promise<T> {
    return new Promise<T>((ok, no) => {
      let t: IDBTransaction;
      try { t = this.idb.transaction(stores, mode, mode === 'readwrite' ? { durability: 'strict' } : undefined); }
      catch (e) { no(toStorageError(e)); return; }
      let result: T;
      let thrown: unknown;
      t.oncomplete = () => ok(result);
      t.onabort = () => no(thrown ?? toStorageError(t.error));
      const api: Tx = {
        get: (s, k) => req(t.objectStore(s).get(k)),
        all: (s) => req(t.objectStore(s).getAll()),
        byDay: (k) => req(t.objectStore('clips').index('dayKey').getAll(k)),
        put: (s, v, k) => { t.objectStore(s).put(v, k); },
        del: (s, k) => { t.objectStore(s).delete(k); },
      };
      body(api).then((v) => { result = v; }, (e) => {
        thrown = (e as DOMException)?.name === 'QuotaExceededError' ? toStorageError(e) : e;
        try { t.abort(); } catch { no(thrown); }
      });
    });
  }
  get<T>(s: StoreName, k: IDBValidKey) { return this.tx([s], 'readonly', (t) => t.get<T>(s, k)); }
  all<T>(s: StoreName) { return this.tx([s], 'readonly', (t) => t.all<T>(s)); }
  put(s: StoreName, v: unknown, k?: IDBValidKey) { return this.tx([s], 'readwrite', async (t) => t.put(s, v, k)); }
  del(s: StoreName, k: IDBValidKey) { return this.tx([s], 'readwrite', async (t) => t.del(s, k)); }

  /** Empties every store. Used only by the simulated-day sandbox. */
  wipe(): Promise<void> {
    return new Promise((ok, no) => {
      const names = [...this.idb.objectStoreNames];
      const t = this.idb.transaction(names, 'readwrite');
      names.forEach((n) => t.objectStore(n).clear());
      t.oncomplete = () => ok();
      t.onabort = () => no(toStorageError(t.error));
    });
  }
}
