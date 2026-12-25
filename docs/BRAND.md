# Dayfly brand

## The name
A dayfly is the old word for a mayfly, the creature that gets its wings and lives its whole winged life in about a day. It does not save the day for later. It flies.
The word also says what days do. One word, two plain syllables, a noun and a sentence at once.

**Tagline:** Days fly. Keep thirty seconds.
**The arithmetic:** A day has 86,400 seconds. You keep thirty. The other 86,370 are for living.

## The idea
Your day paints the only colour. The product is white paper and ink until you live something worth keeping, then the second you kept takes the colour of the hour you kept it in. Thirty ticks are the whole brand: the budget, the shutter, the film, and in the launch film, the wings.

## Logo
Two play buttons for wings, one tick for a body. Morning yellow and afternoon blue overlap at the body and make noon green: two parts of a day, held together by a second.

| File | Use |
|---|---|
| `brand/logo.svg` | The mark, colour |
| `brand/logo-mono.svg` | One ink, uses `currentColor` |
| `brand/wordmark.svg` | The name, outlined, no font needed |
| `brand/lockup.svg` | Mark and name together |
| `brand/icon-master.svg` | Square icon master, 1024 |
| `app/public/icons/`, `brand/android/` | Exported PNGs. The maskable icon keeps the mark inside the 80 % safe circle |

Rules
- Clear space: one body length on all sides. Smallest size: 24 px for the mark (the app icon has its own exports), 80 px wide for the lockup.
- On paper use colour. On dark, keep the wings and turn the body white. On a photograph, use mono in white.
- The app icon is always the colour mark on white. No gradients, outlines, shadows, disc or dark tile.
- Do not rotate, recolour by time of day, or separate the wings. The wings may move only in motion work, and only from the body.
- The geometry has one source, `app/src/design/logo.svg`. `node brand/build.mjs` stops with an error if it drifts, then re-exports everything.

## Colour
Paper `#FFFFFF`, mist `#F4F6F5`, line `#E3E7E5`, ink `#101514`, second ink `#5C6664`.

| Hour | Colour |
|---|---|
| Dawn 04 to 08 | `#FF9DB0` |
| Morning 08 to 11 | `#FFC531` |
| Noon 11 to 14 | `#8BD450` |
| Afternoon 14 to 17 | `#2FBFEF` |
| Evening 17 to 21 | `#FF7A45` |
| Night 21 to 04 | `#6B6BF2` |

Hour colours mean time and nothing else. Never decoration, never status, never a blend. If nothing was captured, there is no colour.

## Type
Geist Variable for everything. Semibold (600), tightly tracked, for names and headlines; regular for reading. Tabular figures always on: the numbers are the product. Sentence case.

## Voice
Short, warm, dry. Second person. It notices, it does not nag.

| Say | Not |
|---|---|
| 12 of 30 seconds used. Save some for the unexpected. | You're running out of time! |
| 3 h 10 min, just lived. | You haven't recorded in 3 hours. |
| Two seconds left over. Good day. | You missed 2 seconds. |

No guilt, streaks, exclamation marks or em dashes.

## Motion and sound
Things arrive with a little weight and settle once. Fast moves blur, still moments are truly still. Sound is small and physical: a tick, a shutter, a soft bell for each second kept, tuned to E major with the music.

## Do not look like
A sun, a sunset, an orange gradient or a segmented ring as a logo. The ring of ticks is an interface, not the mark.
