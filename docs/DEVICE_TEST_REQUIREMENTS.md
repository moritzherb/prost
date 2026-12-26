# Device test requirements: iPhone and Android

What has to be tried on real phones before a feature counts as finished (`docs/FEATURE_READINESS.md`). iPhone and Android are two separate tests with two separate results: a pass on one says nothing about the other.

**Status: no result is recorded, and no staging build for a phone exists yet.** The older store builds are listed in `docs/NATIVE_RELEASE_CHECKS.md`.

Rooms have their own plan with every room game: `docs/PREMIUM_ROOM_TEST_PLAN.md`. Building the app, the widgets and the shortcuts are described step by step in `docs/NATIVE_RELEASE_CHECKS.md`.

## Rules

- A physical phone. A simulator, an emulator, a browser on a computer or a browser on the phone is not a pass.
- A staging build only (`docs/STAGING_SETUP.md`). It talks to `prost-hub-staging` and its links never lead to the public website. It has the same app id as the store version and replaces it, so use test phones.
- Write down the date, phone, system version, build number and result in the table at the end. "Works" without a build number does not count.
- Try each platform once in English and once in German, once in light and once in dark mode.
- A failure goes into the tracker with what was done and what happened. After a fix, repeat that test and the ones next to it on both platforms.

## Phones and accounts

| | iPhone | Android |
| --- | --- | --- |
| Phones | One small and one with the Dynamic Island, on the newest iOS; if possible one on iOS 16.4, the oldest the app supports | One Google Pixel and one Samsung on a current Android; if possible one cheap or older phone |
| How the build gets there | TestFlight, EAS `testflight` build (staging). The phone needs no registration | EAS `preview` build: an APK, opened on the phone |
| Paid account needed | Apple Developer Program | None for the APK. Google Play Console for purchases |
| Purchases | An Apple sandbox tester | A Google licence tester, and the app on a Play test track |
| Advertisements | The staging AdMob unit for iOS and the phone registered as a test device | The same for Android |
| Sign-in | An Apple account with two-factor sign-in, a Google account | A Google account |
| Screen reader | VoiceOver | TalkBack |

At least two iPhones or two Android phones are not required: a room test needs phones of both kinds together anyway.

## Both platforms: run on each, record twice

| # | Test | Expected |
| --- | --- | --- |
| D1 | Install, open, answer the age gate, close the app and open it again | The gate comes once. No white flash, no jump in the splash |
| D2 | Finish one game as a new guest without opening the Hub | The end screen shows the Dice, Home offers to collect them, the balance stays after a restart |
| D3 | Start a game in airplane mode, switch the connection on during the game | A guest is made in the background and the game counts if enough time was left |
| D4 | Play a whole game in airplane mode | It plays normally and a short note says that it did not count |
| D5 | Put the app in the background for 1 and for 20 minutes during a game | The game is still there, clocks behave as the game says |
| D6 | Finish a game, kill the app on the end screen, open it again | The reward still waits and is paid once |
| D7 | Every one-phone game (31): one whole game each | It can be finished, every button can be reached, nothing is cut off, the end screen fits without scrolling |
| D8 | Text fields: crew names, search, party boards, questions, sign-in codes | The keyboard covers nothing that is needed, the page does not zoom or jump, Done closes it |
| D9 | Vibration in games and in Color Alarm; screen stays on during a game | Felt as intended, the screen does not switch off |
| D10 | Share a room, a board, a backup code | The system's share sheet with the right text |
| D11 | Settings, Rate prost | The store page or the system's rating window |
| D12 | Change the app icon, also to an earned one | The home screen shows it after a restart too |
| D13 | Custom background and profile photo, from the library and with the camera; refuse the permission once | Cropping works. After a refusal the app explains the way to the settings |
| D14 | Text size at its largest, and "reduce motion" switched on | Readable, no overlapping buttons, less movement |
| D15 | Screen reader through Home, one game, the reward panel, the paywall and a sign-in | Everything has a name, focus does not get lost behind sheets |
| D16 | One hour of play | No heat, no crash, battery use written down |
| D17 | E-mail account: sign up with the code, set a password, sign out, sign in, forgot password, change the address | The guest's progress is kept, codes arrive (needs the e-mail sender) |
| D18 | The same account on a second phone of the other platform | Games, coins, friends and settings arrive; two phones changing things at once lose nothing |
| D19 | Delete an account with an e-mail address | It is gone on the server, the app starts as a new guest |
| D20 | Buy Premium, No Ads, Dice; cancel; restore; let it run out; refund | As in `docs/PREMIUM_BILLING_SETUP.md`. Dice are paid once |
| D21 | Wheel advertisement: watch it to the end, close it early, lose the connection | Paid once after Google's confirmation. Otherwise the plain reward stays |
| D22 | Shop advertisement three times, then a fourth time; again after midnight UTC | 5 Dice each, no fourth one, three again the next day |
| D23 | Advertisement after a game as a free player, with No Ads and with Premium | Only the free player sees one, never during a game |
| D24 | A challenge across midnight UTC and across the start of a week | The old one closes, the new one starts at zero |
| D25 | Friends between an iPhone and an Android phone | Requests, active now, leaderboard and block on both |
| D26 | Stories between an iPhone and an Android phone: a picture from the library, one just taken, a video from the library and one just filmed, with texts. Refuse the microphone once | Both see the same picture with the texts on the same spots, the video plays on the other kind of phone with sound, the ring turns grey after watching. Without the microphone the app goes on |

D17 to D26 wait for the services and server settings named in `docs/STAGING_SETUP.md`.

## Only iPhone

| # | Test | Expected |
| --- | --- | --- |
| I1 | The build compiles | First time that the Apple and Google sign-in libraries meet a compiler. The widget and the Quick Actions compiled in builds 4 to 6 |
| I2 | Sign in with Apple as a guest, with "Hide My Email" once | The guest becomes the account and keeps its progress |
| I3 | Sign in with the same Apple account on a second iPhone | Same account, the second guest is merged into it |
| I4 | Delete the account: Apple's sheet appears, confirm it. Then look in the iPhone's settings, Sign in with Apple | The account is gone and prost is no longer in Apple's list |
| I5 | The same, but close Apple's sheet; press delete again | The first press deletes nothing. The second deletes the account and tells how to remove prost by hand |
| I6 | The same with an iPhone in airplane mode | A clear message, nothing deleted by halves |
| I7 | Sign in again with Apple after I4 | A new, empty account |
| I8 | Sign in with Google | As I2 |
| I9 | Tracking question and consent form after the age gate, in English and German. Then a new install without an ad unit, and one with Premium or No Ads | Consent first, then Apple's question. Without an ad unit, with Premium or No Ads, Apple's question does not come; refusing both still shows ads that are not personalised |
| I10 | Widget small and medium, light, dark, tinted and clear | `docs/NATIVE_RELEASE_CHECKS.md` |
| I11 | Four Quick Actions, app closed and open, also on a fresh install | The area opens, after the age gate |
| I12 | Swipe back from the edge on every kind of page and during a game | No page is skipped, a game asks before it ends |
| I13 | Dynamic Island, rounded corners and home bar | Nothing important behind them |
| I14 | Hold a finger on cards, buttons and numbers | No magnifier, no text selection |
| I15 | Hidden content after scrolling and after animations | Nothing disappears (an old problem of the iPhone's web view) |
| I16 | Scan a staging room's QR code with the camera app | It offers to open prost and joins the room |
| I17 | "Ask to Buy" with a child account | The purchase waits and arrives after the approval |
| I18 | Party's speed, right after build 8 (PF-1 in `docs/AUDIT.md`). Low Power Mode off, six players, board Classic. Do each part three times: (a) open the setup, wait three seconds, tap "Let's go" and roll at once: the first five seconds; (b) play ten turns; (c) roll and tap the round view button several times while the die is in the air. Once by eye, then once more with the iPhone's screen recording on | By eye: no freeze after "Let's go", the die and the board move smoothly, also in (c). Keep the recordings: pictures that came late are counted in them. The build cannot be opened with Safari's tools (`webviewDebuggingEnabled` is on in developer builds only), and recording is work for the phone too, so the count is an estimate. Write down the iPhone and whether its screen does 60 or 120. Then PF-1 is judged again |

## Only Android

| # | Test | Expected |
| --- | --- | --- |
| N1 | The app starts | The code of Android builds 2 to 5 crashes at the start (`docs/NATIVE_RELEASE_CHECKS.md`). Fixed, and seen in the emulator only |
| N2 | Sign in with Google | The guest becomes the account. Needs the signing key's SHA-1 in the Google client |
| N3 | Delete an account that was made with Apple on an iPhone | Not possible to sign in with Apple here. An Apple account with a password too can be deleted and tells how to remove prost at Apple |
| N4 | Back button and back gesture on every page, in sheets, dialogs, games and on Home | Closes the top layer first, a game asks before it ends, Home leaves the app |
| N5 | Splash from the round icon, and the closing animation back to the home screen | No jump, no stutter. P2-AI2 is decided here |
| N6 | Closing the Hub on a cheap phone | Smooth |
| N7 | All Games: search, Done above the keyboard, the house button, opening a game from the drawer | FX-13 to FX-15 |
| N8 | Status bar and navigation bar in light and dark, with gestures and with three buttons | Readable, no buttons behind them |
| N9 | Hub widget: place it, resize it, tap all four buttons, app closed and open | `docs/NATIVE_RELEASE_CHECKS.md` |
| N10 | Four shortcuts on the app icon, one dragged to the home screen | The area opens, after the age gate |
| N11 | Scan a staging room's QR code with the camera app | Some camera apps do not open addresses like `prost://`. Then typing the code has to work. Write down which |
| N12 | Changing the app icon | Some launchers restart the app or move the icon. Write down what happens |
| N13 | The system's battery saver and an app that was killed in the background | The room or the game comes back as described in the room plan |
| N14 | Another web view version (update "Android System WebView") | Nothing changes |
| N15 | A slow test card in Google Play | The purchase waits and arrives later |

## Results

| Date | Test | Phone, system | Build | Result | Notes |
| --- | --- | --- | --- | --- | --- |
| | | | | not run yet | |
