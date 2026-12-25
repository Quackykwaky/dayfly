// Rebuilds the simulated-day clips from licensed Mixkit sources: node tests/video/make-samples.mjs <rawDir> [name...]
// None of the sources has sound, so every ambience below is synthesised.
import { execFile } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { promisify } from 'node:util';
import path from 'node:path';
import ffmpeg from 'ffmpeg-static';
const run = promisify(execFile);
const out = path.resolve(import.meta.dirname, '../../app/public/samples'), [raw, ...only] = process.argv.slice(2);

const noise = (color, chain, a = 0.5) => `anoisesrc=color=${color}:amplitude=${a}:sample_rate=48000:seed=7,${chain}`;
const water = noise('pink', 'highpass=f=500,lowpass=f=5000,tremolo=f=7:d=0.4,volume=0.9');
const birds = noise('pink', 'lowpass=f=900,volume=0.25') +
  "[n];aevalsrc='0.05*sin(2*PI*(3200+500*sin(2*PI*9*t))*t)*pow(max(0,sin(2*PI*0.7*t)),12)':s=48000[b];[n][b]amix=2:normalize=0";
const road = noise('brown', 'lowpass=f=700,tremolo=f=0.4:d=0.4,volume=0.8');
const murmur = noise('pink', 'bandpass=f=450:w=500,tremolo=f=3.7:d=0.6,tremolo=f=1.3:d=0.4,volume=22');
const waves = noise('pink', 'lowpass=f=2200,tremolo=f=0.22:d=0.8,volume=0.6');
const beat = (hz) => `aevalsrc='0.22*sin(2*PI*50*mod(t,0.5)+6*(1-exp(-mod(t,0.5)*30)))*exp(-mod(t,0.5)*9)+0.05*sin(2*PI*${hz}*t)*(0.4+0.6*mod(t*4,1))':s=48000,lowpass=f=900[m];` +
  noise('pink', 'bandpass=f=700:w=700,volume=0.5') + '[r];[m][r]amix=2:normalize=0';
const fire = noise('brown', 'lowpass=f=500,volume=0.5') +
  "[n];aevalsrc='0.25*(random(0)*2-1)*gt(random(1),0.9994)':s=48000,lowpass=f=6000[c];[n][c]amix=2:normalize=0";

// name, mixkit id, start, crop centre x (null = landscape; [from,to] pans), title, h, m, facing, sound
const clips = [
  ['coffee', 236, 2, 600, 'First coffee', 7, 10, 'environment', water],
  ['morning', 41181, 0, 750, 'Morning light', 7, 45, 'user', murmur],
  ['dog', 1552, 2, 585, 'Good dog', 8, 30, 'environment', birds],
  ['cyclist', 41878, 4, null, 'Riding in', 9, 15, 'environment', road],
  ['headphones', 4823, 3, 660, 'One good song', 10, 20, 'environment', birds],
  ['cafe', 43247, 0, 520, 'Long lunch', 11, 30, 'environment', murmur],
  ['cafe-selfie', 43249, 2, 740, 'Us, again', 11, 50, 'user', murmur],
  ['park-ride', 191, 0, 797, 'The long way round', 13, 10, 'environment', birds],
  ['skater', 34388, 7, 345, 'Second try', 14, 40, 'environment', road],
  ['pool', 52497, 0, null, 'In we go', 15, 50, 'environment', water],
  ['hug', 4709, 2, [810, 740], 'Everyone at once', 17, 5, 'environment', murmur],
  ['beach', 1013, 10, null, 'Walking home', 18, 50, 'environment', waves],
  ['bus', 42583, 5, null, 'Last bus out', 19, 40, 'environment', road],
  ['dancing', 4640, 4, 560, 'Living room floor', 20, 30, 'user', beat(110)],
  ['party', 46874, 3, 560, 'Too loud to talk', 21, 30, 'environment', beat(82)],
  ['campfire', 42754, 0.4, [1077, 930], 'By the fire', 22, 30, 'environment', fire],
];
const DUR = 6;
const make = async ([name, id, at, cx, , , , , sound], i) => {
  const file = path.join(out, `${name}.mp4`);
  const x = Array.isArray(cx) ? `(${cx[0]}+(${cx[1] - cx[0]})*t/${DUR})` : cx;
  const vf = cx == null ? 'scale=1280:720' : `crop=406:720:x='max(0,min(874,${x}-203))':y=0,scale=720:1280:flags=lanczos`;
  // the mixed sample rates and channel counts are deliberate: phones differ too
  const rate = i % 4 === 3 ? ['-ar', '44100', '-ac', '1'] : ['-ar', '48000', '-ac', '2'];
  await run(ffmpeg, ['-v', 'error', '-y', '-ss', at, '-i', path.join(raw, `${id}.mp4`), '-filter_complex',
    `[0:v]${vf}${name === 'beach' ? ',eq=gamma=1.3:saturation=1.2' : ''},setsar=1,fps=30,format=yuv420p[v];${sound},afade=t=in:d=0.08,atrim=0:${DUR}[a]`,
    '-map', '[v]', '-map', '[a]', '-t', DUR, '-c:v', 'libx264', '-preset', 'slow', '-crf', '24', '-maxrate', '1600k', '-bufsize', '2400k',
    '-g', '30', '-c:a', 'aac', '-b:a', '80k', ...rate, '-movflags', '+faststart', '-map_metadata', '-1', file].map(String));
  await run(ffmpeg, ['-v', 'error', '-y', '-ss', '1.5', '-i', file, '-frames:v', '1', '-vf', "scale='if(gt(iw,ih),640,360)':-2", '-q:v', '4', '-update', '1', path.join(out, `${name}.jpg`)]);
};
const todo = clips.map((c, i) => [c, i]).filter(([c]) => !only.length || only.includes(c[0]));
for (let i = 0; i < todo.length; i += 4) await Promise.all(todo.slice(i, i + 4).map(([c, j]) => make(c, j)));
writeFileSync(path.join(out, 'manifest.json'), JSON.stringify({ samples: clips.map(([id, , , cx, title, hour, minute, facing]) => ({
  id, file: `samples/${id}.mp4`, poster: `samples/${id}.jpg`, title, hour, minute, facing,
  orientation: cx == null ? 'landscape' : 'portrait', durationMs: DUR * 1000 })) }, null, 1));
