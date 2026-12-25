// Extracts the footage in ad/footage to JPEG sequences in ad/frames/src. Run once: node ad/prepare.mjs
import { spawnSync } from 'node:child_process'; import fs from 'node:fs'; import ff from 'ffmpeg-static'; import { fileURLToPath } from 'node:url';
const dir = fileURLToPath(new URL('.', import.meta.url)).replaceAll('\\', '/');
const grade = { 236: 'eq=gamma=1.28:saturation=1.08', 4640: 'eq=gamma=1.2:saturation=1.05', 43249: 'eq=gamma=1.1:saturation=1.05', 34388: 'eq=gamma=1.14', 42583: 'eq=gamma=1.12', 1552: 'eq=gamma=1.1:saturation=1.08', 52497: 'eq=gamma=1.08:saturation=1.08', 4823: 'eq=gamma=1.0:contrast=1.06:saturation=1.05' };
for (const [id, g] of Object.entries(grade)) {
  const out = `${dir}frames/src/${id}`; fs.mkdirSync(out, { recursive: true });
  spawnSync(ff, ['-v', 'error', '-y', '-t', '9', '-i', `${dir}footage/${id}.mp4`, '-vf', `fps=30,scale=1920:1080:flags=lanczos,unsharp=7:7:0.7:5:5:0.2,unsharp=3:3:0.4,${g},noise=c0s=7:c0f=t+u`, '-q:v', '3', `${out}/%04d.jpg`], { stdio: 'inherit' });
}
