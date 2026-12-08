# Native checks: Android shortcuts and widget, iOS widget options

As of 2026-12-08. Nothing here has been run on a phone. No dependency has been installed for iOS widgets.

## Android: what is built

`mobile/plugins/withHubLinks.js` (a local config plugin, no new dependency) adds at `expo prebuild`:

- **Static app shortcuts** (`res/xml/prost_shortcuts.xml`, linked from the launcher activity): one per Hub area, each opening `prost://hub/<area>`.
- **A home-screen widget** `ProstHubWidget` (Kotlin `AppWidgetProvider`, 4×1 cells, min 250dp wide): a button per Hub area, each opening `prost://hub/<area>`.
- English and German labels.

The deep link reaches the page through `mobile/src/links.ts` (`linkRoute`), held in `App.tsx` until the page is ready, then sent as `{type: 'route', path}`. Unit-tested on both sides (`mobile/src/links.test.ts`, `src/hub/areas.test.ts`).

**Verified here:** `expo prebuild` generates the files and manifest entries. **Not verified:** that the Kotlin compiles (no Android SDK in this environment), and anything on a device.

## Android: build and device test (owner)

Needs an Expo account with access to the project. A `preview` build is an internal APK; it is not published anywhere.

1. From `mobile/`: `npx eas-cli build --platform android --profile preview`
   - The build runs `eas-build-post-install`, which builds the web app into the bundle.
   - **Pass:** the build finishes. A Kotlin or manifest error here means the plugin output must be fixed.
2. Install the APK on an Android phone (Android 8 or newer; open the build page's link on the phone).
3. **Shortcuts:** long-press the prost! icon.
   - Expect five shortcuts: Discover, My Profile, Friends, Game Nights, Collection & Studio (German names on a German phone).
   - Tap each one, with the app closed and again with it open in the background. Each must open that Hub area, past the age gate if it has already been answered.
   - Drag one shortcut to the home screen and tap it.
4. **Widget:** long-press the home screen → Widgets → prost! → place the Hub widget.
   - Check that the labels are readable in light and dark mode and that the widget fits 4×1.
   - Tap each button, cold start and warm start; each must open its area.
   - Resize the widget, if the launcher allows it; it must not cut a button off.
5. **Deep links from outside:**
   - Run `adb shell am start -a android.intent.action.VIEW -d "prost://hub/friends"`, and the same for each area and for `achievements`, `pass` and `store`.
   - An unknown path (`prost://hub/nope`) must open the app without an error.
6. **First launch:** tap a shortcut on a fresh install. The age gate must come first, and the Hub area after it.
7. Record each result in `MANUAL_PREMIUM_ACCEPTANCE_TEST_PLAN.md` §5 (cases HUB-W*).

## iOS: what is missing

Neither home-screen Quick Actions nor a widget exist on iOS. Deep links (`prost://hub/<area>`) do work on iOS: they use the same code as on Android.

- A **widget** needs a WidgetKit app-extension target (Swift/SwiftUI, its own bundle id, signing, and usually an App Group). Expo's prebuild does not create extension targets by itself.
- **Quick Actions** need no extension, but iOS delivers them to the app delegate, so they need native handling. This is a config-plugin change, not a new target.

## iOS: options compared

Sources read on 2026-12-08:
- the README of `EvanBacon/expo-apple-targets` (`@bacons/apple-targets`);
- the README of `EvanBacon/expo-quick-actions`.

The official Expo docs (`docs.expo.dev`) could not be reached from this environment, so it is **unverified** whether an official Expo widgets package exists for SDK 58. Check that first.

| | A. `@bacons/apple-targets` | B. Own config plugin adding the target | C. Commit the `ios/` folder (bare) | D. Official Expo widgets package, if there is one |
|---|---|---|---|---|
| What it is | Config plugin; widget Swift code lives in `targets/<name>/` with an `expo-target.config.js`; prebuild links it into the Xcode project | Our own plugin edits the `.pbxproj` through `@expo/config-plugins` (`withXcodeProject`) | Run prebuild once, then edit in Xcode and commit `ios/` | Unknown here (docs unreachable) |
| New dependency | Yes, one dev dependency (needs approval) | None | None | Yes |
| Stated requirements | "at least CocoaPods 1.16.2 (ruby 3.2.0), Xcode 16 (macOS 15 Sequoia), and Expo SDK +53". **SDK 58 is not mentioned.** | Xcode only | Xcode only | Unknown |
| Maturity | Community package by an Expo team member. No "experimental" label. The author has "only tested this end-to-end with my Pillar Valley Widget". EAS signing is "theoretically handled entirely by EAS Build". | All ours: pbxproj editing is fragile and poorly documented | Standard Xcode | Unknown |
| Build complexity | Low: prebuild and EAS as today, plus an App Group in `app.config.ts` | High: target, build phases, signing, entitlements and Info.plist written by hand in a plugin | Medium: every Expo upgrade means redoing native changes by hand, and CNG is lost for iOS | Unknown |
| Data to the widget | Built in: `ExtensionStorage` (App Group `UserDefaults`) and `reloadWidget()` | Write it ourselves | Write it ourselves | Unknown |
| Update effort | Bump the package with each SDK; risk that it lags behind a new SDK | Re-test the plugin with every SDK and Xcode | Highest | Follows the SDK |
| App Store | A widget extension is normal. It needs its own bundle id (`<app id>.widget`) and a provisioning profile, which EAS can create. It changes nothing in the privacy forms as long as it only shows static links. | Same | Same | Same |

**Quick Actions:** `expo-quick-actions` ("This is not an official Expo SDK package") has static actions through its config plugin (`iosActions`) and a JS hook. Its table lists Expo 57 → 6.1.0 and has **no SDK 58 row**. The alternative is a few lines in our own `withHubLinks` plugin: `UIApplicationShortcutItems` in Info.plist, plus an app-delegate subscriber that turns the action into `prost://hub/<area>`. That adds no dependency, but it is native code that also needs a device test.

## Recommendation (needs your approval before anything is installed)

1. **First**, check on `docs.expo.dev` whether Expo SDK 58 has an official widgets package. If it does, and it is at least beta and supports a plain static-link widget, prefer it (option D): it follows the SDK.
2. **Otherwise, option A (`@bacons/apple-targets`)** for the widget:
   - least of our own native glue;
   - keeps CNG and EAS as they are;
   - a static 5-button widget needs no data sharing, so the riskiest parts (App Groups, `ExtensionStorage`) can be left out at first.
   - Condition: install the version that names SDK 58 support, and do a test EAS build before relying on it.
   - Fallback if it lags behind SDK 58: option B, limited to a static widget.
3. **Quick Actions:** add them to our own `withHubLinks` plugin (no dependency), the same way as the Android shortcuts. Use `expo-quick-actions` only if it lists SDK 58 and the own-plugin route turns out to be fragile.
4. Do not use option C: it gives up CNG for iOS for one widget.

Nothing is installed until you approve. Each step then needs an EAS iOS build and a device test, like the Android steps above.
