# Test ids

`?sim=1` (sandboxed simulated day, database `dayfly-sim`) and `?test=1` (real camera and database `dayfly`, movable clock) expose
`window.__dayfly = { store, clock, swarms }`. Useful calls: `store.get()`, `store.updateSettings({ countdownSec: 0 })`, `clock.set(ms)`,
`clock.advance(ms)`, `swarms.get()`. The recording state is on `.df-shutter[data-state]` (idle, countdown, recording, full).
`Segmented` options are numbered from 0: `format-0` tall, `format-1` square, `format-2` wide.

| Screen (`data-testid`) | Route | Controls and values |
|---|---|---|
| `screen-onboarding` | before onboarding | `onboard-next`, `onboard-name`, `onboard-simulate` |
| `screen-camera` | `#/` | `shutter` (the disc itself, so its box is the disc's), `flip`, `viewfinder`, `nav-today`, `nav-days`, `nav-swarm`, `nav-settings`, `camera-allow`, `camera-retry`, `camera-simulate`, `full-action`, `open-film`, `resume-review`, `reopen-day`, `ready-review`, `autosealed-open`, `card-dismiss` |
| `preview` | over the camera | `preview-video`, `keep`, `retake`, `discard-stay`, `discard-confirm`, `keep-again`, `rescue-save`, `rescue-discard` |
| `screen-today` | `#/today` | `back`, `nav-days`, `remaining`, `timeline`, `timeline-gap`, `clip-N`, `finish-day`, `open-film`, `empty-camera` |
| `clip-viewer` | over today or a swarm | `viewer-close`, `swarm-remove-own` |
| `screen-review` | `#/review/YYYY-MM-DD` | `review-video`, `review-play`, `review-clip-N`, `leave-out` (also puts back), `review-summary`, `make-film`, `end-without-film`, `confirm-make`, `confirm-cancel` |
| `making` | `#/film/...`, `#/swarmfilm/...` | `making-progress`, `film-retry`, `save-clips` |
| `screen-film` | `#/film/YYYY-MM-DD`, `#/swarmfilm/CODE` | `film-video`, `film-play`, `format-0..2`, `convert-progress`, `film-save`, `film-share`, `film-remake`, `film-delete`, `delete-confirm`, `delete-cancel` |
| `screen-days` | `#/days` | `day-YYYY-MM-DD`, `swarmfilm-CODE` |
| `screen-settings` | `#/settings` | `set-name`, `set-budget-0..3`, `set-countdown-0..1`, `set-seal-0..5` (18 to 23), `set-timestamps`, `set-nudges`, `set-haptics`, `set-sounds`, `set-sim`, `sim-reset`, `set-server` |
| `screen-swarm` | `#/swarm`, `#/s/CODE` | `swarm-create`, `swarm-join`, `swarm-title`, `swarm-name`, `swarm-create-go`, `swarm-code`, `swarm-join-go`, `swarm-error`, `swarm-CODE` |
| `screen-hangout` | `#/hangout/CODE` | `swarm-link`, `swarm-remaining`, `swarm-invite`, `swarm-add`, `members`, `swarm-timeline`, `swarm-clip`, `upload`, `upload-retry`, `upload-save`, `upload-drop`, `swarm-record`, `swarm-demo`, `swarm-end`, `swarm-end-confirm`, `swarm-end-cancel`, `swarm-leave`, `swarm-leave-confirm`, `swarm-leave-cancel`, `swarm-film`, `invite-code`, `invite-link`, `invite-copy`, `invite-share` |
| `screen-swarmcam` | `#/swarmcam/CODE` | camera controls above, `swarmcam-close`, `swarmcam-back` |
| `sim-bar` | `?sim=1`, every screen | `sim-time`, `sim-next`, `sim-hour`, `sim-evening`, `sim-tomorrow` |
| anywhere | | `nudge`, `toast`, `storage-retry` |
