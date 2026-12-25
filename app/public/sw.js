/* Dayfly service worker: the app opens offline. Days live in IndexedDB and never pass through here. */
const CACHE = 'dayfly-v1';
const scope = new URL(self.registration.scope);
const SHELL = [scope.href, new URL('manifest.webmanifest', scope).href];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    const page = await fetch(scope.href, { cache: 'reload' });
    if (!page.ok) throw new Error('No shell');
    const found = [...(await page.clone().text()).matchAll(/(?:src|href)="([^"]+\.(?:js|css|png|webmanifest))"/g)].map((m) => new URL(m[1], scope).href);
    await cache.put(scope.href, page);
    await collect(cache, [...SHELL.slice(1), ...found]);
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) if (key.startsWith('dayfly-') && key !== CACHE) await caches.delete(key);
    await self.clients.claim();
  })());
});

/**
 * Stores files and every hashed file they name, so chunks and fonts that load on demand are there offline too.
 * Built files name each other, which means there is no build step to keep in sync.
 */
async function collect(cache, urls) {
  const queue = [...new Set(urls)];
  for (const url of queue) { // grows while it runs
    try {
      let file = await cache.match(url);
      if (!file) { await cache.add(url); file = await cache.match(url); }
      if (!/\.(js|css)$/.test(url)) continue;
      for (const [name] of (await file.text()).matchAll(/[\w.-]+-[\w-]{8}\.(?:js|css|woff2)\b/g)) {
        const next = new URL(name, url).href;
        if (!queue.includes(next)) queue.push(next);
      }
    } catch { /* offline half way: the next visit carries on */ }
  }
}

/** After an update the worker itself may be unchanged, so the page reports the files it uses now. */
self.addEventListener('message', (event) => {
  if (!Array.isArray(event.data?.cache)) return;
  event.waitUntil((async () => {
    const urls = event.data.cache.map((u) => new URL(u, scope)).filter((u) => u.origin === scope.origin && cacheable(u));
    await collect(await caches.open(CACHE), urls.map((u) => u.href));
  })());
});

const cacheable = (url) => /\/(assets|icons)\//.test(url.pathname);

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  // Left to the network: other origins, the API, writes, and ranged video requests.
  if (request.method !== 'GET' || url.origin !== scope.origin || /\/api(\/|$)/.test(url.pathname) || request.headers.has('range')) return;

  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE);
      try {
        const fresh = await fetch(request);
        if (fresh.ok && (fresh.headers.get('content-type') ?? '').includes('text/html')) await cache.put(scope.href, fresh.clone());
        return fresh;
      } catch {
        return (await cache.match(scope.href)) ?? Response.error();
      }
    })());
    return;
  }
  if (cacheable(url) || url.pathname.endsWith('manifest.webmanifest')) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE);
      const hit = await cache.match(request, { ignoreVary: true });
      if (hit) return hit;
      const fresh = await fetch(request);
      if (fresh.status === 200) await cache.put(request, fresh.clone());
      return fresh;
    })());
  }
});
