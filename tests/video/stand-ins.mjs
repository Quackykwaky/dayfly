// The sample clips are stock footage that may be used in the app but not handed out as files, so the repository leaves
// them out. This draws a stand-in (moving colour and a soft tone) for every clip that is missing: npm run samples
// Files that exist are never touched.
import { execFile } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import ffmpeg from 'ffmpeg-static';

const run = promisify(execFile);
const at = (f) => fileURLToPath(new URL('../../app/public/' + f, import.meta.url));
const { samples } = JSON.parse(readFileSync(at('samples/manifest.json'), 'utf8'));
const COLOURS = ['FF9DB0', 'FFC533', '86D44A', '35BDEB', '8C7BFF', 'FF7A45'];
let made = 0;
for (const [i, s] of samples.entries()) {
  const size = s.orientation === 'landscape' ? '1280x720' : '720x1280';
  const c = (n) => '0x' + COLOURS[(i + n) % COLOURS.length];
  if (!existsSync(at(s.file))) {
    await run(ffmpeg, ['-v', 'error', '-n',
      '-f', 'lavfi', '-i', `gradients=s=${size}:r=30:d=6:n=3:c0=${c(0)}:c1=${c(1)}:c2=${c(3)}:speed=0.03:seed=${i + 1}`,
      '-f', 'lavfi', '-i', `sine=frequency=${220 + i * 22}:sample_rate=48000:duration=6`,
      '-af', 'volume=0.3', '-c:v', 'libx264', '-preset', 'veryfast', '-b:v', '1500k', '-pix_fmt', 'yuv420p', '-g', '30',
      '-c:a', 'aac', '-ac', '2', '-b:a', '80k', '-movflags', '+faststart', '-shortest', at(s.file)]);
    made++;
  }
  if (!existsSync(at(s.poster))) await run(ffmpeg, ['-v', 'error', '-n', '-ss', '1', '-i', at(s.file), '-frames:v', '1', '-vf', 'scale=360:-2', at(s.poster)]);
}
console.log(`${made} stand-in clips made, ${samples.length - made} already there`);
