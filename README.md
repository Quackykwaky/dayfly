# Dayfly

**Days fly. Keep thirty seconds.**

A day has 86,400 seconds. You keep thirty, in clips of 1 to 5 seconds. In the evening they become one raw film of your day.

## The apps
Dayfly is an Android app and an iOS app. They share one set of screens and one film maker, inside a native app for each system.

### Android, simulated on this PC
Double-click **`simulate-android.cmd`**. A virtual phone opens with Dayfly installed. Tap **Try a simulated day** to play with sample
footage and a clock you control, or **Next** to use the virtual phone's own (cartoon) camera. Films you save appear in its Photos app.

### Android, on a phone
Copy `deliverables/Dayfly.apk` to the phone and install it (Android 10 or newer; allow installs from this source).

### iOS
See [ios/README.md](ios/README.md). Apple's simulator runs only on macOS, so it needs a Mac or the included cloud build.

### Swarm server and browser preview
`start-dayfly.cmd` (or `npm start`) runs the server that Swarm needs, and a quick browser preview at http://localhost:4830/?sim=1.

### Swarm (hangout mode)
Create a swarm, share the code or QR, and everyone gets 15 seconds. When the host ends it, every phone makes the same film.
To try it alone, use two browser windows (one private) or **Invite simulated friends**.
In the Android app, first set the server address in Settings to `http://<PC address>:4830`.

## What is real and what is simulated
| Real | Simulated or not there yet |
|---|---|
| Camera, microphone, countdown, recording, preview, retake, keep | "Simulated day" swaps the camera for licensed stock clips and the clock for buttons. The recording path is the same |
| Budget rules, 04:00 day boundary, automatic closing of the day | Sound on the sample clips is synthesised, because the stock clips are silent |
| Film making on the device (H.264 + AAC), 9:16, 1:1 and 16:9 | "Simulated friends" in Swarm are scripted by the server |
| Swarm server: codes, live updates, uploads, limits | Swarm runs on your own PC. There is no public cloud service, no account recovery, no moderation |
| Evening reminder in the apps | Web version: messages appear only while it is open. Browsers cannot wake a closed page at a set time |

## Develop
| Command | Does |
|---|---|
| `npm run dev` | Vite dev server on 5173 (run `npm start` too for Swarm) |
| `npm run build` | Builds `app/dist` |
| `npm test` | Unit and server tests |
| `npm run test:e2e` | Full journeys in headless Chrome |
| `node tests/video/run.mjs` | Recording and film tests |
| `bash android/build.sh` | Builds the APK (Git Bash, Android SDK) |
| `npm run ios:sync` | Copies the built app into the Xcode project |
| `npm run android:test` | Drives the app on a running virtual phone (needs a `DEBUG=1` build, see `android/build.sh`) |
| `node ad/render.mjs` | Renders the launch film |

## Documents
[Architecture and decisions](docs/ARCHITECTURE.md) · [Product](docs/PRODUCT.md) · [Design](docs/DESIGN.md) · [Brand](docs/BRAND.md) · [QA](docs/QA.md) · [Server](server/README.md) · [Licences](resources/LICENSES.md) · [Storyboard](ad/STORYBOARD.md)
