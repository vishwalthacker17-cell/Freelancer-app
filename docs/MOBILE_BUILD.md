# Mobile builds (Android, iOS)

Prompt 34, 2026-11-25. **No Android or iOS app build has been produced, and none has been run on a device.** The shared code compiles into Android and iOS JavaScript bundles. Everything after that is blocked by the missing build toolchain and accounts listed below.

## 1. What was checked

| Check | Result |
|---|---|
| `npx expo export --platform android --platform ios` (SDK 58.0.26, RN 0.88.1) | PASS: Hermes bytecode bundles `android/entry-….hbc` and `ios/entry-….hbc`, about 4.1 MB each (Prompt 33) |
| Bundles contain no server secret | PASS |
| Same routes on all platforms (one Expo Router app) | PASS by construction; phone layout checked on web at 375×812 with touch emulation (PLATFORM_SUPPORT_MATRIX) |
| Native-only modules in use | `expo-secure-store` (session storage), `expo-document-picker` (CV, portfolio, files), `expo-crypto`, `react-native-safe-area-context`, scheme `freelancerapp` for deep links |
| Push notifications | **Not enabled**: no `expo-notifications`, no push credentials; notifications are in-app only |

## 2. Why no build exists (blockers)

| Need | Status here |
|---|---|
| EAS configuration (`eas.json`, `expo.extra.eas.projectId`) | **None** in the repository. Creating it links an Expo account and project: needs team approval and an account owner. No project id is invented here. |
| Expo account / `eas-cli` | Not installed or logged in |
| Android package name (`expo.android.package`) | **Not set.** The team must choose it (for example a reverse-domain they control). It is permanent for store listings. |
| iOS bundle identifier (`expo.ios.bundleIdentifier`) | **Not set**, same as above |
| Local Android build (`npx expo run:android` or Gradle) | Android SDK not installed; Java present is 1.8, while RN 0.88 builds need JDK 17+ |
| iOS build | Needs macOS with Xcode (this machine is Windows) **or** EAS Build in the cloud. Installing on a real iPhone needs an **Apple Developer Program** membership (paid, yearly) for ad-hoc/TestFlight signing. |
| Signing credentials | None; must never be committed. Use EAS-managed credentials or the team's secure store. |

## 3. Recommended path (after approval)

### Fastest device check (no build): Expo Go

Only if Expo Go supports SDK 58 on the team's phones and every native module used is included in Expo Go (all listed above are). Steps:
- Run `npx expo start` on a laptop on the same network.
- Point `.env.local` at a Supabase URL the phone can reach. The local mock at `127.0.0.1` is **not** reachable from a phone; use the laptop's LAN IP for the mock (http is allowed only for a local stack), or the staging project.
- Scan the QR code.

This is a test path, not a distributable build.

### Android preview build (APK for the team's phones)

1. Team decides `expo.android.package`; the account owner runs `npm i -g eas-cli`, `eas login`, `eas init` (adds the project id to `app.json`; that id is not a secret).
2. Add `eas.json` (proposed; **not created yet**):
   ```json
   {
     "cli": { "appVersionSource": "local" },
     "build": {
       "development": { "developmentClient": true, "distribution": "internal" },
       "preview": { "distribution": "internal", "android": { "buildType": "apk" } },
       "production": {}
     }
   }
   ```
   The `development` profile also needs `expo-dev-client` installed (a dependency change for the team to approve).
3. Build-time variables for the profile: set `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` as EAS environment variables for the preview environment (publishable values only). Never put secrets there.
4. `eas build --platform android --profile preview`. EAS generates and stores the keystore; do not download it into the repository.
5. Install the APK from the build page (QR code) on test phones; record the build id in RELEASE_CHECKLIST §9.

### iOS

- With an Apple Developer account: set `expo.ios.bundleIdentifier`, then `eas device:create` (register test iPhones) and `eas build --platform ios --profile preview` (ad hoc), or a production build to TestFlight.
- Without one: iOS is **not available** for the demo. Use web on the iPhone's browser and the Android build. Do not claim iOS support.

## 4. On-device checks to run once a build exists

| Area | What to verify |
|---|---|
| Session persistence | Sign in, kill the app, reopen: still signed in (SecureStore); sign out clears it |
| Deep links | `freelancerapp://` reset/verify links open "Choose a new password" / sign-in; add `freelancerapp://**` to the Supabase redirect allow-list |
| File picker | CV (PDF/DOC/DOCX ≤ 5 MB), portfolio image/PDF, project files; wrong type and oversize rejected |
| Downloads | Signed links open in the system viewer/browser |
| Safe areas | Notch and gesture bar do not cover the header, bottom tabs or bottom sheets; landscape on tablets |
| Keyboard | Fields stay visible above the keyboard; Next/Done order |
| Back gesture | Android back closes sheets and dialogs before leaving the screen |
| Accessibility | TalkBack/VoiceOver labels, font scaling, reduced motion |
| Push | Not applicable (not enabled) |

## 5. Status

| Platform | Status |
|---|---|
| Android | **Blocked**: bundle compiles; no APK/AAB, no device run |
| iOS | **Blocked**: bundle compiles; no Apple account, macOS or EAS project; no device run |
