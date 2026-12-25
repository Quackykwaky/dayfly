# Dayfly launch film: "Thirty"

28 s, 1920x1080, 30 fps, 112.5 bpm (one beat is exactly 16 frames). `timeline.json` is the only clock: picture, music cues and sound effects all read it.

## Idea
A second is a tick. A day is a field of 86,400 of them, racing past. All fall away but thirty. Those thirty are followed through the whole film without ever leaving: they are the budget, the shutter, the windows each moment opens through, the frames of the film, and at the end, the wings. Nothing is coloured until it is lived.

White, silent space for time that passes. Full, noisy life for time that is kept.

| Bar | Beats | Time | Picture | Words | Sound |
|---|---|---|---|---|---|
| 1 | 0-4 | 0:00 | One tick. Then a field of them to the horizon, and we start to move | 86,400 seconds a day. | One tick, glassy arpeggio under a closed filter |
| 2 | 4-8 | 0:02 | The field drops. Thirty snap into a row, breathe, curl into a ring | Keep thirty. | Riser, snap on beat 5 |
| 2-3 | 6.6-11 | 0:03 | The phone rises to meet the ring: it was the shutter. A tap, then 3, 2, 1 over coffee | | Three rising blips |
| 3-4 | 11-16 | 0:06 | Three seconds recorded. "Keep this one?" Tap. The clip flies home and three ticks turn dawn pink. The phone falls away; the ticks stay | | Shutter, tap, three bells, tom fill |
| 5 | 16-19.5 | 0:08 | The drop. Time streaks past, the clock rolls, 09:04. Four ticks open as windows on a dog | 3 to 7 of 30 | Full groove, lead hook |
| 5-6 | 19.5-22.5 | 0:10 | 12:38, the app close up: selfie in the viewfinder, budget filling green, one tick per half beat | 12 of 30 | Bells on the painted ticks |
| 6-8 | 22.5-32 | 0:12 | 14:20 skate, 16:05 pool, 17:48 dancing home, 19:31 the bus, 22:47 the party | to 30 of 30 | Whoosh, shutter, bells in the chord |
| 9 | 32-36 | 0:17 | Breath. The full row curls into the day's ring. "Your day is ready." The timeline scrolls past its gaps | The other 86,370 are for living. | Drums out, pads and hook |
| 10 | 36-40 | 0:19 | The button gives up its thirty ticks. They widen into frames and slide shut one at a time. We dive into the first | Thursday / 30 seconds | Eight snaps climbing, build, a gap of silence |
| 11 | 40-44 | 0:21 | The film. Eight hard cuts, small time, no effects | | The lift |
| 12 | 44-46 | 0:23 | The last frame splits into thirty slats, which shrink, scatter and fly into two fans | | Wing flutter over the borrowed minor chord |
| 12-13 | 46-52.5 | 0:24 | The fans become wings. One flap. The name slides out from behind them | dayfly / Days fly. Keep thirty seconds. | Home chord, shimmer, one last tick |

## Rules
- Hour colours only on seconds that were kept, or as the faint light of the hour.
- Text on screen is never a feature claim. Four lines, plus a two-word caption on the strip.
- Cuts land on beats. Fast moves get real shutter blur (averaged sub-frames).
- No sun, no gradient branding, no glass, no lens flare.

## What is real on the phone
The app's own interface, recorded from the running app on its simulated camera. The film changes three things: the footage inside the viewfinder is laid in again at natural speed, waiting is shortened (each countdown second lasts one beat), and the clip flying to the thumbnail, the touch marks, the status bar and the system notification are drawn by the film engine.

## Making it
1. `node ad/prepare.mjs` extracts the footage. With the app running on port 4830, `node ad/capture/camera.mjs` and `node ad/capture/today.mjs` film the real app into `ad/screens/`.
2. `python ad/audio/music.py`, `python ad/audio/sfx.py`, `python ad/audio/mix.py`; `python ad/audio/check.py` draws the spectrogram and prints band balance.
3. `node ad/render.mjs --stills 0,96,400` for single frames, `--draft` for half size, no flag for the final. `--keep` continues after a stop.
