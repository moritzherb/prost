# Native checks: Android shortcuts and widget, iOS widget and Quick Actions

How to build and check the widgets and shortcuts. Everything else that needs a phone, separately for iPhone and Android, is in `docs/DEVICE_TEST_REQUIREMENTS.md`.

As of 2026-12-23. Nothing on this page has a recorded test on a phone.

## Build history

All finished builds at Expo up to iOS 6 used the `production` profile, iOS 7 used `testflight`. The profile of iOS 8 is not recorded here. No `preview` build exists, and no iPhone is registered for one.

| Platform | Builds | Finished | Commit | What they compiled |
|---|---|---|---|---|
| Android | 2, 3, 4, 5 | 2026-12-01 | `770c905` (2 and 3), `d858e9c`, `b148c7d` | The app with ads. Made before the widget, the shortcuts and the purchases existed |
| iOS | 3 | 2026-12-11 | `b148c7d` | The same code. On TestFlight it stayed on the start screen; the cause was fixed after it (pull request #259) |
| iOS | 4, 5, 6 | 2026-12-12 | `b25f5c4`, `ae20652`, `1c7a365` (`main`) | Also the widget, the Quick Actions and the purchases. Compiled and signed for the App Store |
| iOS | 7 | 2026-12-22 | `1799969` | Staging only, also Sign in with Apple and Google. **Crashes at the start** (broken page script, fixed in `bab4d68`); not for testers |
| iOS | 8, version 1.0.0 | 2026-12-23 | `8a435c7` | Staging only, not a production release. The first build from a commit with the fix for iOS 7 and the audit's corrections. EAS build `849d230e-5178-4c6d-b300-6a0a9f7e50fe`. Upload to App Store Connect, processing by Apple and installation on an iPhone are not recorded; not fully tested on an iPhone. Build facts from the owner, not checked at Expo |
| Android | none, on a computer | 2026-12-23 | `bab4d68` plus the audit changes, before they were committed | The first compile of the widget, the shortcuts, Google sign-in and the purchases on Android |

Every native part has now been compiled at least once on each platform.

## Android: what is built

`mobile/plugins/withHubLinks.js` (a local config plugin, no new dependency) adds at `expo prebuild`:

- **Static app shortcuts** (`res/xml/prost_shortcuts.xml`, linked from the main activity and from the launcher entry of every app icon: `expo-alternate-app-icons` gives each icon its own `activity-alias`, and Android reads shortcuts only there): four (Discover, Friends, Game Nights, My Profile), each opening `prost://hub/<area>`.
- **A home-screen widget** `ProstHubWidget` (Kotlin `AppWidgetProvider`, 4×1 cells, min 250dp wide): four buttons, one per shortcut, each opening `prost://hub/<area>`.
- English and German labels.

The deep link reaches the page through `mobile/src/links.ts` (`linkRoute`), held in `App.tsx` until the page is ready, then sent as `{type: 'route', path}`. Unit-tested on both sides (`mobile/src/links.test.ts`, `src/hub/areas.test.ts`).

**Verified on 2026-12-23, in the Android 17 emulator without network:** the release app compiles, starts and survives a cold start by link. The four shortcuts are registered and their links open the right area. The widget is offered in the launcher's list (4×1), can be placed, and "Friends" (app closed) and "Game Nights" (app open) lead to their areas. **Not verified:** a phone, a long press on the icon, resizing the widget, sign-in, purchases, ads.

The first start in the emulator crashed: `decelerationRate="normal"` is a word only iOS understands (`mobile/App.tsx`, test in `mobile/src/app.test.ts`). Android builds 2 to 5 have the same line and the same library versions, so they should crash too; that was not tried.

## Android: build and device test (owner)

Needs an Expo account with access to the project. A `preview` build is an internal APK; it is not published anywhere.

1. From `mobile/`: `npx eas-cli build --platform android --profile preview`
   - The build runs `eas-build-post-install`, which builds the web app into the bundle.
   - **Pass:** the build finishes. A Kotlin or manifest error here means the plugin output must be fixed.
2. Install the APK on an Android phone (Android 8 or newer; open the build page's link on the phone).
3. **Shortcuts:** long-press the prost icon.
   - Expect four shortcuts: Discover, Friends, Game Nights, My Profile (German names on a German phone).
   - Tap each one, with the app closed and again with it open in the background. Each must open that Hub area, past the age gate if it has already been answered.
   - Drag one shortcut to the home screen and tap it.
4. **Widget:** long-press the home screen → Widgets → prost → place the Hub widget.
   - Check that the labels are readable in light and dark mode and that the widget fits 4×1.
   - Tap each button, cold start and warm start; each must open its area.
   - Resize the widget, if the launcher allows it; it must not cut a button off.
5. **Deep links from outside:**
   - Run `adb shell am start -a android.intent.action.VIEW -d "prost://hub/friends"`, and the same for each area and for `achievements`, `pass` and `store`.
   - The same with `prost://join/ABCD` must open the page for joining a room with that code.
   - An unknown path (`prost://hub/nope`) must open the app without an error.
6. **First launch:** tap a shortcut on a fresh install. The age gate must come first, and the Hub area after it.
7. Record each result in `MANUAL_PREMIUM_ACCEPTANCE_TEST_PLAN.md` §5 (cases HUB-W*).

## iOS: what is built

### Widget: official `expo-widgets`

**Compatibility check (before installing).** The Expo SDK 58 docs page for `expo-widgets` (read from the docs source, `expo/expo` → `docs/pages/versions/v58.0.0/sdk/widgets.mdx`, because `docs.expo.dev` is not reachable from here) documents it as an SDK 58 package with no alpha or beta label. `npm view` gives `expo-widgets@58.0.31`, which depends on `@expo/ui ~58.1.0`. It is part of the SDK, so it follows SDK upgrades; `@bacons/apple-targets` (5.0.0, community) is not needed. Installed: `expo-widgets ~58.0.31`, `@expo/ui ~58.1.0` (`mobile/package.json`).

**What it is.** `mobile/widgets/HubWidget.tsx`: a home-screen widget written with `@expo/ui/swift-ui` components and the `'widget'` directive; the `expo-widgets` config plugin (`app.config.ts`) generates the WidgetKit extension target at prebuild.

- **Small:** "prost", "Your Hub", three area tiles; tapping anywhere opens `prost://hub`.
- **Medium:** "prost Hub" and five tiles (Discover, Profile, Friends, Game Nights, Collection), each a `Link` to `prost://hub/<area>`; the rest of the widget opens `prost://hub`.
- Same area colors and SF Symbols as the Hub. The ground follows light/dark. Colors only in full-color mode, so tinted and clear Home Screens stay readable.
- English or German: the app's language setting, else the phone's language (`mobile/src/widgetLang.ts`, unit-tested).
- **No private data**: no name, stats, friends or account. **No network**: the widget has no timeline and fetches nothing. The app writes one snapshot (`updateSnapshot({ lang })`) at launch and when the language setting changes, and only when the language actually changed (`mobile/src/hubWidget.ts`). Nothing else ever needs a refresh.
- Android is untouched: `android: null` for this widget; Android keeps its own widget from `withHubLinks`.

**Identifiers.** Set explicitly in `app.config.ts` from one constant, `IOS_BUNDLE_ID` (env, default `com.moritzherb.prost`), so app, extension and App Group cannot drift apart:

| What | Value | Where it ends up (checked in the scratch prebuild) |
|---|---|---|
| App bundle id | `IOS_BUNDLE_ID` | app target `PRODUCT_BUNDLE_IDENTIFIER` |
| Widget extension bundle id | `<IOS_BUNDLE_ID>.ExpoWidgetsTarget` | extension target `PRODUCT_BUNDLE_IDENTIFIER` |
| App Group | `group.<IOS_BUNDLE_ID>` | `application-groups` in both `prost.entitlements` and `ExpoWidgetsTarget.entitlements`; `ExpoWidgetsAppGroupIdentifier` in both Info.plists |
| EAS extension config | written by the plugin | `extra.eas.build.experimental.ios.appExtensions` (target, bundle id, App Group entitlement), so EAS managed credentials know about the second target |

Before this change the plugin fell back to the same values and printed "using fallback"; its extension-id fallback is built from `ios.bundleIdentifier` without a check, so it could silently become `undefined.ExpoWidgetsTarget`. Prebuild now prints no fallback note. Overriding `IOS_BUNDLE_ID` moves all three together (checked with `IOS_BUNDLE_ID=com.example.x npx expo config`).

**Provisioning (owner, Apple account).** Two App IDs (app and `.ExpoWidgetsTarget`), both with the App Groups capability and the group `group.<IOS_BUNDLE_ID>`, and one provisioning profile per App ID and build type. EAS holds the App IDs and the App Store profiles since 2026-12-12; a `testflight` build uses the same kind, a `preview` build needs its own and a registered iPhone, and `eas build` offers to create them; with manual credentials, create them by hand first. Deployment target: iOS 16.4 (app and extension).

### Quick Actions: own plugin, no dependency

`expo-quick-actions` (6.0.2, not an official SDK package) has no SDK 58 row, so Quick Actions live in `mobile/plugins/withHubLinks.js`, next to the Android shortcuts:

- `UIApplicationShortcutItems` in Info.plist: Discover, Friends, Game Nights, My Profile (the same `AREAS` as the Android shortcuts), SF Symbol icons. Each item's type is its link, `prost://hub/<area>`.
- German titles through `locales.de` in `app.config.ts` (generates `de.lproj/InfoPlist.strings`, keyed by the English title). It also adds the German camera permission text.
- `SceneDelegate.swift` (Expo's SDK 58 template is scene-based) gets a patch at its "Extension point for config plugins" line:
  - **Cold start:** the item arrives before JS listens, so it is passed to the app as the root prop `quickAction`; `App.tsx` treats it like an initial link.
  - **While running:** the app opens its own `prost://` link, which takes the normal URL path (`Linking` `url` event).
  - Other item types fall through to Expo's default handling.
  - The patch is idempotent, and prebuild fails loudly if the template line ever disappears (unit-tested).
- **Signed out / first launch:** links only route inside the page, and the page's age gate wraps every screen, so a Quick Action can never skip it. Hub areas that need an account show their own sign-in state, as for any deep link.

### Verified here

| Check | How | Result |
|---|---|---|
| Static config | `npx expo prebuild --no-install` (iOS + Android) in a scratch copy, not committed | Passed |
| Widget target | Generated `ios/ExpoWidgetsTarget/` (`HubWidget.swift` with `.systemSmall`, `.systemMedium`); the same App Group entitlement on app and extension; explicit ids, no fallback notes | Present |
| Quick Actions | Generated Info.plist items, `de.lproj/InfoPlist.strings` in the Xcode project, patched `SceneDelegate.swift` | Present |
| Android unchanged | Generated shortcuts XML, widget receiver, manifest entries | Present |
| JS bundles | `npm run check` (`expo export` iOS + Android) | Passed |
| Swift compiles | iOS builds 4, 5 and 6 at Expo (Xcode 27.1) | Passed for the widget and the Quick Actions |
| Simulator / device | None | **Not run** |
| EAS build of this branch | None | **Not started** (needs the owner's approval) |

The generated `ios/` and `android/` folders stay out of git (`mobile/.gitignore`); every EAS build runs a fresh prebuild.

## Season sessions in the store app

The store app runs the web app, so verified game sessions (`src/progress/sessions.ts`) need no native code. Two things are native-specific and belong in the device test:
- **Backgrounding:** a game left in the background and killed by the system never sends its finish; it counts as not completed. A finish that failed while offline is sent again with the next game, or the next time the pass, the coins or the rewards load.
- **First game:** a fresh install gets its anonymous account with its first game (`docs/PHASE4_ACCOUNTS.md`, "The automatic guest"). Check on a device: install, play one game past its minimum length without opening the Hub, see the coins on the end screen; then once more starting in airplane mode and switching it off during the game.

Verified here on 2026-12-09: `npm run test:mobile` and `npm run check` (both passed). Not tested on a simulator or a device, and no migration applied to a test project, so a session has never reached a server from a phone.

## iOS: build and device test (owner)

Needs the Expo account, a paid Apple Developer membership and the iPhone itself. The `testflight` profile: `preview` as on Android, but for the store, so no iPhone has to be registered. The staging address and key are fixed in `mobile/eas.json`, and the build stops if anything else is set (`docs/STAGING_SETUP.md`). Not the `development` profile: that app loads its page from a computer and is not checked.

1. From `mobile/`:
   - `npx eas-cli build --platform ios --profile testflight`, without `--auto-submit`. Sign in to Apple when asked and let EAS switch on Sign in with Apple for the app's App ID and renew its store profile. The App IDs, the App Group and the store profiles exist since 2026-12-12. The build number is the next one after the last at Expo (6 on 2026-12-22, so 7).
   - Before the upload: the page inside the finished app holds the staging ref and not production's (`docs/STAGING_SETUP.md`, "Isolation checks").
   - Upload it, after the owner's approval: `npx eas-cli submit --platform ios --id <build id> --what-to-test "STAGING"`. This only puts it on TestFlight. Never submit a staging build for the App Store: it stands in the same list as the release builds.
   - Install it with the TestFlight app. It replaces the version on the phone; delete that one first, which also deletes its players and stats.
   - **Pass:** the build finishes. Look first at the two sign-in libraries: they are new since build 6. An error in our Swift files means the widget or the plugin must be fixed.
2. **Widget:** long-press the Home Screen → + → prost → add Small and Medium.
   - Light, dark, tinted and clear Home Screens: everything readable.
   - Tap Small → Hub. Tap each Medium tile → its area; tap the title → Hub.
   - Switch the app language to Deutsch, return to the Home Screen: the widget shows German.
3. **Quick Actions:** long-press the app icon: four actions with icons, German titles on a German phone.
   - With the app killed: tap each action → app starts → the area opens (after the age gate on a fresh install).
   - With the app in the background: tap each action → the area opens.
4. **Signed out:** sign out, then use a Quick Action and a widget tile: no crash; areas that need an account show their sign-in state.
5. Android: repeat the Android steps above once, to confirm nothing changed there.
