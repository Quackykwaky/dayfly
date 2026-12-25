# Dayfly: product

**Days fly. Keep thirty seconds.** A day has 86,400 seconds. You keep thirty. The rest are for living.

## Who it is for
People roughly 16 to 35 who like having memories but not the job of making them. They film a concert and never watch it, or they post less than they used to because posting became work. These are design assumptions; nobody has been interviewed yet.

**Promise:** a few seconds here and there, then one honest film each night, with no editing.

**What we want to be true:** Dayfly is open for a minute or two a day. Finishing with seconds unspent is a good outcome. We do not optimise time in app.

## Rules of the game
| Rule | Why |
|---|---|
| 30 seconds a day, clips of 1 to 5 whole seconds | Scarcity makes each clip a choice, and the film stays watchable |
| One tick is one second. Tap stop and the clip runs to the end of the second it is in, so 2.3 becomes 3 | Used plus left is always the whole day. No fractions to explain |
| Only kept clips cost seconds. Retakes are free | The budget rewards choosing. It never punishes trying |
| A kept clip stays for the day | No curating while the day is still happening |
| At review a clip can be left out, but its seconds do not return | Accidents have an exit; re-filming the day does not |
| Under one second left counts as full | It is too short to use, so the ring closes |
| The day runs 04:00 to 04:00 | A late night belongs to the day it began in |

## Journeys
1. **First run.** Three short screens, name, camera permission, camera. If the camera is refused or missing, a simulated day is offered.
2. **A moment.** Open to camera, tap, 3-2-1, record up to 5 s, tap stop and the current second runs out, preview, Keep or Retake. The ring takes the colour of the hour and one line of context appears. Phone goes away.
3. **Checking in.** The timeline shows clips and the gaps between them: "3 h 10 min, just lived".
4. **The evening.** At 21:00 (adjustable) "Your day is ready". Last look, leave out accidents, make the film, watch, save or share.
5. **The forgotten evening.** The day closes at 04:00, or the next time the app opens after that.
6. **A hangout.** Start a swarm, share the code or QR, everyone adds clips from their own 15 seconds, the host ends it, each person gets the film.

## Screen map
```
Onboarding (3) > Permission > CAMERA (home)
                                |- Preview: Keep / Retake
                                |- Timeline: today, past days > Film
                                |- Review > Making > Film: play, shape, save, share
                                |- Swarm: start / join > lobby and camera > ended > Film
                                |- Settings
```
Camera is home. Everything else is one step away and returns to it.

## Priorities
| In the MVP | Later | Never |
|---|---|---|
| Camera, countdown, preview, keep, retake | Real push notifications at seal time | Likes, followers, public feed |
| Budget ring and contextual lines | Home screen widget with the ring | Streaks or guilt |
| Timeline, review, film | Week, month and year films | Filters, music, an editor |
| 9:16, 1:1, 16:9 export | Encrypted backup and device transfer | Importing from the camera roll |
| Auto-seal at 04:00 | Lock screen capture | Buying more seconds |
| Swarm | Daily film shared with one or two close friends | AI that picks your best moments |
| Simulated day for trying it out | Native camera shell on iOS | |

In the MVP, contextual lines appear inside the app. They are not system notifications.

## Group feature decision
| | A. Daily group compilation | B. Hangout mode |
|---|---|---|
| Context | People in different places on unrelated days | One place, one event, one story |
| Setup | Accounts, a friend graph, invitations, daily membership | A code or a link |
| Privacy | Whole days shared by default; needs per-clip choices | Everyone present knows what is being filmed and for whom |
| Length | 6 people x 30 s = 3 minutes, every day | 15 s each, 2 minutes at most with 8 people, once |
| If someone does nothing | The daily film feels broken | Nobody notices |
| Reliability | Needs everyone uploaded by a nightly deadline | Clips upload as they happen; the host ends it |

**We build B and call it Swarm** (mayflies gather in swarms, for one evening). It works for two strangers at a table in under a minute, and it needs no social network. It has its own seconds, so joining never costs you your own day.

**Playback: chronological, with name tags.**

| | Chronological | Split screen |
|---|---|---|
| Phone screen | Every clip gets all of it | Four people means four small tiles |
| Sound | One voice at a time | Overlapping audio, or someone is muted |
| Mixed orientation | Whole clip over its own blurred copy | Heavy cropping or black bars |
| Group size | Any | Good at 2 or 4, awkward at 3, 5 and 7 |
| Uneven clips | Irrelevant | Tiles freeze or go blank |
| Story | The evening as it happened | Unrelated moments at once |

Split screen is worth revisiting only for two people filming the same instant.

**What would change our minds:** if people start a swarm with the same friends most days, that is the evidence for building A.

## What to learn first
- Do people come back to watch the film the next morning?
- Does "kept stays kept" feel freeing or stressful? If stressful, a 10 second undo is the first thing to try.
- Is 30 the right number? Compare how often people change it, and in which direction.
