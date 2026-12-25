# Audit of the whole app, December 2026

State: branch `claude/gallant-volta-mdhzp5`, commit `bab4d68`, plus the changes of this audit, which you approved and which were committed on 2026-12-23. **They are in no build and not in production.** On staging only two server functions are new (decision 3). **Not committed, on this Mac only:** the proposed migration with its rollback, its tests and its lines in the migration plan (decision 2). Finished on 2026-12-23, corrected the same day: Party's speed, two server defects, decisions 7, 8 and 20, the totals and the readiness; then five changes in behaviour (section P8), three open issues (section Q) and the counting of the faulty test.

## A. Summary

**NO-GO for build 8 until GitHub's checks are green on the audit's commits** (condition 1 in section T, pull request 268). The other four conditions are settled. After that, the answer can become GO for a build that only you try first. The app is not ready for the store.

- **173 findings: 172 defects** (2 critical, 19 high, 79 medium, 72 low) **and one faulty test.** Of the defects, 1 was fixed before the audit, 159 are corrected in the commits of 2026-12-23, 4 are corrected there and live on staging since the same day (two server functions), 5 are corrected on this Mac only and stay active on the server until you approve the migration, and 3 are not corrected. The faulty test is corrected in the commits too (table in section P).
- **Three open issues** come on top (OP-1 to OP-3, section Q). None blocks build 8, two should be settled before the store release.
- **Build 7:** the cause is proven on the real build, and the fix removes it. It is on GitHub, but in no build yet (section B).
- **Android would have crashed as well.** I started the Android app for the first time ever, in Google's emulator. It ended right after the start, every time. It runs now.
- **All 49 games** were played through by tests, and all 24 room games also with four phones as browser windows. No game was played on a real phone.
- **Rooms** had the most serious everyday faults: in simulated evenings with lost connections and restarts, everybody was back in only one of five. After the fixes it was all of 52, with one open doubt (section H).
- **Speed: the 60 FPS baseline is not fully met.** Party (PF-1) was worked on after the audit: while it is played on it now holds 60 (before: 54 to 59), but its first five seconds reach 57 to 60 (before: 44 to 49), not 60 every time. PF-1 stays partly unresolved; you accepted the rest on 2026-12-23 as a known minor limitation, for build 8 only. Scrolling and 27 of 31 games on one phone hold 59 to 60, measured on this Mac. **Nothing is measured on a phone, and nothing is verified at 120** (section O).
- **Largest gap:** real phones, the real stores, and sign-in with Apple and Google (section R).

Words for how something was tested: **Passed** (the real code ran and a test checks it), **Simulated only** (real code, but stand-ins for server, phone or store), **Browser** (real Chrome or WebKit on this Mac), **Emulator** (real Android system without a real phone), **Blocked** (something outside is missing), **Not tested**.

## B. Build 7: reproduction and root cause

**The crash is reproduced and the cause is proven, independently of the earlier diagnosis.**

- **Reproduced:** I unpacked the real build 7 and took the page out of its iPhone bundle. Node and JavaScriptCore, the script engine of the iPhone, both refuse it at the same spot as on your screenshot: `Decimal integer literals with a leading zero`. The script contains seven broken pieces of the form `void 06ac2…`.
- **Root cause:** Vite writes a placeholder for every script loaded later. A newer Vite adds a 32-character code to it. Our own step that packs everything into one file ran too early and replaced only the first half, so `void 0` and the leftover code ran together. A phone stops at a script it can't read, before anything of the app starts.
- **The fix (`bab4d68`) removes the cause, not the symptom:** the packing step now runs after Vite has replaced its own placeholders. In addition, the build stops if the finished script can't be read.
- **Checked again now:** the final page contains no placeholder and no broken piece. Both scripts in it can be read. It starts in WebKit on this Mac, which is the engine family of the iPhone, but not an iPhone.
- **Why the tests missed it:** they searched for the old placeholder's name only. The test now reads the whole script. On the old code it fails.

## C. What the app consists of

| Part | Size | Where |
|---|---|---|
| Games | 49: 31 on one phone, 24 in a room, 6 of them both ways | `src/games/` |
| Screens | 14 addresses (section F) and about 40 sheets and dialogs | `src/screens/`, `src/hub/`, `src/home/` |
| Rooms | Two kinds of line (MQTT, Supabase Realtime), sealed messages, host keeps the game | `src/net/` |
| Accounts and sync | Guest, e-mail code, password, username, Apple, Google, backup code, account sync | `src/net/account*.ts`, `backupSync.ts`, `cloud.ts` |
| Economy | Dice Coins, wheel, shop, challenges, achievements, Season Pass, ad rewards | `src/economy/`, `src/progress/`, `supabase/` |
| Premium | Paywall, presets, challenges of your own, planner, long-term statistics | `src/premium/` |
| Server | 53 tables and views, 40 migrations plus 1 new local one, 4 Edge Functions | `supabase/` |
| Store app | One WebView with the whole page inside, 38 kinds of messages between page and app, widget, shortcuts, purchases, ads, sign-in | `mobile/` |
| Languages | English and German, 37 German word lists | `src/i18n/` |

## D. All 49 games

**How they were tested.** "Played" means the game's real screens in a stand-in page without a browser, tapped through to the end. "Simulated" means complete games in the rules code alone. "Browser" means real Chrome windows as phones, joined over a real local message server. No game was played on a phone.

**Functionally tested: 49 of 49.** For every game the source files, the rules in both languages, the end, the reward report and damaged saved values were looked at. Rendering was read for all and measured for the games with one phone (section O).

| Game (`id`) | Players tried | Simulated games | Played | Room | Defects | Gap |
|---|---|---|---|---|---|---|
| 5000 (`five-thousand`) | 2 to 20, teams | 856 | 8 | browser, 4 | G1-3, G1-4 | |
| Max und Moritz (`maexchen`) | 2 to 20 | 1,032 | 8 | none | G1-2, G1-6 | |
| Pigs (`schweinerei`) | 2 to 20 | 1,412 | 3 | none | G1-9 | throwing with a finger |
| Dice Roulette (`dice-roulette`) | 2 to 20 | 498 | 6 | none | G1-1, G1-5, G1-8, G1-11, G1-14 | |
| Sevens Out (`sevens-out`) | 2 to 5 | 192 | 8 | none | none | |
| Double Trouble (`double-trouble`) | 2 to 10 | 52 | 2 | none | G1-7 | few games |
| Luck of the Irish (`luck-of-the-irish`) | 2 to 20 | 2,635 rounds | 6 | none | none | |
| Titanic (`titanic`) | 2 to 20 | 11,882 | 6 | none | G1-5, G1-10, G1-11 | |
| Pizza Box (`pizza-box`) | 2 to 10 | 205 | 4 | none | G1-12, G1-13 | flicking with a finger |
| Kings Cup (`kings-cup`) | 2, 5, 20 | in the screen | yes | none | G2-10 | |
| Klatschen (`klatschen`) | 2, 5, 20 | 2,000 decks | yes | none | none | |
| Horse Race (`horse-race`) | 2, 5, 20 | 36,000 | yes | none | G2-1 | |
| Who Drinks (`who-drinks`) | 2, 5, 20 | in the screen | 123 spins | none | G2-5, G2-14 | |
| Princess Treatment (`princess-treatment`) | 3, 6, 20 | in the screen | yes | none | G2-2, G2-8, G2-12 | |
| 10/10, but (`ten-but`) | 3, 6, 20 | in the screen | yes | none | G2-2, G2-8, G2-12 | |
| Party (`party`) | 2, 4, 5, 20 | 864 | yes | none | G2-3, G2-7, G2-8, G2-13, G1-14, PF-1 (reduced, open) | board picture replaced in the test |
| Number Flip (`number-flip`) | 1 to 20 | 1,650 | yes | none | G2-7, G2-9, G2-14, G1-14 | crew change |
| Mega Tic Tac Toe (`mega-ttt`) | 2 | 9,000 | yes | none | G2-6 | |
| Beat the Deck (`beat-the-deck`) | 1 | 5,400 | yes | none | G2-4, G2-8, G2-11 | |
| Accordion (`accordion`) | 1 | 900 | yes | none | none | |
| Spin the Bottle (`spin-bottle`) | 1, 6 | 40,000 spins | yes | none | none | crew change |
| Pub Quiz (`pub-quiz`) | 1 to 10 | 20 room quizzes | 5,754 taps | browser, 4 | G3-2, G3-11 to 13, G3-19, G3-20, G3-28 | wording of about 950 German questions |
| Quiz Board (`quiz-board`) | 1 to 12 | 240 | 5,754 taps | browser, 4 | G3-14, G3-21, G3-22 | |
| Geography Bee (`geo-bee`) | 1 to 12 | 117, all 13 modes | 4,602 taps | browser, 4 | G3-15, G3-22, G3-29, G3-30 | moving the real map |
| Trash (`trash`) | 2 | 1,350 | 7,198 taps | browser, 4 | G3-6, G3-26 | dragging |
| Bus Driver (`bus-driver`) | 2 to 20 | 900 | 2,662 taps | browser, 4 | G3-3 to 5, G3-16 to 18 | all parts in one evening |
| Ready Steady Go (`ready-steady-go`) | 3 to 20 | 900 | 2,539 taps | none | none | |
| War (`war`) | 2 | 1,500 | 5,566 taps | none | G3-6 | |
| Pairs (`pairs`) | 1, 2 | 320 | 8 whole games | none | G3-6, G3-27 | |
| 20 Words or Less (`twenty-words`) | 2 | 4,000 | 3,485 taps | none | G3-6, G3-8 to 10, G3-25 | |
| Reverse Charades (`reverse-charades`) | 6 to 10 | 1,500 | 7,017 taps | none | G3-1, G3-7, G3-23, G3-24 | |
| Hosn runter (`hose-runter`) | 2, 5, 8 | 1,109 | yes | browser, 4 | G4-7, G4-8 | |
| Speed (`speed`) | 2 | 1,201 | yes | browser, 4 | G4-1, G4-2, G4-6, G4-12 | |
| Palace (`palace`) | 2, 3, 5 | 807 | yes | browser, 4 | G4-8, G4-11 | |
| President (`president`) | 3, 4, 6 | 2,011 | yes | browser, 4 | G4-13 | |
| Arschloch (`arschloch`) | 2, 4, 8 | 1,239 | yes | browser, 4 | G4-8 | |
| Rat Screw (`rat-screw`) | 2, 4, 8 | 1,315 | yes | browser, 4 | G4-3, G4-4, G4-16 | |
| Color Clash (`color-clash`) | 2, 5, 10 | 1,716 | yes | browser, 4 | G4-5, G4-9, G4-14, G4-15 | |
| F*ck the Dealer (`fuck-the-dealer`) | 2, 4, 9 | 2,182 | yes | browser, 4 | G4-6 | |
| Spellbound (`spellbound`) | 3, 4, 6 | 1,161 | yes | browser, 4 | G4-10, G4-15 | |
| 4er (`vierer`) | 4 | 200 | yes | browser, 4 | G5-1, G5-4, G5-7 | dragging |
| Cross Out (`cross-out`) | 2 to 12 | 400 | yes | browser, 4 | G5-2, G5-3, G5-7 | drawing: in the browser it was only opened, 3 taps |
| King's Corner (`kings-corner`) | 2, 3, 4 | 300 | yes | browser, 4 | none | |
| Elevens (`elevens`) | 2 to 5 | 400 | yes | browser, 4 | none | |
| 21 (`twenty-one`) | 3, 5, 7 | 300 | yes | browser, 4 | none | |
| Gin (`gin`) | 2, 4, 6 | 300 | yes | browser, 4 | none | |
| Six Stack (`six-stack`) | 2 | 300 | yes | browser, 4 | G5-5 | |
| Spoons (`spoons`) | 5, 7, 10 | 240 | yes | browser, 4 | none | |
| Kemp's (`kemps`) | 4 | 40 | yes | browser, 4 | G5-5, G5-6 | few games |

**Rewards.** For every game the report to the server was checked: counted once per game, the right winner, nobody on a tie or in teams. President and F*ck the Dealer report no winner and Arschloch only a loser, as the documents say. Number Flip counts every round and Horse Race every race of a championship as a game (your decision, section T).

## E. Features: what was really tested

Words used: **Passed** (the real code ran and a test asserts it), **Simulated only** (real code against stand-ins for server, phone or store), **Browser** (real Chrome or WebKit on this Mac), **Emulator** (real Android system, no real phone), **Not tested**, **Blocked** (can't be tested yet, something outside is missing). No function stands at **Failed** any more. The speed target is not met (section O).

| Feature | Status | What that proves, and what it doesn't |
|---|---|---|
| Start-up of the app page | Browser, Passed | WebKit and Chrome start it. No iPhone |
| All 49 games | Passed, Simulated | Section D |
| Rooms | Simulated only, Browser (own message server) | Real servers: Not tested |
| Accounts, merge, sync, backup | Simulated only; the sign-in library is the real one | Real server: Not tested. Mails with a code: Blocked, staging has no mail sender |
| Apple and Google sign-in | Simulated only | On a phone: Google Not tested, Apple **Blocked** (not set up on staging) |
| Coins, wheel, shop, achievements | Passed on a real local PostgreSQL | Not on staging in this audit |
| Challenges, ads, Season 1 | Passed locally, switched off | Stay off, as you decided |
| Purchases, Premium | Simulated only | Real purchase: **Blocked**, no store key yet. Nothing can be bought in a test build |
| Friends, groups, stories, game nights | Database rules Passed; screens mostly read | Not with two real accounts |
| Widget, Quick Actions, links | iOS: Simulated only, build 7's files read. Android: Emulator | Never tapped on an iPhone |
| Android shell, back button, shortcuts | Emulator | The first start of an Android version ever; it found N13, N14 and U22 |
| Shot-o-Clock | Passed | Also as a guest in a room |
| Privacy, deletion | Passed locally | Legal texts still have placeholders |

## F. Screens and ways through the app

Every address was opened on the final page in German and English, light and dark, at 320 and 393 px: 492 page views, no script error, no empty page, no page wider than the phone, no button without a name for screen readers. In the Android app: 66 addresses and 31 games, no error either.

| Address | Screen | Result |
|---|---|---|
| `/` | Home, iPhone and Android look | corrected here: U2, U4, U14 |
| `/games` | All games | corrected here: U8, U13 |
| `/games/:id` | Game page | corrected here: U8 |
| `/play/:id` | Game on one phone | 31 of 31 open without an error |
| `/online/:id` | Game in a room | 24 of 24 open without an error |
| `/players` | Crew | nothing found |
| `/profile` | Profile | corrected here: U3, U8, U19 |
| `/settings` | Settings | corrected here: U8, A3, A13 to A15 |
| `/hub` and ten areas | Hub: nights, friends, discover, collection, achievements, pass, store, coins, shop, profile (since December 2026 discover and shop open the store) | corrected here: U6, U7, U10 |
| `/room`, `/join/CODE` | Room, join link | corrected here: R4, R17, U8 |
| unknown address | Home, list or Hub | works |
| before the age question | Age question for every address | works |

Open sheets, alerts, the search, folders and the pass panel now share one list. Escape and the Android back button close the top one only.

## G. Accounts and sign-in

19 defects, four of them high (section P3). All corrected, in no build yet. Open: a restored backup while sync is on (OP-1, section Q).

| Way | How tested | Result |
|---|---|---|
| Guest from the first game, two tabs at once | Passed | works |
| New account by e-mail code | Passed | A2 corrected here |
| Sign-in with a guest's data, merge | Simulated, cut off at each of 7 steps | 150 of 150 coins arrive every time; A3 corrected here |
| Password, forgotten password | Passed on screen | A13 corrected here |
| Apple, Google | Simulated with made-up tokens | N4, A17 corrected here; **not used on a phone yet** |
| Sign out, two accounts one after another | Passed, Simulated | A10, A12 corrected here; nothing of the first reaches the second |
| Two phones, one account | Simulated | A4 to A7, A9 corrected here |
| Offline, expired or damaged sign-in | Passed with the real library | A11 corrected here |
| Delete account, "Delete my data" | Passed | A8, A10, A15 corrected here |
| Backup code | Passed; a wrong, old or used code only read | A16, U1 corrected here |
| Staging app and store app on one phone | Simulated | A1 corrected here |
| Changing the e-mail address | doesn't exist | decision, section T |

## H. Rooms and multiplayer

20 defects, six of them high (section P2). All corrected, in no build yet.

- **Faults on purpose:** 52 simulated evenings with 3 to 8 phones: offline, restart, sleep, network change, server restart, the host too. After the fixes every room was complete again after 0 to 22 seconds, and no move was lost or made twice. Before them, only one of five trial evenings had everybody back.
- **A long evening:** 8 phones, ten games, ten reconnects: nothing grows, nothing keeps running after leaving.
- **Data use:** a quiet minute with 8 phones and photos took 3.7 MB, now 14 kB.
- **Cheating:** forged, repeated, cut-off and 2 MB messages, a guest posing as another or as the host: refused.
- **Hidden cards:** searched in every view that was sent; no phone gets another player's cards.
- **In real Chrome windows** over a real local message server: all 24 room games with four phones each on the final page, 2,263 taps by a script: no error, nobody thrown out, everyone back in the lobby after every game.
- **Open:** one of the fault runs, on the overloaded computer, once left three guests out for over 120 s. It never came back in repeats, so it is not proven to be fixed.
- **Not tested:** the real Supabase and MQTT servers, real phones, mobile networks.

## I. Economy, dice, ads, purchases, subscriptions

- **Every approved value was compared with the database after all 41 migrations, and all match `docs/PHASE5_ECONOMY.md`:** 5, 10 and 15 Dice Coins per game, first game of the day 5, the wheel (×2 50 %, ×3 30 %, ×5 20 %), three ads a day at 5, tasks at 15 and 50, achievements, packages of 500, 1,500, 4,000 and 10,000. **I changed none.** For two games it changes how often a game counts, and so how often it can pay (section P8, no. 1).
- **The wheel over 30,000 spins:** ×2 50.4 %, ×3 29.4 %, ×5 20.1 %.
- **Random runs of up to 1,200 steps** with merges, refunds, ads, shop and deletions: every wallet equals its ledger, none is negative, nothing is paid twice.
- **Forged wins** (alone, two players, half of four, outsiders, late votes): no win paid.
- **Ads, challenges and Season 1 are off** and stayed off. For ads there is a high defect in the server function (AD-1), corrected and live on staging since 2026-12-23. Before ads start, the setting `ADMOB_SSV_UNITS` must hold your ad units, otherwise no reward pays.
- **Purchases:** repeated, refunded, partly spent, sandbox, wrong account: right after DB-1 and DB-6. Not tested with the real stores.

## J. Database, security, simultaneous access

- **Rights:** every table and function was tried without sign-in and as a player: refused everywhere except the intended ones.
- **Races on a real PostgreSQL 16:** 180 of 180 checks.
- **Rehearsal of the production migration on PostgreSQL 17:** 32 of 32 checks, all 41 migrations.
- **Rollbacks:** 33 of 41 migrations have one, and each restores the empty database exactly. With players in it, three refuse on purpose once their records exist.
- **Do the tests notice a broken rule?** I broke nine guarantees one at a time. Six were noticed at once; three only by the two tests I added.
- **Security defects:** private room key in backups (R7), forged states in Pub Quiz (G3-2), foreign ad rewards (AD-1). All corrected, in no build yet; AD-1 is also live on staging since 2026-12-23. The old backups of R7 are still to be cleaned (decision 4).
- **New migration `20270111000000`:** proposed, tested, applied nowhere.
- **Open:** DB-7 and DB-8, both low, are confirmed and not corrected (section P7).

## K. iOS and Android

| Point | iOS | Android |
|---|---|---|
| App starts | Build 7: crashes (section B). The fixed page starts in WebKit on this Mac | Emulator: crashed at every start (N13), now starts |
| Splash, failed start with "Try again" | Simulated | Simulated |
| Links, shortcuts, Quick Actions | Simulated, build 7's files read | Emulator: the right area opens, app closed and open. The long press on the icon was not tried |
| Widget | Build 7's widget drawn in both languages and looks | Emulator: offered in the list, placed, two of four buttons tapped, app closed and open |
| Back button | none | Emulator: search, Hub area, Hub, page, then leaves the app |
| Sign-in, purchases, ads | Simulated | Simulated |
| Page ended by the system | Simulated: the room comes back (N2) | Emulator: I ended the page's process on purpose; the app lives on and comes back to the home screen |

13 defects and one faulty test (section P4), one of them critical for Android. The store app's four build profiles were read and partly tested. The `production` profile doesn't check its server address (decision, section T).

## L. German and English

- Every visible text has a German entry, and the placeholders match in every pair (test over all lists).
- Corrected here: singular forms ("1 cards"), wrong German in ties and wins, three different names for the same mode, rules that described something else, untranslated places.
- The start-up message and the iOS tracking question follow the phone's language; all else follows the app.
- **Not done:** I read the rules of all 49 games in both languages, but about 950 German quiz questions were only checked by script.

## M. Accessibility

- Corrected here: contrast in the dark and light look, what is chosen is now told to screen readers (27 kinds of buttons plus 18 in games), 44 px to hit for small buttons, focus in dialogs, headings, the start failure.
- "Reduce motion" is respected by one rule for the whole app.
- **Open, your decision:** white text on red buttons has 3.25:1 to 3.55:1; the guideline is 4.5:1.
- **Not tested:** VoiceOver and TalkBack on a phone, very large system text.

## N. Reliability

| Check | Result |
|---|---|
| Web tests | 2,169 of 2,169 in 292 files (14 of them added after the audit: 8 for decision 8, 6 for Party's speed). The commits hold 2,159 in 291 files, all passed: the 10 for the migration of decision 2 are not committed |
| The same as GitHub sees the project, in a fresh copy | 2,155 of 2,155, without the store app's packages and generated page (before the last 14) |
| Store app: tests, types, bundles for iOS and Android | 70 of 70, both bundles built |
| Website build, types of the whole project | no error |
| Types of the four server functions | no error |
| Races on a real PostgreSQL 16 | 180 of 180, its two halves one after the other |
| Rehearsal of the production migration, PostgreSQL 17 | 32 of 32, all 41 migrations |
| Every script of the finished page and the website can be read | yes, all 100; no placeholder and no broken piece left |
| Start of the finished page | WebKit, Chrome and Android's WebView |
| 31 games one after another in one session | memory 10.1 MB at the start, 12.6 MB at the end, 16.7 MB at most; no pile-up of page elements |
| Page in the background | no loop goes on, except where a game needs its clock |
| Start while the screen is off | no false "Starting didn't work" any more (P-01) |

**The tests themselves:** 1,867 web tests before the audit, 2,155 at its end, 2,169 now. About 250 of the new ones, for web and store app, were also run on the old code and failed there, as they should. No existing check was removed or weakened. During the audit a new file had overwritten two old tests by mistake (`AccountSection.test.tsx`); I noticed it in the final comparison and put them back word for word. The gaps that let build 7 and the Android crash through are closed: both now have a test that reads what the phone really gets.

## O. Speed: 60 and 120 pictures a second

**How I measured.** The app's finished page in real Chrome on this Mac (4 cores, 60 Hz), without a window, at phone size. Once at full speed and once slowed down four times, as a rough stand-in for a cheap phone. A script tapped and scrolled. **This is no phone:** a phone's graphics chip, warmth and touch can make it better or worse. The page was measured after the last change. Four slowed-down games (Kings Cup, Klatschen, 5000, Max und Moritz) were measured twice, because my own work on the Mac disturbed the first time; the table shows the second.

| Verdict | What |
|---|---|
| Verified at 60 on a phone | **nothing** |
| Verified at 120 | **nothing** |
| Measured at 59 to 60 on this Mac | scrolling everywhere, resting screens, 27 of 31 games on one phone |
| Measured, target not met | Party in its first five seconds, not in every run (PF-1); in the last run also Quiz Board, Double Trouble and Geography Bee, and opening "All games", the rules, the Hub and Discover; with the slowdown also Pairs and more screens |
| Simulated only | the slowdown; room games as four windows on one Mac |
| Read, not measured | moving the map in Geography Bee, drawing in Cross Out |
| Not tested | 90 and 120 Hz, warmth, battery, low-power mode |

**So the 60 FPS baseline is not met on this Mac, and it is not proven on any phone.**

### What limits 120 pictures a second

- **The app itself sets no limit.** I found no timer that draws at a fixed 30 or 60, and no animation tied to a number of pictures. Moves are computed by time, so they run at the same speed at 60, 90 and 120.
- **iPhone:** the switch for more than 60 is on in the app (`CADisableMinimumFrameDurationOnPhone`). Animations and scrolling done by the system can use it. **Pictures drawn by script (the rolling dice, the glass in Titanic, the Party board) are held at about 60 by Apple's web view.** No app can lift that ([WebKit 294338](https://bugs.webkit.org/show_bug.cgi?id=294338), [WebKit 272226](https://bugs.webkit.org/show_bug.cgi?id=272226), [Apple's forum](https://developer.apple.com/forums/thread/773222)).
- **Android:** no such limit known; depends on the phone.
- **Low-power mode** halves the rate on iPhones and also did so on this Mac. I threw away one series because of it.
- **Time per picture:** at 120 Hz everything must be done in 8.3 ms. Without the 60 Hz limit, a typical picture took 0.1 to 5 ms here. Party, Quiz Board, Dice Roulette and a few others have single pictures above 8.3 ms.

### What I changed, measured before and after

| Change | Before | After |
|---|---|---|
| Rolling die (Party, Dice Roulette, Number Flip), work per picture | 3.5 ms; slowed 9.4 to 11.6 ms | 2.2 ms; slowed about 5 ms. The same picture, 4.3 million values compared |
| Rat Screw after a wrong slap, three windows | 25 to 31 FPS | 45 to 49 FPS |
| Rat Screw, four windows | 7 to 12 FPS | 22 FPS; 59 with only one window drawing, as on a phone |
| Data in a quiet room, 8 phones, per minute | 3.7 MB | 14 kB |

**Moving through the app, 2026-12-25** (in the cloud, in Chromium at iPhone size, slowed down four times; not on a phone):

| Movement | Longest block before | After |
|---|---|---|
| Coming back to the home screen | 285 to 291 ms | 82 to 91 ms |
| Pulling the search down | 194 ms | 91 ms |
| Pushing the search away | 142 ms | none over 50 ms |
| Tapping into a writing field | 77 ms | 4 ms |
| Letting go of a home page | 39 ms, all 84 apps drawn again | 23 ms, none drawn again |
| The Hub opening (store app) | 143 ms | 104 ms |
| A game, Settings or the Store opening | 100 to 152 ms | about the same (hidden by the splash or the veil) |

- **Who moves it:** the veil between two screens, the search and the start screen fading now run on the phone's own animator (`glide` in `src/lib/tween.ts`). A script moved them before, which an iPhone allows 60 pictures a second, 30 in Low Power Mode, and none while a screen is being built. Whether the animator itself goes above 30 in Low Power Mode is not confirmed.
- **Home:** the page that shows is drawn first, the others 0.7 seconds later or as soon as a finger touches (`Springboard.tsx`).
- **Glows:** the ring at the buzzer and the light round the table in Max only fade and grow. Growing shadows cost 368 and 757 ms of work a second.
- **The home pages scroll natively again** (`Springboard.tsx`), so the phone moves them, not a script held at 30 pictures a second in Low Power Mode. Until 2026-11-04 (`29ee771`) they did too, and a swipe sometimes flew past a page.
  - *Why pages were lost or skipped:* an iPhone remembers the page it stands on by its number in the list of pages it may stop at. When that list changes while the pages stand, it jumps to whichever page has the number now. Two tries (up to `7cbd8d8`) changed the list just after a page had arrived, and so threw it back. Seen in 99 swipes recorded on the owner's iPhone (2026-12-25) and repeated in WebKit 2.52, with a 20-line page and with the app itself.
  - *Now:* the list changes only while the pages move, or with snapping off, and all pages are allowed again the moment a page arrives. On the way there the phone may stop only at the two pages beside it, so a next quick swipe, on or back, is right. Where the phone does not scroll (a finger gone before it could, from the very side, while apps wiggle), the app moves the pages at once.
  - *Tested:* `src/home/iphone.ts` is a model of the iPhone after that recording; it shows the fault on `7cbd8d8` and none now. In WebKit on Linux the app failed 3 of 6 rows of swipes before and none now. Neither is an iPhone.
  - *Known limit:* the iPhone look in Chromium, with its processor slowed to a third: a swipe from the very side within about 0.1 seconds of another can end a page off (about half the time, before and now). An iPhone does not run that part, and Android has its own home screen.

No animation was removed, and no new library was added. This cheaper die did not measurably raise Party's frame rate; the later work on PF-1 did (below).

### Known slow spots

- **Party (PF-1): much better since 2026-12-23, on this Mac only, but partly unresolved.** Playing on now holds 60. The first five seconds do not in every run. Old and new version measured on the same day with the scripts of the audit, every run counted:

  | Phase | Before | After | Slowed down four times, before | Slowed down, after |
  |---|---|---|---|---|
  | First five seconds, from the first tap, five runs each (slowed: two) | 46.0, 46.7, 49.0, 48.8, 48.7 FPS, longest gap 233 to 250 ms | 58.3, 57.0, 59.8, 59.6, 59.6 FPS, longest gap 33 to 50 ms | 33.6, 37.6 FPS, longest gap 850 ms | 41.2, 45.0 FPS, longest gap 150 to 167 ms |
  | The same, tapping only the main button, three runs each | 50.9 to 51.5 FPS | 59.0, 59.5, 60.0 FPS | not measured | not measured |
  | Playing on, six rounds each (slowed: three) | 56.8 to 59.3 FPS | 60.0 FPS in all six | 52.0 to 54.8 FPS | 53.0 to 56.7 FPS |
  | At rest | 60 FPS | 60 FPS | 60 FPS | 60 FPS |

  There were two causes, and the moving board was not one of them. (1) After the first tap all field pictures were drawn at once, and then all of them a second time. Now they are drawn once, one a frame, while the setup is open (`prepare` in `src/games/party/pictures.ts`), and never while it is being scrolled. (2) The rolling die: some 470 parts a picture, each filled and outlined. Now some 360 filled shapes, on a canvas with a little over half the pixels (`die3d.ts`, `bits.tsx`; the dice of the other games are drawn as before).

  **What is left:** the die in the air while the whole board moves too, that is, a tap on the view button during a throw (the script does that). Together they need about as much of the graphics chip as one picture has time for. Whatever else the Mac is doing then shows at once. A die with half as many steps in its rounding held 60 even then, in one run, but coarser corners were visible, so that was not kept.

  Looks: whole screens (setup, board, after a throw; light and dark) are the same pixel for pixel; the die in the air differs in single pixels at its edge. The game takes as much memory for pictures as before (56 MB); 42 MB of it now come with the setup and go when Party is left. App start and scrolling the setup are unchanged; slowed down four times, the setup has one short hitch of about 0.1 s.
- **Quiz Board** had 55.2 and 57.5 FPS in two runs, **Double Trouble** 58.3 and 60, **Geography Bee** 58.6 and 59.5: single hitches of about 0.1 s, no steady drop.
- **Opening** a large screen costs one short hitch, once each: slowed down four times 0.1 to 0.3 s for screens, up to 0.5 s for the rules and for leaving Quiz Board (the home screen is built anew).
- **Room games as four windows** share one graphics chip here. With only the host's window drawing, the five slowest (Rat Screw, Spellbound, Pub Quiz, Color Clash, Hosn runter) hold 59 to 60. A real phone draws only its own.

### The nine questions on speed

1. **Limits found?** None in the app. Apple's web view holds script-drawn pictures at about 60; low-power mode halves the rate.
2. **Animations tied to 30 or 60?** None. All run by time.
3. **Is scrolling free of brakes?** Yes on this Mac, also slowed down four times.
4. **Are the games?** 27 of 31 one-phone games hold 59 or more. Party now does while it is played on, but not in every run in its first five seconds (PF-1).
5. **Does the design allow 120 Hz?** Yes for scrolling and system animations. On iPhones not for script-drawn pictures.
6. **Does script block the screen?** Single blocks when a large screen opens, up to 0.5 s when slowed down four times.
7. **Memory leaks or endless loops?** None found over 31 games and over an evening with 8 phones.
8. **Were improvements measured?** Yes, tables above, Party's too.
9. **What needs a phone with 120 Hz?** Every statement about 120 Hz: scrolling, home screen pages, dice, card moves, in both power modes.

### All figures

**Screens** (frame times in ms: typical / 95 % / 99 % of frames; "late" = longer than 25 ms, so at least one picture was missed at 60 Hz)

| Screen, action | FPS, full speed | ms p50 / p95 / p99 | late | FPS, 4 times slower | ms p50 / p95 / p99 | late | longest block, slowed |
|---|---|---|---|---|---|---|---|
| Home: pages left and right | 60 | 16.7 / 16.7 / 16.8 | 0 of 141 | 43.8 | 16.7 / 50 / 183.3 | 12 of 133 | 163 ms |
| Home: open and close the hub | 58.6 | 16.7 / 16.7 / 50.1 | 1 of 84 | 55.1 | 16.7 / 16.8 / 100 | 2 of 79 | 88 ms |
| All games: open | 55.7 | 16.7 / 16.8 / 66.6 | 2 of 52 | 36 | 16.7 / 33.3 / 350.1 | 3 of 33 | 289 ms |
| All games: scroll | 59.4 | 16.7 / 16.8 / 33.2 | 1 of 92 | 60 | 16.7 / 16.7 / 16.8 | 0 of 87 | none |
| Achievements: open | 60 | 16.7 / 16.7 / 16.8 | 0 of 56 | 54.5 | 16.7 / 16.8 / 100.1 | 1 of 50 | 82 ms |
| Achievements: scroll | 60 | 16.7 / 16.8 / 16.8 | 0 of 89 | 60 | 16.7 / 16.8 / 16.8 | 0 of 88 | none |
| Discover: open | 58.9 | 16.7 / 16.8 / 33.3 | 1 of 55 | 49.1 | 16.7 / 16.8 / 183.4 | 1 of 45 | 159 ms |
| Discover: scroll | 60 | 16.7 / 16.8 / 16.8 | 0 of 89 | 56 | 16.7 / 16.8 / 116.7 | 1 of 85 | 106 ms |
| Collection: open | 60 | 16.7 / 16.7 / 16.8 | 0 of 57 | 48.2 | 16.7 / 33.4 / 149.9 | 3 of 45 | 164 ms |
| Collection: scroll | 60 | 16.7 / 16.8 / 16.8 | 0 of 89 | 60 | 16.7 / 16.7 / 16.8 | 0 of 87 | none |
| Settings: open | 60 | 16.7 / 16.7 / 16.7 | 0 of 57 | 56.7 | 16.7 / 16.8 / 50 | 2 of 52 | 57 ms |
| Settings: scroll | 60 | 16.7 / 16.8 / 16.8 | 0 of 89 | 60 | 16.7 / 16.7 / 16.8 | 0 of 87 | none |
| Profile: open | 60 | 16.7 / 16.7 / 16.8 | 0 of 55 | 52.4 | 16.7 / 16.8 / 116.6 | 2 of 48 | 107 ms |
| Profile: scroll | 60 | 16.7 / 16.7 / 16.8 | 0 of 88 | 60 | 16.7 / 16.8 / 16.8 | 0 of 87 | none |
| Players: open | 60 | 16.7 / 16.8 / 16.8 | 0 of 56 | 56.8 | 16.7 / 16.8 / 66.6 | 1 of 53 | 66 ms |
| Players: scroll | 60 | 16.7 / 16.7 / 16.8 | 0 of 90 | 60 | 16.7 / 16.8 / 16.8 | 0 of 87 | none |
| Game page: open | 60 | 16.7 / 16.7 / 16.8 | 0 of 55 | 52.2 | 16.7 / 16.8 / 116.7 | 2 of 47 | 110 ms |
| Rules sheet: open, scroll, close | 58.1 | 16.7 / 16.8 / 16.8 | 2 of 250 | 49.5 | 16.7 / 16.8 / 83.4 | 6 of 217 | 453 ms |

**Games on one phone, being played**

| Game | FPS, full speed | ms p50 / p95 / p99 | late | FPS, 4 times slower | ms p50 / p95 / p99 | late | script work per frame, slowed |
|---|---|---|---|---|---|---|---|
| Bus Driver | 59.3 | 16.7 / 16.7 / 16.8 | 2 of 263 | 58.1 | 16.7 / 16.7 / 33.3 | 4 of 271 | 4.4 ms |
| Kings Cup | 59.3 | 16.7 / 16.8 / 16.8 | 2 of 251 | 55.7 | 16.7 / 16.8 / 50 | 9 of 261 | 4.7 ms |
| Klatschen | 60 | 16.7 / 16.7 / 16.8 | 0 of 253 | 57.4 | 16.7 / 16.8 / 33.4 | 5 of 260 | 3.8 ms |
| 5000 | 59 | 16.7 / 16.8 / 33.2 | 3 of 247 | 57.2 | 16.7 / 16.8 / 50 | 4 of 246 | 3.5 ms |
| Max und Moritz | 59.5 | 16.7 / 16.7 / 16.8 | 1 of 249 | 58.2 | 16.7 / 16.8 / 33.4 | 4 of 253 | 3.2 ms |
| Pigs | 60 | 16.7 / 16.7 / 16.8 | 0 of 253 | 58 | 16.7 / 16.8 / 33.5 | 6 of 261 | 5.1 ms |
| Horse Race | 60 | 16.7 / 16.7 / 16.8 | 0 of 250 | 57.1 | 16.7 / 16.7 / 50 | 5 of 256 | 4.5 ms |
| Trash | 60 | 16.7 / 16.8 / 16.8 | 0 of 255 | 57.1 | 16.7 / 16.8 / 50 | 4 of 255 | 5.7 ms |
| Who Drinks | 59.5 | 16.7 / 16.8 / 16.8 | 2 of 230 | 60 | 16.7 / 16.7 / 16.8 | 0 of 239 | 3.1 ms |
| Princess Treatment | 60 | 16.7 / 16.7 / 16.8 | 0 of 249 | 59.5 | 16.7 / 16.8 / 16.8 | 2 of 258 | 3.1 ms |
| 10/10, but | 60 | 16.7 / 16.8 / 16.8 | 0 of 247 | 58.6 | 16.7 / 16.8 / 16.8 | 2 of 251 | 2.6 ms |
| Party (before the work on PF-1) | 44 | 16.7 / 33.5 / 66.7 | 41 of 211 | 35.8 | 16.7 / 50.1 / 83.4 | 49 of 206 | 20.2 ms |
| Number Flip | 60 | 16.7 / 16.8 / 16.8 | 0 of 248 | 59.1 | 16.7 / 16.7 / 16.8 | 1 of 251 | 2.3 ms |
| Mega Tic Tac Toe | 60 | 16.7 / 16.8 / 16.8 | 0 of 255 | 59.1 | 16.7 / 16.8 / 33.3 | 4 of 259 | 3.0 ms |
| Beat the Deck | 60 | 16.7 / 16.8 / 16.8 | 0 of 256 | 60 | 16.7 / 16.8 / 16.8 | 0 of 266 | 3.6 ms |
| Accordion | 60 | 16.7 / 16.7 / 16.8 | 0 of 248 | 60 | 16.7 / 16.7 / 16.8 | 0 of 256 | 2.9 ms |
| Pub Quiz | 60 | 16.7 / 16.8 / 16.8 | 0 of 252 | 59.1 | 16.7 / 16.7 / 33.3 | 3 of 256 | 2.9 ms |
| Spin the Bottle | 60 | 16.7 / 16.7 / 16.8 | 0 of 246 | 60 | 16.7 / 16.8 / 16.8 | 0 of 253 | 1.7 ms |
| Quiz Board | 55.2 | 16.7 / 16.8 / 66.8 | 9 of 230 | 48.1 | 16.7 / 33.4 / 50.1 | 15 of 222 | 7.7 ms |
| Geography Bee | 58.6 | 16.7 / 16.7 / 16.8 | 1 of 251 | 55.2 | 16.7 / 16.8 / 33.4 | 3 of 253 | 3.1 ms |
| Dice Roulette | 60 | 16.7 / 16.7 / 16.8 | 0 of 261 | 57.6 | 16.7 / 16.8 / 33.4 | 10 of 263 | 11.4 ms |
| Titanic | 60 | 16.7 / 16.8 / 16.8 | 0 of 251 | 60 | 16.7 / 16.7 / 16.8 | 0 of 253 | 2.0 ms |
| Sevens Out | 60 | 16.7 / 16.7 / 16.8 | 0 of 230 | 60 | 16.7 / 16.8 / 16.8 | 0 of 228 | 1.4 ms |
| Double Trouble | 58.3 | 16.7 / 16.7 / 16.8 | 2 of 240 | 55.9 | 16.7 / 16.8 / 33.4 | 9 of 261 | 8.2 ms |
| Ready Steady Go | 60 | 16.7 / 16.7 / 16.8 | 0 of 250 | 58.9 | 16.7 / 16.8 / 33.3 | 6 of 269 | 9.3 ms |
| Luck of the Irish | 60 | 16.7 / 16.8 / 16.8 | 0 of 243 | 59.8 | 16.7 / 16.8 / 16.8 | 1 of 245 | 2.1 ms |
| War | 60 | 16.7 / 16.7 / 16.8 | 0 of 248 | 60 | 16.7 / 16.7 / 16.8 | 0 of 255 | 3.0 ms |
| Pairs | 60 | 16.7 / 16.7 / 16.8 | 0 of 247 | 51.2 | 16.7 / 16.8 / 100 | 9 of 232 | 6.6 ms |
| 20 Words or Less | 60 | 16.7 / 16.7 / 16.8 | 0 of 234 | 60 | 16.7 / 16.7 / 16.8 | 0 of 232 | 0.8 ms |
| Reverse Charades | 60 | 16.7 / 16.7 / 16.8 | 0 of 244 | 60 | 16.7 / 16.7 / 16.8 | 0 of 248 | 1.7 ms |
| Pizza Box | 60 | 16.7 / 16.7 / 16.8 | 0 of 251 | 60 | 16.7 / 16.8 / 16.8 | 0 of 265 | 1.4 ms |

**Games in a room, four phones as four windows on this one Mac, all at full speed**

| Game | FPS | ms p50 / p95 / p99 |
|---|---|---|
| Bus Driver | 58.4 | 16.7 / 16.8 / 33.4 |
| Hosn runter | 54.7 | 16.7 / 33.3 / 50 |
| F*ck the Dealer | 59.6 | 16.7 / 16.7 / 16.8 |
| 5000 | 59.6 | 16.7 / 16.7 / 16.8 |
| Speed | 59.9 | 16.7 / 16.7 / 16.8 |
| Palace | 59.2 | 16.7 / 16.8 / 33.3 |
| President | 59.2 | 16.7 / 16.7 / 16.8 |
| Arschloch | 58.5 | 16.7 / 16.8 / 33.4 |
| Trash | 60 | 16.7 / 16.8 / 16.8 |
| Rat Screw | 22.4 | 33.4 / 83.4 / 116.6 |
| Color Clash | 53.8 | 16.7 / 33.4 / 50 |
| Spellbound | 47 | 16.7 / 50 / 83.3 |
| 4er | 58.3 | 16.7 / 16.7 / 16.8 |
| Pub Quiz | 45.7 | 16.7 / 49.9 / 66.7 |
| Quiz Board | 56.5 | 16.7 / 33.3 / 33.4 |
| Geography Bee | 59.6 | 16.7 / 16.8 / 16.8 |
| Cross Out | 60 | 16.7 / 16.7 / 16.8 |
| King's Corner | 60 | 16.7 / 16.7 / 16.8 |
| Elevens | 58.9 | 16.7 / 16.8 / 16.8 |
| 21 | 56.8 | 16.7 / 16.8 / 33.4 |
| Gin | 60 | 16.7 / 16.7 / 16.8 |
| Six Stack | 60 | 16.7 / 16.7 / 16.8 |
| Spoons | 60 | 16.7 / 16.7 / 16.8 |
| Kemp's | 60 | 16.7 / 16.7 / 16.8 |

## P. Every defect

**173 findings = 172 defects + 1 faulty test.** The faulty test is N12: 12 of this audit's own tests would have failed on GitHub. It was never a fault in the app, so it has no severity and stands in a column of its own.

| State | Findings | Critical | High | Medium | Low | Faulty test | Which |
|---|---|---|---|---|---|---|---|
| Fixed on GitHub, in no build yet | 1 | 1 | 0 | 0 | 0 | 0 | B7 (`bab4d68`) |
| Corrected in the commits of 2026-12-23, in no build yet | 160 | 1 | 18 | 75 | 65 | 1 | everything else in P1 to P6 |
| Corrected in the same commits and live on staging since 2026-12-23, not on production | 4 | 0 | 1 | 1 | 2 | 0 | DB-6, AD-1 to AD-3 |
| Corrected on this Mac only, not committed, **still active on the server** until deployed | 5 | 0 | 0 | 2 | 3 | 0 | DB-1 to DB-5 |
| **Confirmed, not corrected** | 3 | 0 | 0 | 1 | 2 | 0 | PF-1 (reduced on this Mac, not gone), DB-7, DB-8 (section P7) |
| Together | 173 | 2 | 19 | 79 | 72 | 1 | |

Not in these numbers: the changes in behaviour of section P8, which belong to defects already counted, and the open issues OP-1 to OP-3 of section Q.

"Corrected" means changed in the code and checked on this Mac. Nothing of it has been seen on a phone, and it counts as fixed only once it is committed and, for the server, deployed. The column "Cause and fix" says what was changed, not that it is live. "Seen red": the test named here failed on the old code and passes now. File and line are those of commit `bab4d68`, except group G3 (lines after the fix). Severity: **C** critical, **H** high, **M** medium, **L** low.

### P1. Start, icons, ad rewards, database

| Id | Sev. | Where | What happened, how to see it | Cause and fix | Test |
|---|---|---|---|---|---|
| B7 | C | `vite.config.ts` (fixed before this audit in `bab4d68`) | Build 7 ends at once with a syntax error | Section B | `src/lib/appBuild.test.ts` |
| P-01 | L | `index.html:187` | Leave the app during start, come back after 10 s: "Starting didn't work" flashes although nothing is wrong | The 10 s ran while the page was out of sight; they start anew when it is back | `appBuild.test.ts` |
| AD-1 | H once ads are on | `supabase/functions/_shared/admob.ts:93` | Anyone with an AdMob account of their own could sign a reward for our players: Google signs all publishers with the same keys | Only our ad units pay (`ADMOB_SSV_UNITS`, empty means nothing pays) | `admob.test.ts` |
| AD-2 | M once ads are on | `admob.ts:83` | A real reward is refused once a reward name has a space | Google's own example checks the decoded text; now both are tried | `admob.test.ts` |
| AD-3 | L | `admob.ts:116` | An empty answer from Google's key list removed the working keys for a day | An empty answer is ignored | `admob.test.ts` |
| UI-1 | M | `src/components/GameArt.tsx` | Light look: white game pictures on white in lists (history, nights, statistics) | The picture brings its own coloured tile where there is none | `GameArt.test.ts` |
| UI-2 | L | `src/styles/premium.css` | 320 px wide phones: the lock covers the end of a mode's name | The lock hangs over the corner there | seen in the browser only |
| UI-3 | L | `src/styles/global.css` | 320 px wide phones: three buttons in the game bar and the number steppers don't fit | They keep their size, the name shrinks | seen in the browser only |
| DB-1 | M | `20270110000000_late_calls.sql:220` | Guest buys 500, spends 300, merges, refund: 0 taken back instead of 200 | Refunds and reversed challenges counted as earned | `roomLocksRefunds.test.ts` |
| DB-2 | M | `20261224000000_dice_coins.sql:347` | "Delete my data" with 300 games in a table of 200,000: 23.8 s (the server ends calls after 8 s) | Missing index `plays_session`; 0.57 s with it | `roomLocksRefunds.test.ts` |
| DB-3 | L | `20261210000000_verified_sessions.sql:673` | A player who deletes their data while a room ends gets rows back | All seats are locked first, in id order | same, race 44 |
| DB-4 | L | `20261210000000_verified_sessions.sql:574` | Two joins at once: one player in two rooms | `lock_xp` first | same, race 45 |
| DB-5 | L | `20270110000000_late_calls.sql:334` | A deleted account leaves its entitlement rows | Deleted too | `roomLocksRefunds.test.ts` |
| DB-6 | L | `_shared/handlers.ts:83` | A refund notice that comes while RevenueCat still lists the purchase was lost | Answered with 500, so it comes again | `handlers.test.ts` |

DB-1 to DB-5 are one new migration, `20270111000000_room_locks_refunds.sql`. **It is applied nowhere.** DB-6 is a change in the function `revenuecat-webhook`, AD-1 to AD-3 in `admob-ssv`; **both are on staging since 2026-12-23** (version 2, `docs/STAGING_SETUP.md`). Staging keeps DB-1 to DB-5 until you approve the migration. Production has none of these functions yet and must get them with the corrections.

### P2. Rooms

| Id | Sev. | Where | What happened | Cause and fix | Test |
|---|---|---|---|---|---|
| R1 | H | `src/net/relay.ts:130` | One lost message blocks a connection while others keep coming | The 1 s wait restarted with every message; it runs on now | `relay.test.ts` |
| R2 | H | `src/net/shared.ts:212` | Host's app restarts: guests that had moved stay on the old table | They waited for a confirmation that never comes | `roomGames.test.tsx` |
| R3 | H | `src/net/RoomProvider.tsx:706` | A guest who restarts while the host is away for a moment is out for good | It waits now, up to 10 minutes | `RoomProvider.test.tsx` |
| R4 | H | `RoomProvider.tsx:573` | A join the host never answers says "Joining" for ever | The 24 s limit stopped too early | `RoomProvider.test.tsx` |
| R5 | H | `RoomProvider.tsx:263` | Two phones with one account can't be in one room | They shared the id a room knows a phone by; each phone has its own now | `RoomProvider.test.tsx` (4) |
| R6 | H | `src/net/realtime.ts:80` | After waking up, old connections stay open (4 instead of 1) | The library reopened them by itself | `realtime.test.ts` |
| R7 | M, security | `src/net/cloud.ts:204` | The private room key was in every backup on the server | Stays on the phone. **Old backups still hold it** (decision) | `cloud.test.ts` |
| R8 | M | `src/shot/ShotOClock.tsx:116` | Shot-o-Clock locks a guest's app when the host is gone | The link counts, a closed room has no lock | `ShotOClock.test.tsx` |
| R9 | M | `RoomProvider.tsx:360` | The member list with all photos went out every 15 s: 3.7 MB a minute with 8 phones | Sent only when it changed: 14 kB | `RoomProvider.test.tsx` |
| R10 | M | `RoomProvider.tsx:602` | A phone that left shows the room again | A late list reopened it | `RoomProvider.test.tsx` |
| R11 | M | `src/net/hosted.ts:79` | A move is made twice after the host restarts | The last move number is saved with the game | `roomGames.test.tsx` |
| R12 | M | `RoomProvider.tsx:582` | "Open" shows 1.4 s before the link can send; a move gets stuck | Shown once it can send | `RoomProvider.test.tsx` |
| R13 | M | `hosted.ts:126` | An unconfirmed move of the last game is played in the next | Moves name their game | `roomGames.test.tsx` |
| R14 | M | `src/progress/sessions.ts:123` | A guest's room game can count for nothing | The join waits for the open | `roomSession.test.ts` |
| R15 | L | `RoomProvider.tsx:450` | A host who restarts offline gives up the room | 8 tries | `RoomProvider.test.tsx` |
| R16 | L | `RoomProvider.tsx:776` | A room opened within 0.3 s of closing one is closed too | The delayed close ends only its own connection | `RoomProvider.test.tsx` |
| R17 | L | `src/screens/Room.tsx:41` | A cut-off join link shows a dead button | The code field instead | `Room.test.tsx` |
| R18 | L | `src/net/accountSync.ts:42` | Running room games, with every hand, went into the account sync | Left out | `accountSync.test.ts` |
| R19 | L | `shared.ts:70` | A second quick move could overwrite another phone's | Refused with the first | `roomGames.test.tsx` |
| R20 | M | `realtime.ts:134` | Host changes network: nobody gets back for about a minute | 6 to 10 s now | `realtime.test.ts` |

### P3. Accounts, sync, saved data

| Id | Sev. | Where | What happened | Cause and fix | Test |
|---|---|---|---|---|---|
| A1 | H | `mobile/src/storage.ts:9` | The store app took over the staging app's sign-in and players, and the other way round | One file for both; two now | `mobile/src/storage.test.ts` |
| A2 | H | `src/net/account.ts:336` | The server doesn't answer "who is this": a guest's coins and XP stay behind at sign-in | A failure was read as "no guest" | `account.test.ts` (2) |
| A3 | H | `src/components/AccountSection.tsx:83` | A merge cut off half-way was only finished if Settings was opened within 14 minutes | Finished at the next start or connection | `account.test.ts` |
| A4 | H | `src/net/accountSync.ts:108` | The second phone's own presets are gone after its first sync | The merge didn't know the saved form | `accountSync.test.ts` |
| A5 | M | `accountSync.ts:181` | Deleted players come back | Lists merged although nothing had changed here | `accountSync.test.ts` |
| A6 | M | `accountSync.ts:180` | Additions of one phone removed by the other | Changed lists skipped the merge | `accountSync.test.ts` |
| A7 | M | `accountSync.ts:159` | Full storage: 6 games became 16 after three starts | Notes weren't saved | `accountSync.test.ts` |
| A8 | M | `src/components/CloudBackup.tsx:136` | After "Delete my data", sync sends nothing any more | The notes said "sent" | `CloudBackup.test.tsx` |
| A9 | M | `src/economy/shop.ts:81`, `season.ts:134` | Bought looks and season rewards missing on a second phone | Only asked for where they were bought | `ownedOnStart.test.ts` |
| A10 | M | `account.ts:391` | Sign out or delete without a connection stops half-way | A failed step ended the rest | `account.test.ts` |
| A11 | M | `account.ts:107` | Offline, an account shows as a guest | No answer read as "nobody" | `stagingSession.test.ts` |
| A12 | M | `account.ts:384` | Signing out loses what wasn't synced | The sync before it was missing (10 s at most) | `backupSync.test.ts` |
| A13 | M | `AccountSection.tsx:270` | Recovery answered after the sheet closed: signed in, but the app runs on as the guest | The restart hung on the open sheet | `accountTaps.test.tsx` |
| A14 | M | `CloudBackup.tsx:46` | "Sync" shows on although it has stopped for good | Shown as it is | `CloudBackup.test.tsx` |
| A15 | M | `account.ts:420` | "Delete account" asks for a username that no longer exists | Read again | `account.test.ts` |
| A16 | L | `src/net/cloud.ts:227` | A backup too big for the phone wipes everything | Checked before deleting | `cloud.test.ts` |
| A17 | L | `AccountSection.tsx:145` | Two taps on "Connect Google" ask twice | Guard | `accountTaps.test.tsx` |
| A18 | L | `src/net/backupSync.ts:25` | Clock set back: no sync until the old date | Both directions checked | `backupSync.test.ts` |
| A19 | L | `account.ts:354` | A look bought with Dice Coins starts a store restore | Only real purchases count | `account.test.ts` |

### P4. Store app (iOS and Android)

| Id | Sev. | Where | What happened | Cause and fix | Test |
|---|---|---|---|---|---|
| N13 | **C on Android** | `mobile/App.tsx:381` | The Android app ends right after the start, every time. Never noticed, because no Android build had ever been started | `decelerationRate="normal"` is a word only the iPhone's part understands, Android's expects a number. Only the iPhone gets it now. Seen before and after in the Android 17 emulator | `mobile/src/app.test.ts` |
| N1 | H, if it hits | `mobile/App.tsx:364` | Android: the start script may come late; then no back button, purchases or sign-in | It is part of the page now | `app.test.ts`, `bridge.test.ts` |
| N2 | M | `App.tsx:194` | The system ends the page: the room is lost | What the page keeps for the visit is handed back | `app.test.ts` |
| N3 | M | `mobile/plugins/withHubLinks.js:191` | Android: long press on the icon shows no shortcuts | They hung on the wrong entry | `links.test.ts` |
| N4 | M | `mobile/src/nativeSignIn.ts:36` | Android: Google signs in the last person without asking | Asks every time | `nativeSignIn.test.ts` |
| N5 | M | `App.tsx:168` | Android: back does nothing during the start | Leaves the app | `app.test.ts` |
| N6 | L | `src/lib/native.ts` | Android: back closes the app out of an open folder or search | Closes what lies on top | `homeBack.test.tsx` |
| N7 | M once coins sell | `src/economy/packs.ts:38` | One failed store answer: no coin packages until a restart | Asks again | `packs.test.ts` |
| N8 | L | `App.tsx:256` | After a failed store sign-in a purchase ran for the user before | Refused | `app.test.ts` |
| N9 | L | `App.tsx:194` | The screen stays on after a page restart | Released | `app.test.ts` |
| N10 | L | `mobile/app.config.ts` | Store builds carry a developer tool's network text (in build 7 too) | Removed by a plugin | `storeBuild.test.ts` |
| N11 | L | `src/main.tsx:156` | A store build without a backend looks for website updates | No longer | `main.test.ts` |
| N14 | L | `src/lib/themeColor.ts:79` | Android, light look: with a dimmed layer open, the clock is white on a nearly white bar | The page told the app the colour of the layer, but there the app paints the ground behind the clock. It tells the ground now | `themeColor.test.ts` |
| N12 | test only | `mobile/src/app.test.ts` | New in this audit: 12 tests would have failed on GitHub, where the generated page doesn't exist | Works without it; found and corrected before the end | both ways run |

### P5. Screens, navigation, language, accessibility

| Id | Sev. | Where | What happened | Fix | Test |
|---|---|---|---|---|---|
| U1 | H | `src/net/cloud.ts:249` | "Bring in a backup", then Cancel: everything on the phone was still replaced | A cancelled answer does nothing | `restoreCancel.test.tsx` |
| U2 | M | `src/components/Sheet.tsx:69`, `Alert.tsx:39` | Escape or Android back closes every open sheet at once | One list, only the top one closes (`src/lib/layers.ts`) | `layers.test.tsx` |
| U3 | M | `src/components/PhotoCrop.tsx` | Back does nothing while cropping a photo | Same list | `layers.test.tsx` |
| U4 | M | `src/home/PassPanel.tsx:66` | Back closes the panel under the Premium sheet | Same list | `layers.test.tsx` |
| U5 | M | `src/premium/Paywall.tsx` | No answer from the store: "Asking the store" for ever | Says so after 10 s | `paywallWait.test.tsx` |
| U6 | M | `src/premium/PresetShelf.tsx` | "Load a code" cancelled: still saved and picked | Dropped | `loadCode.test.tsx` |
| U7 | M | `src/hub/Social.tsx:523` | One group's numbers under another's name | Late answers dropped | `groupStats.test.tsx` |
| U8 | M | `src/lib/router.ts:402`, 6 screens | The back arrow goes home instead of to where you came from; a room code is lost | Each screen keeps its way back | `wayBack.test.tsx` (5) |
| U9 | M | `index.html:155` | Screen readers can't hear the start failure | Announced | `appBuild.test.ts` |
| U10 | M | `src/premium/catalog.ts:174` | The planner is sold with a day, a duration and copies it doesn't have | Text corrected, EN and DE | `catalog.test.ts` |
| U11 | M | `src/i18n` | "1 cards", "1 members", also in German | 30 singulars | `i18n.test.ts` |
| U12 | M | `src/styles/apple.css` | Dark look: red text 3.46:1, grey 4.46:1 (4.5 is the guideline) | Slightly lighter | `contrast.test.ts` |
| U13 | M | `Tap.tsx` and 18 buttons in games | What is chosen shows only by colour | Told to screen readers | `Tap.test.tsx` |
| U14 | L | `src/home/PopHome.tsx:198` | Remove alert, shuffle and drawer menu react wrongly to back | Same list | `homeBack.test.tsx` |
| U15 | L | `Paywall.tsx` | Stays open over another screen | Closes | `paywallWait.test.tsx` |
| U16 | L | `src/premium/SoloSheet.tsx` | A loaded code starts the game at once | Only saved | `loadCode.test.tsx` |
| U17 | L | `src/components/TopBar.tsx:50` | An empty heading | Only with a title | `TopBar.test.tsx` |
| U18 | L | `PhotoCrop.tsx` and others | The focus stays under a dialog | Moves in and back | `layers.test.tsx` |
| U19 | L | `src/screens/Profile.tsx` | "Tap again to reset" stays armed | 3 s | `profileReset.test.tsx` |
| U20 | L | `global.css`, `pop.css` | Buttons 32 to 36 px high | 44 px to hit, same look | `touch.test.ts` |
| U21 | L | `global.css`, `premium.css` | Pale green and red words in the light look | Text colours | `contrast.test.ts` |
| U22 | M | `src/styles/global.css:22376` | Android app and Chrome: no blur behind the Hub, its labels lie on top of the home screen's labels | The build keeps only the last of two spellings, and the one Android knows came first. Order swapped; it was the only such place | `src/lib/appBuild.test.ts` |

### P6. The games

| Id | Sev. | Where (`src/games/…`) | What happened, how to see it | Cause and fix | Test |
|---|---|---|---|---|---|
| G1-1 | M | `dice-roulette/DiceRoulette.tsx:63` | Clean table: the end is not counted on its end screen | Same slot reused; reported now | `endScreens.test.tsx` |
| G1-2 | M | `maexchen/Maexchen.tsx:107` | Points and lives: same | Same | `endScreens.test.tsx` |
| G1-3 | M | `five-thousand/FiveThousand.tsx:141` | Look at the win first: no reward on the standings | Kept until shown | `endScreens.test.tsx` |
| G1-4 | M | `five-thousand/FiveThousandOnline.tsx:69` | Room with teams: teams can't be picked | Team chips and picks used | `roomTeams.test.tsx` |
| G1-5 | M | `src/lib/turn.ts` | Titanic, Dice Roulette: someone leaves, another is skipped | The turn follows the player, not the place | `crewChanges.test.tsx` |
| G1-6 | M | `maexchen/Maexchen.tsx:483` | Double tap on "Lift the cup" skips the verdict | Guard | `Maexchen.test.tsx` |
| G1-7 | M | `double-trouble/DoubleTrouble.tsx:177` | "Start over" during a roll brings the old board back | Timer cleared | `DoubleTrouble.test.tsx` |
| G1-8 | L | `dice-roulette/DiceRoulette.tsx:50` | A glass picked during a roll jumps back | Kept | `DiceRoulette.test.tsx` |
| G1-9 | L | `schweinerei/Schweinerei.tsx:465, 510, 805` | Pigs: old notice for the next player, wrong slip in risk mode, a cancelled touch throws | Three small fixes | `Schweinerei.test.tsx` |
| G1-10 | L | `titanic/Titanic.tsx:73` | A late frame sinks the glass at once | One step is capped | `pour.test.tsx` |
| G1-11 | L | Titanic, Dice Roulette | No "Back to games" at the end | Added | `pour.test.tsx` |
| G1-12 | M | `pizza-box/PizzaBox.tsx:184` | A flick off the box: the next player has no coin | Put back | `PizzaBox.test.tsx` |
| G1-13 | L | `pizza-box/logic.ts:84` | A coin beside a free place is refused (14 of 200) | 0 of 188 now | `logic.test.ts` |
| G1-14 | L | `party/die3d.ts:123` (Dice Roulette, Party, Number Flip) | The rolling die takes 3.5 ms per picture, too much for 120 Hz (8.3 ms for everything) | One turn worked out per picture instead of about 24,000 sines and cosines: 2.2 ms, the same picture (4.3 million drawing values compared) | none (speed only) |
| G2-1 | H | `horse-race/logic.ts:138` | Premium, 12 rows: the race can never end (2,250 of 2,250) | The turned cards are shuffled; 0 of 36,000 stuck | `premium.test.ts` |
| G2-2 | M | `vote/CardGame.tsx` | 10/10 and Princess: one deck counts as two games | Counted once | `CardGame.test.tsx` |
| G2-3 | M | `party/FieldCard.tsx:673` | Own board, "Choose one" without a choice: no way on | "Done" button | `FieldCard.test.tsx` |
| G2-4 | M | `beat-the-deck/BeatTheDeck.tsx:87` | Time attack: "Play again" is lost at once | Clock looked at only when it moves | `BeatTheDeck.test.tsx` |
| G2-5 | M | `who-drinks/WhoDrinks.tsx:35` | Someone leaves: the result shows another person | By player | `result.test.tsx` |
| G2-6 | M | `mega-ttt/MegaTicTacToe.tsx:51` | A removed player still plays | Checked against the crew | `MegaTicTacToe.test.tsx` |
| G2-7 | M | `party/Party.tsx:17`, `number-flip/NumberFlip.tsx:150` | A damaged saved value keeps the game from opening | Read safely | `damaged.test.tsx` |
| G2-8 | L | CardGame, Beat the Deck, Party | A double tap skips a card, guesses twice, rolls for the next | Guard of 0.6 s | 3 tests |
| G2-9 | L | `number-flip/NumberFlip.tsx:423` | Time runs out with the last flaps: the next box closes too | Checked | `NumberFlip.test.tsx` |
| G2-10 | L | `kings-cup/KingsCup.tsx:512` | "Next" names the wrong player after someone left | Real seat | `crew.test.tsx` |
| G2-11 | L | `beat-the-deck/logic.ts:61` | Hard: a refused place says nothing | Off, and explained | `BeatTheDeck.test.tsx` |
| G2-12 | L | card lists | The same card twice in one deck (three pairs) | Three cards removed | `cards.test.ts` |
| G2-13 | L | `party/bits.tsx:55` | A roll sounds after leaving | Timer cleared | `PlayScreen.test.tsx` |
| G2-14 | L | texts | Rule of a counter that no longer exists; mode names differ | Texts | none (text only) |
| G3-1 | H | `reverse-charades/ReverseCharades.tsx:70` | Take a player out on the teams screen: crash | Teams by player | `ReverseCharades.test.tsx` |
| G3-2 | H | `pub-quiz/logic.ts:180` | Room: a guest's phone can set any score or empty the quiz | Only the own buzz is taken | `PubQuiz.test.tsx` |
| G3-3 | H | `bus-driver/BusDriver.tsx:105` | Room: the player on turn leaves: stuck for all | Verdict reset with the seat | `BusDriverOnline.test.tsx` |
| G3-4 | H | `bus-driver/BusDriver.tsx:341` | Room: a tied player leaves: crash | Tiebreak starts again | `BusDriverOnline.test.tsx` |
| G3-5 | H | `bus-driver/BusDriverOnline.tsx:312` | Room: two lost messages freeze the ride | Goes on from the room's ride | `BusDriverOnline.test.tsx` |
| G3-6 | M | `src/components/PickTwo.tsx:38` | War, Pairs, 20 Words, Trash can't start after a crew change | Checked against the crew | `PickTwo.test.tsx` |
| G3-7 | M | `ReverseCharades.tsx:181` | Double tap scores two words or skips a player | Guard | `ReverseCharades.test.tsx` |
| G3-8 | M | `twenty-words/TwentyWords.tsx:76` | "Start over" does nothing at times | Asks everywhere | `TwentyWords.test.tsx` |
| G3-9 | M | `TwentyWords.tsx:162` | Double tap on "Give hint" judges the guess | Guard | `TwentyWords.test.tsx` |
| G3-10 | M | `twenty-words/logic.ts:56` | A 21st hint; wrong winner possible | The round ends at 20 | `logic.test.ts` |
| G3-11 | M | `pub-quiz/logic.ts:132` | Players who are out are named winners | Only those still in | `logic.test.ts` |
| G3-12 | M | `pub-quiz/PubQuizSolo.tsx:42` | Someone joins: the question changes its owner | Turn by player | `PubQuizSolo.test.tsx` |
| G3-13 | M | `PubQuizSolo.tsx:48` | A removed player is still asked | Taken out | `PubQuizSolo.test.tsx` |
| G3-14 | M | `quiz-board/QuizBoard.tsx:132` | Double tap on "Back to the board" ends the game | Guard | `QuizBoard.test.tsx` |
| G3-15 | M | `geo-bee/GeoBee.tsx:78` | The phone goes to a removed player | Skipped | `GeoBee.test.tsx` |
| G3-16 | L | `bus-driver/BusDriver.tsx:206` | Double tap answers for the next | Guard | `BusDriver.test.tsx` |
| G3-17 | L | `ClassicRide.tsx:94`, `BoardRide.tsx:104` | Rides go on under Shot-o-Clock | Held | `BusDriver.test.tsx` |
| G3-18 | L | `ClassicRide.tsx:185` | Wrong "Start over" label | Text | `BusDriver.test.tsx` |
| G3-19 | L | `pub-quiz/PubQuiz.tsx:166` | Double tap on "Right" skips a question | Guard | `PubQuiz.test.tsx` |
| G3-20 | L | `PubQuiz.tsx:365` | The speed clock stands still while the phone is away | Wall clock | `PubQuiz.test.tsx` |
| G3-21 | L | `quiz-board/QuizBoard.tsx:39` | Players who left are dealt in again | Crew of now | `QuizBoard.test.tsx` |
| G3-22 | L | `quiz-board/logic.ts:182`, `geo-bee/logic.ts:284` | Damaged saved games crash | Checked | both `logic.test.ts` |
| G3-23 | L | `ReverseCharades.tsx:116` | A typed word is lost; the clock runs under Shot-o-Clock | Both corrected | `ReverseCharades.test.tsx` |
| G3-24 | L | `ReverseCharades.tsx:121` | A repeated word counts twice | Once | `ReverseCharades.test.tsx` |
| G3-25 | L | `twenty-words/logic.ts:30` | "Icecream" passes as a hint for "Ice cream" | Refused | `logic.test.ts` |
| G3-26 | L | `trash/Trash.tsx:105` | A late toss undoes the next draw | Ignored | `Trash.test.tsx` |
| G3-27 | L | `pairs/Pairs.tsx:174` | Cards turn back while Shot-o-Clock covers them | Held | `Pairs.test.tsx` |
| G3-28 | L | `pub-quiz/questions.ts:109, 298` | Two questions contradict each other, one is there twice, one is worded wrongly | Texts | `questions.test.ts` |
| G3-29 | L | `geo-bee/data/places.json` | "København" in English, a city not translated | Names | `logic.test.ts` |
| G3-30 | L | `geo-bee/data/places.json` | Capital of Burundi was Bujumbura; it is Gitega since 2019 | Data and generator | `logic.test.ts` |
| G4-1 | M | `speed/Speed.tsx:634` | Guests read "Nobody can play" while someone can | The host sends the answer | `roomScreens.test.tsx` |
| G4-2 | M | `speed/Speed.tsx:112` | The opponent's cards vanish after a move | Only the own gaps are cut | `roomScreens.test.tsx` |
| G4-3 | M | `rat-screw/logic.ts:213` | One player holds every card and hasn't won | Settled after a wrong slap | `logic.test.ts` |
| G4-4 | M | `rat-screw/logic.ts:198` | "Out" players play on | Out is out | `logic.test.ts` |
| G4-5 | M | `color-clash/logic.ts:242` | Two go out on one +2: the wrong one wins | The first one out | `logic.test.ts` |
| G4-6 | M | `speed/Speed.tsx:128`, `fuck-the-dealer/FuckTheDealer.tsx:84` | A damaged message takes the host's table down | Dropped | `roomScreens.test.tsx` |
| G4-7 | M | `hose-runter/logic.ts:187` | An unknown move wipes the game | Ignored | `logic.test.ts` |
| G4-8 | L | `hose-runter`, `palace`, `arschloch` `logic.ts` | A forged place breaks the cards | Whole places only | `logic.test.ts` (3) |
| G4-9 | L | `color-clash/logic.ts:207` | A colour that doesn't exist is taken | Checked | `logic.test.ts` |
| G4-10 | L | `fantasy/Fantasy.tsx:398` | A tie names one winner | "It's a tie" | `roomScreens.test.tsx` |
| G4-11 | L | `palace/Palace.tsx:682` | Double tap on "Risk it" risks two cards | The tap knows its table | `roomScreens.test.tsx` |
| G4-12 | L | `speed/Speed.tsx:434` | A guest stays on the end screen up to 5 s | Shown at once | `roomScreens.test.tsx` |
| G4-13 | L | `president/President.tsx:174` | The "passed" mark goes too early | The game's own list | `roomScreens.test.tsx` |
| G4-14 | L | `color-clash/logic.ts:138` | Extreme own deck: the host hangs | Deals again | `logic.test.ts` |
| G4-15 | L | rules of Color Clash and Spellbound | Two rules weren't written down | Added, EN and DE | `i18n.test.ts` |
| G4-16 | M | `rat-screw/RatScrew.tsx:425`, `src/styles/global.css:15104` | Every wrong slap makes the room game stutter: 25 to 31 FPS with three phones, 7 to 12 with four, where the others reach about 60 | Up to 50 cards per pile were moved and drawn one by one, each with a lattice nobody sees. The pile moves as one, only visible cards carry the lattice: 45 to 49 FPS with three phones | `pile.test.ts` |
| G5-1 | M | `vierer/logic.ts:140` | A forged round crashes the host | Checked | `roomScreensB.test.tsx` |
| G5-2 | M | `cross-out/logic.ts:114` | A damaged move crashes the host | Dropped | `roomScreensB.test.tsx` |
| G5-3 | L | `cross-out/logic.ts:133` | An unknown move counts as a find | Refused | `logic.test.ts` |
| G5-4 | M | `vierer/Vierer.tsx:196` | Guests hear the last trick again after every card | Once | `roomScreensB.test.tsx` |
| G5-5 | M | `kemps/Kemps.tsx:45`, `six-stack/SixStack.tsx:67` | The card you picked is dropped whenever someone else swaps | Kept | `roomScreensB.test.tsx` |
| G5-6 | L | `kemps/Kemps.tsx:127` | Watchers see a "Partner" | None | `roomScreensB.test.tsx` |
| G5-7 | L | `vierer/Vierer.tsx:221`, `cross-out/CrossOut.tsx:497` | "Tom & Mia wins" | "win" | `roomScreensB.test.tsx` |

### P7. Confirmed, not corrected

| Id | Sev. | Where | What happens, how to see it | Cause | What a fix needs |
|---|---|---|---|---|---|
| PF-1 | M | `src/games/party/`: `pictures.ts`, `die3d.ts`, `bits.tsx` | Party missed the 60 FPS baseline. After the work of 2026-12-23, on this Mac: 60 while playing on, 57 to 60 in the first five seconds. **Reduced, not gone** | Field pictures drawn twice at the first tap, and a costly die: both corrected. Left: the die and the moving board at the same moment (section O) | A die the graphics chip draws as a real 3D body, or one with coarser corners. The first is a rebuild, the second changes its look. **Decided on 2026-12-23: neither for now.** Measure on the iPhone after build 8 (test I18 in `docs/DEVICE_TEST_REQUIREMENTS.md`), then judge again. Test: `drawing.test.tsx` |
| DB-7 | L | `supabase/functions/_shared/revenuecat.ts:131`, `set_entitlements` | Two purchase checks for one player at the same moment can take Premium away for a while. Reproduced with two calls and a slow answer. The next event or app start repairs it | The check that asked RevenueCat first can write last | A time stamp per player, a new form of `set_entitlements` and a fixed order of deployment. Recommendation: after the release |
| DB-8 | L | `account_merge`, `private.merge_economy` | The same guest is merged a second time into the same account, both with a first game of that day: refused with `23505`, the guest's data stays with the guest. No way there found in normal use | The unique key of `private.coin_ledger` | Not the key alone: it also stops a challenge from being claimed again through repeated merges. Related: `docs/HANDOVER.md`, section 5, problem 7 |

The severity of PF-1 is my judgement: the game stays playable.

### P8. Changed behaviour that comes with the corrections

All five belong to defects listed above, so they add nothing to the count. None is an improvement for its own sake: each corrects a defect, and four of them also change what a player notices. You approved them with the commits on 2026-12-23. Like the rest, they are in no build yet.

| No. | Kind | What was wrong | What changed, and what is different now | Files | How it was verified, and what was not |
|---|---|---|---|---|---|
| 1 | Correction of G1-1 and G1-2 (both M) **with a change in behaviour that touches rewards** | Dice Roulette with a clean table and Max und Moritz with points or lives reported their end only when the game was left. Several games in a row were one game for the server, with one reward | Each finished game is reported on its end screen, and the next one counts as a game of its own. It can pay its normal reward if it lasts long enough for the server (120 s and 240 s). **No amount was changed**, and "one reward per player and game" is the approved rule (`docs/PHASE5_ECONOMY.md`). The other way round: such a game left before its end no longer counts, before it did from the first roll or round on. Dice Roulette without a clean table and Max und Moritz without points or lives stay as they were | `src/games/dice-roulette/DiceRoulette.tsx`, `src/games/maexchen/Maexchen.tsx` | `src/games/endScreens.test.tsx`: one report on each end screen, both seen red. That the next game gets a session of its own is tested in general (`src/progress/sessions.test.ts`), not with these two games. The early leaving is read in the code. Not tried on staging |
| 2 | Correction of U10 (M), **text only** | The Game Night Planner, a Premium feature, was advertised with a duration, a day and copies. Its editor has none of them | The Premium text and the line in the Hub promise only what is there: several games in your order, start, save, change. The planner itself is unchanged | `src/premium/catalog.ts`, `src/hub/GameNightsView.tsx`, `src/i18n/de/hub.ts` | `src/premium/catalog.test.ts` compares the English text with the editor, seen red. The German text was only read |
| 3 | Correction of R5 (H) **with a side effect that happens once** | Two phones with one account could not be in one room: sync and backups copied the id by which a room knows a phone | Each phone keeps a room id of its own. A phone that has synced an account or holds a restored backup gets a new one the first time it opens or joins a room. Phones of friends then list this person once more among the people they met; an old crew entry keeps its numbers but no longer follows the person. Friends in the Hub are not affected, they go by account | `src/net/profile.ts`, `src/net/RoomProvider.tsx`, `src/net/cloud.ts` | `src/net/RoomProvider.test.tsx`, "one account on two phones", 4 tests: 3 seen red, the fourth guards that every other phone keeps its id. The second entry on a friend's phone follows from `src/lib/people.ts`, which goes by id; not tried with two real phones |
| 4 | Correction of N4 (M) **with a change in behaviour** | On Android, Google signed in the last person without asking, on a shared phone somebody else | The app forgets Google's last choice before each sign-in, so Google asks for the account every time. One more tap for a person alone on their phone. The sign-in to prost itself is not touched | `mobile/src/nativeSignIn.ts` | `mobile/src/nativeSignIn.test.ts`, 2 tests with a stand-in for Google: 1 seen red, the other guards that sign-in goes on if forgetting fails. Never tried on a phone |
| 5 | Correction of N8 (L) **with a change in behaviour** | If the purchase service (RevenueCat) could not sign in the new player, a purchase or restore ran for the player before | Both are refused, with "The purchase didn't go through. Check your connection and try again." for a purchase. This also hits a first purchase while the service can't be reached. The next try signs in again and works | `mobile/App.tsx` | `mobile/src/app.test.ts`, "buys nothing for the user before when the new one could not be signed in to the store", seen red. The first purchase takes the same path but has no test of its own. Not tried with the real store; test builds can't sell anything yet |

Nos. 1 and 3 are the ones to look at first on a phone.

## Q. Left as it is

None of these stops a test build.

### Three open issues

They were in the investigation, but missing here. They are not in the 173: the first two work as they were built, the third is a declaration that is not filled in. They had no severity until now; the ones below are my judgement.

| | OP-1: a restored backup is mostly overwritten while sync is on | OP-2: teams in Kemp's and 4er are only visible after the deal | OP-3: Apple's privacy details are incomplete |
|---|---|---|---|
| Severity | Medium | Low | Medium |
| How to see it, evidence | Account with sync on, "Bring in a backup", let it sync, start the app again. **Reproduced on 2026-12-23** with the real sync code and a stand-in for the server: of 7 stored entries 4 held the account's data (settings, profile, crew, statistics), 2 were mixed (history, presets), 1 was left as in the backup | Four phones in a room, open either game: nobody sees who plays with whom. Read in the code. In Kemp's the text before the deal says "agree on a secret signal before you start", but the names of the teams come with the cards. In 4er with two teams they come only with the result. Partners follow the order in the room, not the order of picking | The file `PrivacyInfo.xcprivacy` in build 7 says: no data collected, no tracking. Google's ad code in the same build declares a device id used for tracking. Apple wants every kind of data listed that the app or code inside it collects ([Apple's page](https://developer.apple.com/documentation/bundleresources/describing-data-use-in-privacy-manifests)) |
| Files and features | `src/net/accountSync.ts` (`syncAfterRestore`, `putRow`), `src/components/CloudBackup.tsx`; backup, account sync | `src/games/kemps/Kemps.tsx`, `src/games/kemps/index.ts`, `src/games/vierer/Vierer.tsx`, `src/games/vierer/RulesPanel.tsx` | `mobile/app.config.ts` (`privacyManifests`), `docs/STORE.md` section 8, `docs/PREMIUM_STORE_PRIVACY.md`; ads, accounts |
| Impact | The backup shows first and is replaced at a later start, without a word. Nothing is lost for good: the backup stays on the server, and the account keeps its data. Guests without an account are not affected | Kemp's partners have to agree on their signal while the first cards already lie there. The game itself is right | No effect on how the app works. A wrong declaration can lead to questions or a refusal by Apple. It is wider than ads: finished games and the player id go to our own server today. The two documents also contradict each other on this |
| Recommendation | Say on the sheet, before the restore, that the account's data wins while sync is on. Later: ask which of the two should win | Show the two teams in the lobby | Fill in the list for the app itself and for ads, compare it with both documents, then enter the same answers at Apple |
| Blocks build 8 | No | No | No, build 7 was uploaded with the same file |
| Blocks testers from outside | No, but tell them | No | Not known. Apple's help names these answers for the store, and I found nothing about TestFlight. The privacy page is needed anyway |
| Blocks production | **Yes**, at least the sentence on the sheet | No | **Yes**, and it must be done before ads are switched on |

### Smaller points

- **Suspicions I could not turn into a defect:** late answers in the friends ranking; the party clock follows the phone's language, not the app's; loading a challenge code that is already picked switches it off (Pigs, Bus Driver); focus in the Hub after closing; "coming to the store soon" also shows when the store can't be reached; the store app's saved data is not written in one step; Quiz Board sends its whole board every 0.3 s.
- **Building the home screen** takes about 80 ms, once, after leaving a game. You may see one short hitch.
- **148 German texts and some code** are no longer used. Better removed after the release than now.
- **Staging test builds:** the links to privacy and terms lead nowhere, and `public/privacy.html` has placeholders. Both must be done before testers from outside.
- **Warnings without effect today:** Vite on how `eas.json` is loaded, GitHub on Node 20, a few Expo packages one small version behind.
- **Race 39** (rollback with 20,000 more rewards waiting): passes, 2.5 s of the 5 s the rollback allows itself. On this Mac it goes over the limit only when both halves of the race tests run side by side. The data stays unchanged then

## R. What still needs a real phone, an account or a server

| What | Needs |
|---|---|
| The app starts on an iPhone | a new build |
| Smoothness at 60, 90 and 120 Hz, warmth, battery | iPhone with 60 Hz, iPhone Pro, Android with 90 or 120 Hz |
| Touch: throwing, dragging, drawing, moving the map, the keyboard | iPhone and Android |
| Vibration, sound, camera for QR codes, sharing | iPhone and Android |
| Widget and Quick Actions on iOS | iPhone |
| Sign in with Apple | Apple's setup on staging, then an iPhone |
| Sign in with Google | iPhone and Android with the right signing key |
| Rooms over mobile networks, with the app in the background | two or more phones, staging |
| Mails with a code | the mail sender on staging, missing today |
| Purchases, restore, refund | store products, RevenueCat, sandbox accounts |
| Ads and rewards | AdMob units, a registered test phone |
| Friends, groups, stories between two people | two accounts on staging |
| The new database migration on staging | your approval |
| VoiceOver, TalkBack, very large text | iPhone and Android |

The exact steps are in `docs/DEVICE_TEST_REQUIREMENTS.md`.

## S. Skills used

| Skill | For what |
|---|---|
| Superpowers: Systematic Debugging | cause before fix, for every defect |
| Superpowers: Test-Driven Development | a failing test first; the exceptions are marked in section P |
| Superpowers: Verification Before Completion | the last full run after the last change |
| Superpowers: Dispatching Parallel Agents, Subagent-Driven Development | ten investigators with separate areas; I checked their results and joined them |
| Superpowers: Requesting Code Review | read in part, for the review of the joined changes |
| mobile-native | touch, safe areas, status bar, scrolling |
| UI UX Pro Max, Humanizer | read in part: contrast, sizes to hit, wording |
| ponytail (ultra) | smallest complete change |

## T. How ready it is

| Area | Assessment |
|---|---|
| Build 8, the next TestFlight build on staging, for you alone | **NO-GO at the moment**, five conditions below |
| First Android test build | **NO-GO at the moment**, same conditions |
| Testers from outside | not yet: first your own test on an iPhone, the privacy page, the mail sender and Sign in with Apple on staging |
| Purchases, ads, challenges, Season 1 | built and tested here, never with the real services. They stay off. OP-3 comes before ads |
| Production | not yet: 40 more migrations, the server functions and the store products are still to come, and OP-1 and OP-3 (section Q) are open |

### Conditions for build 8

1. **Approved and committed on 2026-12-23**, with the five changes in behaviour of section P8 (decision 1). Settled as soon as GitHub's checks are green on these commits (pull request 268).
2. **Settled on 2026-12-23:** the rule for Horse Race with 12 rows stays (decision 23), so the high defect G2-1 stays corrected.
3. **Settled on 2026-12-23:** a phone waits up to 10 minutes for its host (decision 8), so the high defect R3 stays corrected.
4. **Settled on 2026-12-23:** the two server functions are on staging (decision 3), so AD-1 is closed there. Ads stay off.
5. **Settled on 2026-12-23, for build 8 only:** you accept what is left of PF-1 (Party: first five seconds 57 to 60 instead of always 60) as a known minor limitation of this private test build on staging. The 60 FPS baseline is not reached with that, and PF-1 stays partly unresolved. After build 8 Party is measured on your iPhone and judged again. This is no approval for testers from outside or for production.

### What only you can decide

The three open issues OP-1 to OP-3 stand in section Q with a recommendation each. They have no decision number, and none blocks build 8.

**Before or with the next build**

| # | Question | My recommendation |
|---|---|---|
| 1 | May these changes be committed and pushed? | **Approved on 2026-12-23**, as several commits by area, without the migration of decision 2 |
| 2 | May migration `20270111000000` go to staging? It fixes DB-1 to DB-5 | Yes, before the first test with friends |
| 3 | May two server functions go to staging again: `admob-ssv` (AD-1 to AD-3) and `revenuecat-webhook` (DB-6)? | **Approved and done on 2026-12-23**, without 2, which they don't need |
| 4 | Old backups on the server still hold private room keys (R7) | Remove that one entry from every backup, with a small migration |

**Before testers from outside**

| # | Question | My recommendation |
|---|---|---|
| 5 | Someone leaves for good: many room games stop, although the text says "The others keep playing" | One shared button for the host: "Skip" or "Remove" |
| 6 | The free Pub Quiz on one phone has no real end | A free "End the quiz" button |
| 7 | The owner of a group leaves it with the first tap on "Leave the group". Every other member is already asked "Tap again" | Ask the owner too |
| 8 | **Side effect of the fix for R3, already in the code:** a phone waits up to 10 minutes for a missing host, so an old tab of a closed room shows "Reconnecting" that long. Before the audit it showed an error at once, but a guest who restarted while the host was briefly away was out for good | Keep the 10 minutes and the reconnection protection. **Approved on 2026-12-23.** Later improvement: `docs/HANDOVER.md`, section 5, no. 16 |
| 9 | "Reset stats" clears this phone only while sync is on | Clear the account too, and say so |
| 10 | White text on red buttons is hard to read (3.25:1 to 3.55:1) | The red `#d92d20` |
| 11 | A widget or link leaves a running one-phone game without asking | Ask, as the back button does |
| 12 | A second quick tap still counts in Pigs, 5000, Luck of the Irish and 21 | The same 0.6 s guard as elsewhere |
| 13 | "Republik China" in the German place names | "Taiwan" |
| 14 | Android copies app data into Google's backup | Switch it off: `allowBackup: false` |

**Before the store release**

| # | Question | My recommendation |
|---|---|---|
| 15 | With ads off, Google's consent and ad code still starts | Start it only when ads are on |
| 16 | A `production` build doesn't check its server address | Stop the build if it isn't the production address |
| 17 | Season XP can fall when a guest signs in | Keep the account's first day; before Season 1 |
| 18 | Reported stories: text and author stay stored | Name a period in the privacy text |
| 19 | The e-mail address of an account can't be changed | Fine for the first release |
| 20 | "Make a backup code" says on the button that the old code stops working, but one tap already ends the old code | Optional: ask first if a code exists |
| 21 | A failing sync says nothing | One line in Settings |
| 22 | Number Flip counts every round, Horse Race every race of a championship as a finished game, with coins | Only the last one. This touches the economy, so I changed nothing |
| 23 | Rare rules I had to settle: Rat Screw (out is out), Color Clash (the first one out wins), Horse Race with 12 rows (turned cards are shuffled), three double cards removed | Keep. **Approved on 2026-12-23, all four** |
| 24 | Smaller texts: Pigs bonus, 5000 teams, "Points" in Who Drinks, one German quiz question | I send you the wording |

A few rarer cases (the same name twice, a join link while in another room, a second phone writing up to an hour after a deletion, one best score for all rule sets in Accordion) can wait.

## The 14 questions before a build

1. **Is the cause of the build 7 crash proven independently?** Yes, on the real build (section B).
2. **Does the fix remove the cause?** Yes. The placeholder is gone, and a broken script stops the build.
3. **Can the whole page and every script be read?** Yes, checked on the final page and all files of the website.
4. **Was the start tested as closely as possible?** Yes: WebKit, Chrome, Android's WebView in the real Android app. Not on an iPhone.
5. **Was every game exercised one by one?** Yes, 49 of 49 by tests, none on a phone. Cross Out was hardly touched in the browser.
6. **Were all built features tested?** All were looked at. Those that need real services only against stand-ins (section E).
7. **Is anything critical or high left?** In the app's code nothing known, as long as the fixes for G2-1 (decision 23) and R3 (decision 8) stay in. On staging neither: AD-1 is corrected there since 2026-12-23. Production has none of these functions yet.
8. **What is important and only simulated?** Sign-in with Apple and Google, purchases, ads, rooms over the real servers, the iOS widget.
9. **Were all checks repeated after the last fix?** Yes (section N).
10. **What is impossible without another build?** Everything in section R that needs an iPhone, above all the start itself.
11. **Were all recognisable causes of stutter looked at?** Yes, as far as this Mac shows them (section O). The two in Party are removed on this Mac; a smaller one is left (PF-1).
12. **Is the 60 FPS baseline met?** No. On this Mac Party misses it in some runs in its first five seconds (PF-1), Quiz Board, Double Trouble and Geography Bee slightly. On a phone nothing is measured.
13. **Was 120 Hz examined without false promises?** Yes. Nothing is claimed as verified.
14. **Is it written down which checks need real 60, 90 and 120 Hz phones?** Yes (sections O and R).

**Result: NO-GO for build 8 until condition 1 above is settled: GitHub's checks green on the commits. The build itself needs your separate approval. Nothing was started.**
