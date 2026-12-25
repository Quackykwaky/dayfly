// Serves the built app (app/dist).
import { existsSync } from 'node:fs';
import path from 'node:path';
import { sendFile } from './http.mjs';

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.map': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon', '.woff2': 'font/woff2',
  '.woff': 'font/woff', '.mp4': 'video/mp4', '.webm': 'video/webm', '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4',
  '.wav': 'audio/wav', '.wasm': 'application/wasm', '.txt': 'text/plain; charset=utf-8',
};

const NOT_BUILT = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>Dayfly</title><body style="font:17px system-ui;margin:15vh auto;max-width:26em;padding:0 1.5em;color:#101514">
<h1>Almost there</h1><p>The server is running, but the app has not been built yet.</p>
<p>In the project folder run <code>npm run build</code>, then reload this page.</p>`;

/** Turns a URL path into a file inside root, or null if it tries to go anywhere else. */
export function safePath(root, urlPath) {
  let decoded;
  try { decoded = decodeURIComponent(urlPath); } catch { return null; }
  // Backslashes, drive letters and NTFS streams (index.html::$DATA) never occur in our own URLs.
  if (/[\\:\0]/.test(decoded) || decoded.split('/').some((s) => s === '..' || s.startsWith('.'))) return null;
  const file = path.resolve(root, '.' + path.posix.normalize('/' + decoded));
  return file === root || file.startsWith(root + path.sep) ? file : null;
}

export function createStatic(distDir) {
  const root = path.resolve(distDir);
  const index = path.join(root, 'index.html');
  const plain = (res, status, text) => res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8' }).end(text);

  return async function serveStatic(req, res, pathname) {
    if (req.method !== 'GET' && req.method !== 'HEAD') return plain(res, 405, 'Method not allowed');
    const file = safePath(root, pathname);
    if (!file) return plain(res, 400, 'Bad path');
    const ext = path.extname(file).toLowerCase();
    if (file !== root && ext) {
      const headers = {
        'Content-Type': MIME[ext] ?? 'application/octet-stream',
        // Vite puts a content hash in everything under /assets. The rest revalidates by ETag.
        'Cache-Control': pathname.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
      };
      if (!(await sendFile(req, res, file, headers))) plain(res, 404, 'Not found');
      return;
    }
    if (!existsSync(index)) {
      res.writeHead(503, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }).end(NOT_BUILT);
      return;
    }
    await sendFile(req, res, index, { 'Content-Type': MIME['.html'], 'Cache-Control': 'no-cache' });
  };
}
