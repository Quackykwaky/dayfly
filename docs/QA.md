# Dayfly QA

24 December 2026. Windows 11, Node 22, desktop Chrome (headless) with Chrome's fake camera. No GPU, about 1 GB of free memory.

    npm run build
    npm run test:e2e                      every group, one browser at a time
    node tests/e2e/run.mjs day swarm      only these
    npx vitest run --root .               unit tests
    npx tsc -p app --noEmit               types

The runner starts its own server on a free port with its own data folder, so a running Dayfly is not disturbed. Films and
screenshots stay in `%TEMP%/dayfly-e2e/<group>`. `E2E_DIST` tests another build folder. Any failed check gives a non-zero exit.
The real webcam is never opened: every launch goes through `launch()` in `tests/e2e/lib.mjs`, which sets the fake device flags.

## Results, final build
| Group | Checks | Failed | Time |
|---|---|---|---|
| day | 37 | 0 | 75 s |
| formats | 27 | 0 | 22 s |
| live | 27 | 0 | 22 s |
| lifecycle | 11 | 0 | 25 s |
| seal | 17 | 0 | 36 s |
| swarm | 92 | 0 | 59 s |
| swarmedge | 21 | 0 | 60 s |
| layout | 72 | 0 | 51 s |
| layoutwide | 54 | 0 | 40 s |
| access | 82 | 0 | 18 s |
| offline | 5 | 0 | 12 s |
| chaos | 30 | 0 | 38 s |
| unit tests (vitest) | 100 | 0 | 4 s |
| types (tsc) | | 0 | |

In the full run one check in `seal` failed because the test compared the wrong day's numbers. The test was corrected and the
group run again on the same build; the figures above are from that second run. The app was not changed in between.

## What each group proves
| Group | Covers |
|---|---|
| day | Onboarding, 3-2-1 seen and cancelled, stop at 5 s, early stop, free retake, one charge under a double click, a day filled to exactly 30 s with a shortened last clip, no way to delete a kept clip, leave out and put back, film, saved file checked with ffprobe and compared picture by picture with the clips |
| formats | Square and wide files: codec, size, length, pictures looked at. Changing shape twice while one is being made |
| live | The live camera path: flip, mirroring, camera released on other screens. Denied, missing and busy (stubbed) and recovery. Countdown off, budget of 15 and 60 from the next day, times off |
| lifecycle | Reload with a clip waiting and while recording, background, full disk, archive, deleting a day |
| seal | A film that fails (failure injected into the encoder and the recorder), a second failure, saving the clips, retry, going on with the day. Unreadable clips. Reload while the film is made. 04:00, and a clip from 03:59 |
| swarm | Three people in three browser contexts, each with a camera of one colour. Code and link, link before onboarding, offline clip that survives a reload and then sends itself. All three films: every clip, right order, right name |
| swarmedge | 15 s each, simulated friends, wrong code, full swarm, leaving and returning, host ends while a guest records, joining after the end |
| layout, layoutwide | 18 screens at 7 sizes: nothing sideways, no covered or overlapping controls, targets of at least 44 px. Screenshots reviewed by eye |
| access | Keyboard only from onboarding to film, visible focus at every stop, focus kept in sheets and given back, reduced motion |
| offline | Installed app opens, films and makes a film without a connection. Refused service worker |
| chaos | Hammering the shutter, back and Escape at bad moments, leaving for Swarm while recording, two tabs with one second left, nonsense addresses |

Almost every Keep in these tests (those through the `keep` helper) also checks that "Uses n seconds", the number on the shutter and the painted ticks agree.

## Bugs found and fixed
| Severity | Bug | Fix |
|---|---|---|
| High | A swarm clip waiting for an answer, whose swarm was no longer on the device, left a blank screen that a reload did not clear | `screens/Swarm.tsx`: the clip is shown and can be saved or discarded |
| High | When the host ended the swarm, a guest who was recording lost the clip without a reason | `camera/CaptureStage.tsx`, `camera/useCapture.ts`: the recording finishes, then says the swarm has ended and offers to save it. `screens/Preview.tsx`: right title |
| High | Fractions of a second: "Uses 4 seconds" could leave 25 (reported by the coordinator) | One tick is one second. `core/budget.ts`, `core/day.ts`, `camera/useCapture.ts`, `state/swarm.ts`, `design/Shutter.tsx`. Older clips with fractions count every second they touch |
| Medium | Escape or back while a clip was being saved threw it away | `camera/CaptureStage.tsx` |
| Medium | Two tabs overwrote each other's settings | `state/store.ts`: writes merge with what is stored, tabs tell each other |
| Medium | Offline, parts that load on demand (sheet dragging, fonts not yet used) were missing | `public/sw.js` follows the names inside the built files |
| Low | Yesterday's line could still show after 04:00 ("15 seconds" on a day of 60) | `state/store.ts` |
| Low | Focus was lost after closing a sheet with a text field | `design/overlays.tsx` |
| Low | On a desktop, opening a sheet with a text field scrolled the phone frame | `screens/app.css` |
| Low | Phone on its side: the thumbnail touched the ring, and Last look opened scrolled down | `screens/app.css`, `screens/Review.tsx` |
| Low | Focus box around "Keep this one?", simulator buttons of 40 px, one huge column of past days at 320 px, swarm code past the margin at 320 px | `screens/app.css` |
| Low | A refused service worker put a warning in the console | `main.tsx` |

## Behaviour worth knowing
- A tap on stop in the first second is not ignored. It is remembered, and the clip ends at exactly one second.
- If the app goes to the background or the phone is turned while recording, the clip keeps what was filmed, counted to the nearest second.
- Chrome itself may still print "An unknown error occurred when fetching the script" when an embedded browser refuses a service
  worker. The registration address is right and the refusal is caught, but a page cannot silence the browser's own line. It was not reproduced here.

## Known limitations
- The film is made on the device: about 14 to 19 s for a 25 s film on this machine. A phone may be slower.
- After a reload while a film is being made, the work starts again from Last look.
- The line after a kept clip covers part of the ring if Today is opened within its few seconds on screen.
- On a 320 px screen an invite link can break in the middle of the code. The code itself is shown large above it.
- A swarm lives 48 hours on the server. Someone who never opens the app in that time has no film.
- The server believes the clip length it is told, within the size limit.

## Not tested
- Real phones, real cameras and microphones, and the Android shell. Safari, iOS, Firefox, Samsung Internet.
- A real front and back camera. The fake device has one picture; the test reports the side that was asked for.
- Real camera refusals. They were produced by a stub that raises the browser's error names.
- A disk that is really full. The storage error was injected.
- Backgrounding by the operating system. The page was told it was hidden.
- Turning a phone while recording, haptics, how anything sounds, the share sheet, the QR code with a real camera, HTTPS on the local network.
- Screen readers (names and focus were checked, not the spoken result), long sessions, battery, heat.
- The real-time film engine from inside the app. `tests/video/run.mjs realtime` covers it; the video code did not change in this round, so those tests were not run again.

## Android app on a virtual phone (Android 17, 24 December 2026)
Driven with real taps through adb (`tests/android/`).

| Journey | Result |
|---|---|
| First launch, keyboard, camera and microphone permission, reminder permission after the first kept clip | Pass |
| Recording from the phone's own (emulated) camera, preview, keep, clip survives a phone restart | Pass |
| Simulated day: 4 clips of 5 s, budget 30 to 10 | Pass |
| Review, 1080x1920 film of 20.0 s, saved to the gallery once, Android share sheet, back button | Pass |

Found and fixed here: the first APK could not open its own files; the camera did not start after permission was granted;
bundled videos broke when looping; late encoders cost a second per clip; the film fell back to 720p.

Not tested: a physical Android phone, the reminder actually appearing in the evening, Swarm inside the Android app, and the iOS app, which has never been compiled.
