# Dayfly for iOS

A native Swift app (iOS 16.4 or newer), the twin of `android/`. It shares the screens and the film maker with Android and
uses iOS itself for the camera permission, haptics, Photos, the share sheet and the evening reminder.

**Status: written on Windows and never compiled or run.** Apple's tools exist only for macOS.

## Run it in the iPhone Simulator
**On a Mac:** `npm ci && npm run samples && npm run build && npm run ios:sync`, open `ios/Dayfly.xcodeproj` in Xcode 16 or newer, pick an iPhone, press Run.
The simulator has no camera: choose "Try a simulated day", or switch on the `-sim` launch argument in the scheme.

**Without a Mac:** push this folder to a GitHub repository. `.github/workflows/ios.yml` builds the app on a Mac in the cloud,
taps through a simulated day in an iPhone Simulator and stores screenshots and a recording on the `ios-results` branch.

## On a real iPhone
In Xcode choose your team under Signing. A free Apple ID works for your own phone; TestFlight and the App Store need the paid Apple Developer Program.
