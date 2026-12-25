// Self-signed certificate for phones on the same network. Browsers only allow the camera on HTTPS.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const DAY = 86_400_000;

/** IPv4 addresses of this machine on the network, most likely one first. */
export function lanIPs() {
  const virtual = /vethernet|virtual|vmware|vbox|wsl|docker|hyper-v|tailscale|loopback|bluetooth/i;
  return Object.entries(os.networkInterfaces())
    .flatMap(([name, list]) => (list ?? []).map((a) => ({ ...a, name })))
    .filter((a) => a.family === 'IPv4' && !a.internal && !a.address.startsWith('169.254.'))
    .sort((a, b) => virtual.test(a.name) - virtual.test(b.name))
    .map((a) => a.address);
}

/** Reuses the saved certificate while it is valid and covers every current address. */
export async function getCertificate(dataDir) {
  const file = path.join(dataDir, 'certificate.json');
  const ips = lanIPs();
  let saved = null;
  try { saved = JSON.parse(readFileSync(file, 'utf8')); } catch { /* first run */ }
  if (saved?.key && saved.cert && saved.expires > Date.now() + 7 * DAY && ips.every((ip) => saved.ips.includes(ip))) return saved;

  const { generate } = (await import('selfsigned')).default;
  // Keep addresses seen before, so moving between home and work does not make a new certificate every time.
  const known = [...new Set([...ips, ...(saved?.ips ?? [])])].slice(0, 12);
  const expires = Date.now() + 390 * DAY;
  const pems = await generate([{ name: 'commonName', value: 'Dayfly on this network' }], {
    keyType: 'ec', algorithm: 'sha256', notBeforeDate: new Date(Date.now() - DAY), notAfterDate: new Date(expires),
    extensions: [
      { name: 'basicConstraints', cA: false },
      { name: 'keyUsage', digitalSignature: true, critical: true },
      { name: 'extKeyUsage', serverAuth: true },
      {
        name: 'subjectAltName',
        altNames: [
          { type: 2, value: 'localhost' }, { type: 7, ip: '127.0.0.1' }, { type: 7, ip: '::1' },
          ...known.map((ip) => ({ type: 7, ip })),
        ],
      },
    ],
  });
  const made = { key: pems.private, cert: pems.cert, ips: known, expires };
  mkdirSync(dataDir, { recursive: true });
  writeFileSync(file, JSON.stringify(made), { mode: 0o600 });
  return made;
}
