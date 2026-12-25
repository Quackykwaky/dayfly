# Dayfly design

Source: `app/src/design/`. Import only from `design/index.ts`; it brings the tokens and the font.
See everything: `npx vite app --port 5181 --strictPort`, then `/src/design/gallery.html` (`?view=camera&tone=paper` for the shutter in place).

## Principles
1. **Time is the only colour.** The interface is paper and ink. A hue appears only because something happened at that hour.
2. **The ring is the budget.** No progress bars or percentages. One tick is one second, clockwise from the top.
3. **Camera first.** The shutter is the largest and heaviest thing on its screen. Everything beside it is quiet.
4. **Flat until it floats.** Only sheets, nudges and the segmented thumb cast shadows. No cards in cards, no blur panels, no gradients.
5. **Reward is the only bounce.** `springs.paint` is for a second being kept. Everything else settles without overshoot.

## Tokens (`tokens.css`)
| Group | Names |
|---|---|
| Ground | `--paper --mist --mist-2 --line --line-strong --tick --ink --ink-2 --danger`; over video `--film --on-film --on-film-2 --film-control` |
| Hours | `--tint-{dawn,morning,noon,afternoon,evening,night}`, each with `-ink` (text, 4.5:1 or better on paper and on its soft) and `-soft` (background). `data-tint="noon"` on any element, or `<Screen tint>`, sets `--tint --tint-ink --tint-soft --on-tint` |
| Type | Geist Variable, tabular numbers. `font: var(--text-display / title / heading / body / label / small)` with `letter-spacing: var(--track-display / title / body)` |
| Space | `--s1 --s2 --s3 --s4 --s5 --s6 --s8 --s10 --s12 --s16` = 4 to 64 px; `--gutter`, `--measure` (560 px), `--touch` (44 px) |
| Shape, depth | `--r-s 10, --r-m 14, --r-l 20, --r-xl 28, --r-full`; `--shadow-1`, `--shadow-2` |
| Motion | `--t-fast 120, --t-base 220, --t-slow 420 ms`; `--ease-out`, `--ease-in-out` |
| Safe area | `--safe-t --safe-r --safe-b --safe-l` |

Raw tints are fills, never text on white. In JS and canvas use `TINT`, `TINT_INK`, `TINT_SOFT`.

## Motion
- `springs.snappy` controls, `springs.gentle` sheets and screens, `springs.paint` kept seconds.
- Shutter: disc shrinks for the countdown and the reachable ticks step forward; it takes the colour of the hour while recording and
  turns from circle to stop square at 1 s, the moment stopping is allowed; a tap settles the disc and fills the current tick while the second runs out; on Keep the ticks pop outward one by one.
- Reduced motion: components drop scale, slide and blur. The recording fill stays, because it is information.

## Using the components
- **Shutter**: one per screen, always tappable. Pass `tint` from core's `tintOf(clock.now())`. `tone="film"` over video. Pass `remainingSec` as it was before
  the clip; it counts down by itself. If the camera screen remounts after Keep, pass `paintFrom` (number of ticks filled before) so the new ones spring in.
- **BudgetRing**: preview, review and summary. `paintFrom={0}` paints the whole day, for the finished film only.
- **Button**: one primary per screen. `soft` for the alternative, `ghost` for leaving. Labels are verbs: Keep, Retake, Make the film.
- **IconButton**: always has a label. `film` over video, `soft` beside the paper shutter, `plain` in headers.
- **NudgePill**: one at a time, two short lines at most. Never for errors that need action.
- **Sheet**: one task with one primary button. Do not stack more than two.
- **Countdown**: put it inside the positioned viewfinder. It never takes taps.
- **TextField `code`**: Swarm codes only. It shows capitals but does not change the value; upper-case it in `onChange`.
- **Feedback**: pair `haptic` and `playSound` with the same kind. Play `start` before the recorder starts and `stop` after it ends, or the microphone hears it.

## Logo
Two play triangles are the wings; one tick from the ring is the body. Morning yellow over afternoon blue makes noon green.
Geometry: `logo.svg` (64 grid) and `LOGO_PATHS`. Use it from 24 px up, with clear space of one body length around it. `mono` prints in one ink;
`tone="film"` turns the body white on dark. Do not rotate it, recolour the wings by hour, or put it in a disc.

## Access
Text is 4.5:1 or better, except white on night at 4.2:1, which is for large text only. Controls are at least 44 px. Focus is a two-tone outline.
Layouts hold from 320 px wide; under 500 px of landscape height, move the shutter bar to the right edge.
