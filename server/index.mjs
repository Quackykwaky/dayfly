// Dayfly server: the built app and the Swarm API. Run with `npm start`.
import { existsSync, mkdirSync } from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApi } from './api.mjs';
import { getCertificate, lanIPs } from './cert.mjs';
import { createDemo } from './demo.mjs';
import { createLive } from './live.mjs';
import { createStatic } from './static.mjs';
import { openStore } from './store.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const APP = path.join(HERE, '..', 'app');

function listen(server, port, host) {
  return new Promise((resolve, reject) => {
    server.once('error', (error) => {
      if (error.code === 'EADDRINUSE') error.message = `Port ${port} is already in use.`;
      reject(error);
    });
    server.listen(port, host, () => resolve(server.address().port));
  });
}

/**
 * Starts a server and resolves once it is listening.
 * port/httpsPort: 0 picks a free one; httpsPort null turns HTTPS off.
 * demo: true = always, false = never, undefined = only for this computer and its local network.
 * The remaining options exist for tests.
 */
export async function createServer({
  port = 4830, httpsPort = 4831, dataDir = path.join(HERE, 'data'), demo, host,
  distDir = path.join(APP, 'dist'), sampleDirs = [path.join(APP, 'public', 'samples'), path.join(APP, 'dist', 'samples')],
  now = Date.now, demoSpanMs = 20_000, heartbeatMs = 15_000, presenceGraceMs = 3000, sweepMs = 10 * 60_000,
} = {}) {
  mkdirSync(dataDir, { recursive: true });
  const servers = [];
  const ports = { http: undefined, https: undefined };
  const lanUrls = () => (ports.https && !host ? lanIPs().map((ip) => `https://${ip}:${ports.https}`) : []);

  let api;
  let serveStatic;
  let markReady;
  const ready = new Promise((resolve) => { markReady = resolve; }); // requests wait until storage is open
  const onRequest = async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    try {
      // Not `new URL(req.url)`: that would quietly tidy up "/../" before we can refuse it.
      const [pathname] = req.url.split('?', 1);
      if (pathname === '/api' || pathname.startsWith('/api/')) {
        await api.handle(req, res, { pathname, searchParams: new URLSearchParams(req.url.slice(pathname.length)) });
      } else {
        await serveStatic(req, res, pathname);
      }
    } catch (error) {
      console.error('Request failed:', error);
      if (res.headersSent) res.destroy();
      else res.writeHead(500).end();
    }
  };

  const stopListening = () => Promise.all(servers.map((s) => new Promise((resolve) => {
    s.close(resolve);
    s.closeIdleConnections();
    setTimeout(() => s.closeAllConnections(), 1500).unref(); // let running uploads finish, briefly
  })));

  // Take the ports first: a second copy must not touch the first one's data (openStore clears unfinished uploads).
  try {
    const plain = http.createServer({ requestTimeout: 120_000 }, (req, res) => ready.then(() => onRequest(req, res)));
    servers.push(plain);
    ports.http = await listen(plain, port, host);
    if (httpsPort !== null) {
      const secure = https.createServer({ ...(await getCertificate(dataDir)), requestTimeout: 120_000 },
        (req, res) => ready.then(() => onRequest(req, res)));
      servers.push(secure);
      ports.https = await listen(secure, httpsPort, host);
    }
  } catch (error) {
    await stopListening();
    throw error;
  }

  const store = openStore(dataDir, now);
  const live = createLive({ store, heartbeatMs, presenceGraceMs });
  const friends = createDemo({ store, live, sampleDirs, spanMs: demoSpanMs, now });
  api = createApi({ store, live, demo: friends, demoMode: demo, now, lanUrls });
  serveStatic = createStatic(distDir);

  const sweep = () => {
    api.prune();
    store.sweep().forEach(live.closeRoom);
  };
  sweep();
  markReady();
  const sweeper = setInterval(() => {
    try { sweep(); } catch (error) { console.error('Clean-up failed, will try again:', error); }
  }, sweepMs);
  sweeper.unref();

  let closing;
  return {
    port: ports.http,
    httpsPort: ports.https,
    url: `http://localhost:${ports.http}`,
    lanUrls: lanUrls(),
    built: existsSync(path.join(distDir, 'index.html')),
    sweep,
    close() {
      closing ??= (async () => {
        clearInterval(sweeper);
        friends.stop();
        live.stop();
        await stopListening();
        store.close();
      })();
      return closing;
    },
  };
}

async function main() {
  const { PORT, HTTPS_PORT, DATA_DIR, DEMO, NODE_ENV } = process.env;
  const demo = DEMO === '0' || (DEMO === undefined && NODE_ENV === 'production') ? false : DEMO === '1' ? true : undefined;
  let server;
  try {
    server = await createServer({
      port: PORT ? Number(PORT) : undefined, httpsPort: HTTPS_PORT ? Number(HTTPS_PORT) : undefined,
      dataDir: DATA_DIR || undefined, demo,
    });
  } catch (error) {
    if (error.code !== 'EADDRINUSE') throw error;
    console.error(`\n  ${error.message} Dayfly may already be running in another window.`);
    console.error('  Close that one, or choose other ports with the PORT and HTTPS_PORT environment variables.\n');
    process.exitCode = 1;
    return;
  }
  console.log('\n  Dayfly is running.\n');
  console.log(`  On this computer   ${server.url}`);
  server.lanUrls.forEach((url, i) => console.log(`  ${i ? '              or' : 'On your phone    '}  ${url}`));
  if (server.lanUrls.length) {
    console.log('\n  The phone must be on the same Wi-Fi. It will warn about the certificate once, because this');
    console.log('  computer made it itself. Choose Advanced, then continue. Allow Node.js if Windows Firewall asks.');
  }
  if (!server.built) console.log('\n  The app has not been built yet. Run "npm run build", then reload the page.');
  console.log('\n  Press Ctrl+C to stop.\n');

  const stop = () => server.close().then(() => process.exit(0));
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
}

const started = process.argv[1] && path.resolve(process.argv[1]).toLowerCase();
if (started && [fileURLToPath(import.meta.url), HERE].some((p) => p.toLowerCase() === started)) await main();
