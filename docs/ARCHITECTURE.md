# Dayfly: brief, decisions and architecture

**Dayfly** (an old word for the mayfly, the creature that lives its whole winged life in about a day).
Tagline: **Days fly. Keep thirty seconds.**
A day has 86,400 seconds. You keep thirty. The other 86,370 are for living.

## Decisions
| Question | Decision | Why |
|---|---|---|
| Platform | One web codebase (React + TS), installable as a PWA, wrapped in a tiny native Android shell | Testable by the user today on a PC, and on a phone |
| Record gesture | Tap shutter, 3-2-1 countdown (can be turned off), records up to 5 s, tap to stop after 1 s | Hold-to-record shakes and blocks a selfie |
| Budget charge | Measured clip length, charged only on **Keep**. Retakes are free | Budget rewards choosing, not fear |
| Kept clips | Cannot be deleted in the day. At review a clip can be left out; seconds do not come back | Authenticity without trapping accidents |
| End of day | At seal hour (default 21:00) "Your day is ready". Review, then make the film. Unreviewed days auto-seal at 04:00 (or the next time the app opens) | Late nights belong to the day they started in |
| Film | Hard cuts, original sound, small timestamps. No music, filters or editor | Raw is the point |
| Orientation | Matching clips fill the frame. Mismatched clips are shown whole over a blurred copy of themselves | Never crop a friend out |
| Group | Build **B, Hangout mode, called "Swarm"**. Join by 5-letter code or link; everyone gets 15 s; film is chronological, name tags on | One place, one moment: consent and context are obvious. A daily group film needs a social graph, privacy rules and N x 30 s of footage nobody watches |
| Split screen | Rejected | Tiny faces, clashing audio, breaks with mixed orientations and odd group sizes |

## The big design idea: your day paints the only colour
UI is paper white and ink. Colour comes only from time. The shutter is ringed by 30 ticks, one per second. When a clip is kept,
its ticks fill with the colour of the hour it was taken. By night the ring is a portrait of the day.
The timeline celebrates gaps: "3 h 10 min, just lived". Finishing with seconds left is praised, never nagged.

Hour tints: dawn 04-08 `#FF9DB0`, morning 08-11 `#FFC531`, noon 11-14 `#8BD450`, afternoon 14-17 `#2FBFEF`, evening 17-21 `#FF7A45`, night 21-04 `#6B6BF2`.
Paper `#FFFFFF`, mist `#F4F6F5`, line `#E3E7E5`, ink `#101514`, ink-2 `#5C6664`. Type: Geist Variable (tabular numbers on).
Logo: a dayfly whose two large wings are rounded play triangles meeting at the body, translucent so overlaps mix.
Must NOT resemble the reference film "Sundown" (no sun disc, no orange gradient branding, no segmented sun ring logo).

## Voice
Short, warm, dry. Second person. Never guilt, streaks or exclamation marks. "12 of 30 seconds used. Save some for the unexpected."
No em dashes in UI copy.

## Modules and ownership (only edit what you own)
| Path | Owner |
|---|---|
| `app/src/contracts.ts`, `docs/ARCHITECTURE.md`, `package.json`, `android/` | Integrator (main) |
| `app/src/core/`, `tests/unit/core*`, `docs/PRODUCT.md` | Product/UX |
| `app/src/design/`, `docs/DESIGN.md` | UI/Design |
| `app/src/{state,screens,camera}/`, `app/src/main.tsx`, `App.tsx`, `app/index.html`, `app/public/{manifest.webmanifest,sw.js}` | Frontend |
| `server/`, `app/src/net/`, `tests/unit/{server,net}*` | Backend |
| `app/src/video/`, `app/public/samples/`, `tests/video/` | Video |
| `brand/`, `ad/`, `resources/`, `app/public/icons/`, `docs/BRAND.md` | Creative Director |
| `tests/e2e/`, `docs/QA.md` | QA (after integration) |

`npm start` runs `server/index.mjs`: serves `app/dist` and the API on http://localhost:4830, plus HTTPS on 4831 (self-signed) for phones on the LAN.

## Shared working rules
- npm deps are installed already; ask before adding any. All packages at the repo root.
- The machine is short of RAM (about 1 GB free of 16, no GPU). One headless browser at a time per agent, close it, no Android emulator.
  Use playwright-core with `channel: 'chrome'` (real Chrome has H.264 and AAC; bundled Chromium does not).
- Keep commands quick: aim for about a minute per check, split independent checks and run them together where memory allows.
  Never skip a test to save time. Never kill processes you did not start (the user has Chrome open).
- Use your own port: Design 5181, Frontend 5182, Video 5183, Backend 4841+, Creative 5185.
- Stock footage: only clips individually confirmed as "Mixkit Stock Video Free License" are allowed (list in `resources/LICENSES.md`). Never the Sundown film.
