# Feature inventory and release readiness

Every feature of Prost Hub and how far each one has been proven. As of 2026-12-22, branch `claude/dice-rewards`.

**Nothing is finished yet: no feature has a recorded test on a physical phone.** The first public launch scope is not decided. It is decided after this table is green, and it only decides what the public sees first. No feature is dropped.

## Rules

A feature is finished only when every column that applies to it says yes.

| Column | Yes means |
| --- | --- |
| Built | The feature is complete in the code, in English and German |
| Local | Automated tests pass and it was used in a browser, or its SQL ran on a local database |
| Staging | It worked against the hosted project `prost-hub-staging` with real calls. Rows invented in SQL do not count as yes |
| Real service | The outside service it needs (Supabase Realtime, Apple, Google, RevenueCat, AdMob, an e-mail sender) really answered. A fake is never a yes |
| iPhone | It passed on a physical iPhone, `docs/DEVICE_TEST_REQUIREMENTS.md` |
| Android | It passed on a physical Android phone, the same document. A pass on one never counts for the other |

Values: `yes`, `part` (some of it, the last column says what is missing), `no`, `n/a` (does not apply).

- **Hidden is not finished.** A feature that is switched off, needs a server row or is behind a menu keeps its row here.
- A change to a finished feature sets the columns it can affect back to `no`.
- Whoever runs a test writes the date and the build into the document that describes it, then changes the value here.

## Summary

| Area | Built | Before it can be finished |
| --- | --- | --- |
| 48 games | all 48 | Phones. The 26 room games also need rooms over the real Supabase Realtime |
| Planned games | 0 of 2 | Crepet and Summit wait for decisions |
| App shell, home screen, settings | yes | Phones |
| Accounts | yes | E-mail sender, Apple, Google, phones |
| Friends | yes | Accounts, two phones |
| Progress, achievements, Dice | yes | Real days and weeks, phones |
| Challenges, seasons, shop items | server and screens yes, content partly | Season 1 content, shop items, a way to test with time passing |
| Purchases and Premium | yes, some Premium extras not built | RevenueCat, both stores |
| Ads | yes | A staging AdMob unit, both platforms |
| Widgets, shortcuts, links | yes | Phones. Android's widget and links were tried in the emulator, iOS's only compiled |

## Games

All 48 are visible in the app and need no switch. "Unit tests; browser click-through" means an automated run that starts the game and taps through it. It does not judge how the game feels.

| # | Game | Played on, players | Built | Local | Staging | Real service | iPhone | Android | Evidence | Missing besides phones |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | Bus Driver (`bus-driver`) | one phone and room, 2+ | yes | yes | no | no | no | no | Browser: rooms, hidden cards | Names no winner (the game has none) |
| 2 | Pants Down (`hose-runter`) | room, 2 to 8 | yes | yes | no | no | no | no | Room logic tests, two-phone browser run |  |
| 3 | Kings Cup (`kings-cup`) | one phone, 2+ | yes | yes | no | n/a | no | no | Unit tests; browser click-through |  |
| 4 | Rulebreaker (`klatschen`) | one phone, 2+ | yes | yes | no | n/a | no | no | Unit tests; browser click-through |  |
| 5 | F*ck the Dealer (`fuck-the-dealer`) | room, 2+ | yes | yes | no | no | no | no | Browser: whole room game (3.8b) | Names no winner (the game has none) |
| 6 | 5000 (`five-thousand`) | one phone and room, 2+ | yes | part | no | no | no | no | Room logic tests; browser on one phone only | No browser run of a room on record; team wins name no winner |
| 7 | Max (`maexchen`) | one phone, 2+ | yes | yes | no | n/a | no | no | Unit tests; browser click-through |  |
| 8 | Pigs (`schweinerei`) | one phone, 2+ | yes | yes | no | n/a | no | no | Unit tests; browser click-through |  |
| 9 | Speed (`speed`) | room, 2+ | yes | yes | part | no | no | no | Browser: two phones to the end screen, EN and DE, both rule sets | Relay teams name no winner; Spit mode has its own row in the room plan |
| 10 | Palace (`palace`) | room, 2 to 5 | yes | part | no | no | no | no | Room logic tests | No browser run of a room on record |
| 11 | President (`president`) | room, 3 to 6 | yes | yes | no | no | no | no | Browser: four phones, random taps | Names no winner to the server (open-ended) |
| 12 | Fool (`arschloch`) | room, 2 to 8 | yes | yes | no | no | no | no | Browser: four phones, random taps | Names no winner to the server (the game only has a loser) |
| 13 | Horse Race (`horse-race`) | one phone, 2+ | yes | yes | no | n/a | no | no | Unit tests; browser click-through |  |
| 14 | Trash (`trash`) | one phone and room, 2 | yes | yes | no | no | no | no | Browser: whole room game (3.8b) |  |
| 15 | Who Drinks? (`who-drinks`) | one phone, 2+ | yes | yes | no | n/a | no | no | Unit tests; browser click-through |  |
| 16 | Princess/King Treatment (`princess-treatment`) | one phone, 3+ | yes | yes | no | n/a | no | no | Unit tests; browser click-through |  |
| 17 | He’s a 10/10, but… (`ten-but`) | one phone, 3+ | yes | yes | no | n/a | no | no | Unit tests; browser click-through |  |
| 18 | Party (`party`) | one phone, 2+ | yes | yes | no | n/a | no | no | Unit tests; browser click-through |  |
| 19 | ERS (`rat-screw`) | room, 2 to 8 | yes | yes | no | no | no | no | Browser: four phones, random taps |  |
| 20 | Color Clash (`color-clash`) | room, 2 to 10 | yes | yes | no | no | no | no | Browser: four phones, random taps |  |
| 21 | Spellbound (`spellbound`) | room, 3 to 6 | yes | yes | no | no | no | no | Browser: whole room game (3.8b) |  |
| 22 | Number Flip (`number-flip`) | one phone, 1+ | yes | yes | no | n/a | no | no | Unit tests; browser click-through |  |
| 23 | Mega Tic Tac Toe (`mega-ttt`) | one phone, 2 | yes | yes | no | n/a | no | no | Unit tests; browser click-through |  |
| 24 | Beat the Deck (`beat-the-deck`) | one phone, 1 | yes | yes | no | n/a | no | no | Unit tests; browser click-through |  |
| 25 | Accordion (`accordion`) | one phone, 1 | yes | yes | no | n/a | no | no | Unit tests; browser click-through |  |
| 26 | 4er (`vierer`) | room, 4 | yes | yes | no | no | no | no | Browser: four phones, random taps |  |
| 27 | Pub Quiz (`pub-quiz`) | one phone and room, 1+ | yes | yes | no | no | no | no | Browser: three phones |  |
| 28 | Spin the Bottle (`spin-bottle`) | one phone, 1+ | yes | yes | no | n/a | no | no | Unit tests; browser click-through |  |
| 29 | Quiz Board (`quiz-board`) | one phone and room, 2+ | yes | yes | part | no | no | no | Browser: three phones |  |
| 30 | Geography Bee (`geo-bee`) | one phone and room, 2+ | yes | yes | no | no | no | no | Browser: three phones, world map only | City rounds in a room; names no winner |
| 31 | Dice Roulette (`dice-roulette`) | one phone, 2+ | yes | yes | no | n/a | no | no | Unit tests; browser click-through |  |
| 32 | Cross Out (`cross-out`) | room, 2+ | yes | part | no | no | no | no | Room logic tests | No browser run of a room on record |
| 33 | Rows (`double-trouble`) | one phone, 2 to 10 | yes | yes | no | n/a | no | no | Unit tests; browser click-through |  |
| 34 | Ready Steady Go (`ready-steady-go`) | one phone, 3+ | yes | yes | no | n/a | no | no | Unit tests; browser click-through |  |
| 35 | Luck (`luck-of-the-irish`) | one phone, 2+ | yes | yes | no | n/a | no | no | Unit tests; browser click-through |  |
| 36 | War (`war`) | one phone, 2 | yes | yes | yes | n/a | no | no | Unit tests; browser click-through |  |
| 37 | Pairs (`pairs`) | one phone, 1 to 2 | yes | yes | no | n/a | no | no | Unit tests; browser click-through |  |
| 38 | Pantomime (`reverse-charades`) | one phone, 6 to 10 | yes | yes | no | n/a | no | no | Unit tests; browser click-through |  |
| 39 | Pizza Box (`pizza-box`) | one phone, 2 to 10 | yes | yes | no | n/a | no | no | Unit tests; browser click-through |  |
| 40 | King’s Corner (`kings-corner`) | room, 2 to 4 | yes | yes | no | no | no | no | Browser: three phones, EN and DE |  |
| 41 | Elevens (`elevens`) | room, 2 to 5 | yes | yes | no | no | no | no | Browser: three phones, EN and DE |  |
| 42 | 21 (`twenty-one`) | room, 3 to 7 | yes | yes | no | no | no | no | Browser: three phones to the winner, EN and DE |  |
| 43 | Gin (`gin`) | room, 2 to 6 | yes | yes | no | no | no | no | Browser: three phones, EN and DE |  |
| 44 | Six Stack (`six-stack`) | room, 2 | yes | part | no | no | no | no | Browser: two phones, never reached the end screen | Play one to the end in a browser or on phones |
| 45 | Spoons (`spoons`) | room, 5 to 10 | yes | yes | no | no | no | no | Browser: five phones, EN and DE |  |
| 46 | Kemp’s (`kemps`) | room, 4 | yes | yes | no | no | no | no | Browser: four phones, EN and DE | Names no winner to the server (teams) |
| 47 | Low Tide (`low-tide`) | one phone and room, 2 to 8 | yes | yes | no | no | no | no | Browser: whole games on one phone with 2 to 8 players, three phones in a room, EN and DE | Earns nothing until `20270113000000_low_tide.sql` is applied |
| 48 | Who am I? (`who-am-i`) | room, 2 to 12 | yes | yes | no | no | no | no | Browser: rooms of three, four, six and eight phones to the end, EN and DE | Names no winner (the game has none). Earns nothing until `20270114000000_who_am_i.sql` is applied |

"Real service" for room games is a room whose messages go over the real Supabase Realtime. So far they went over a local test relay or a public test server.

**Planned, not built**

| Game | State |
| --- | --- |
| Crepet | Waits for the owner: where the starting cards lie (`docs/CREPET_LAYOUT.md`) |
| Summit | Waits for the owner: a more original design (`docs/SUMMIT_PROPOSAL.md`) |

## Playing together

| Feature | Built | Local | Staging | Real service | iPhone | Android | Visible, switch | Evidence and what is missing |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Rooms: open, join by code, QR code and link, lock, remove a player | yes | yes | no | no | no | no | visible | `src/net`, `docs/ROOM_SECURITY.md`. Room plan A1 to A19 |
| Sealed messages, private hands, safety code | yes | yes | no | no | no | no | visible | `docs/PHASE3_BATCH_3_7.md`, `3_8.md`. Room plan S1 to S6 |
| One verified session per room, with its winner | yes | yes | no | n/a | no | no | visible | `src/progress/roomSession.ts`. The winner by code (migration `20270108000000_session_seat_codes.sql`) works on staging over the API, 2026-12-22; no phone has played it. Room plan R1 to R10 |
| Room link in a staging build opens the app, never the public website | yes | yes | no | n/a | no | no | staging builds only | `webUrl` in `vite.config.ts`. `docs/STAGING_SETUP.md` |
| Color Alarm (Shot-o-Clock), alone and in rooms | yes | yes | n/a | no | no | no | visible | `src/shot`. The vibration needs phones |
| Crew: add, remove and rename players during a game | yes | yes | n/a | n/a | no | no | visible | Keyboard needs phones |
| Game Nights: play now, planner, repeat, running night | yes | yes | n/a | n/a | no | no | planner needs Premium | `src/hub/gameNights.ts` |
| Advanced Host Mode, session rules | no | no | no | no | no | no | not in the app | After the room test on phones, `PREMIUM_RELEASE_READINESS.md` H5 |

## App

| Feature | Built | Local | Staging | Real service | iPhone | Android | Visible, switch | Evidence and what is missing |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Age gate, home screen, All Games, search, favourites, folders | yes | yes | n/a | n/a | no | no | visible | FX-13 to FX-17 need phones |
| Splash and closing animations | part | yes | n/a | n/a | no | no | visible | P2-AI1 and P2-AI3 need phones. P2-AI2 (closing to the Android home screen) is not started, it needs a phone to see the problem |
| English and German | yes | yes | yes | n/a | no | no | visible | Tests compare both languages |
| Light, dark, custom background with cropping | yes | yes | n/a | n/a | no | no | visible | FX-12 |
| Animated backgrounds | no | no | n/a | n/a | no | no | not in the app | FX-22, waits for the owner |
| App icons: five to choose, four earned (100, 500, 1,000, 10,000 games) | yes | part | n/a | n/a | no | no | visible | Changing the icon only works in a native build |
| Offline play, games loaded on demand | yes | yes | n/a | n/a | no | no | visible | `docs/CODE_SPLITTING.md` |
| Vibration, screen stays on, share sheet, rate prost | yes | part | n/a | no | no | no | visible | Native. Rating on iPhone needs `EXPO_PUBLIC_APP_STORE_ID` |
| Screen readers | part | part | n/a | n/a | no | no | visible | Room plan A19, device requirements |
| Privacy policy page | part | yes | n/a | n/a | no | no | visible | `public/privacy.html` is still a template |

## Account and data

| Feature | Built | Local | Staging | Real service | iPhone | Android | Visible, switch | Evidence and what is missing |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Automatic guest with the first game | yes | yes | yes | yes | no | no | visible | `docs/STAGING_SETUP.md`, second round |
| Removing abandoned guests | yes | yes | no | n/a | n/a | n/a | run by hand | PGlite only |
| E-mail with code, password, forgotten password, change of address | yes | yes | no | no | no | no | visible | Needs a domain and an e-mail sender |
| Sign in with Apple | yes | yes | no | no | no | n/a | store app on iPhone | Needs the Apple capability and the provider in Supabase |
| Sign in with Google | yes | yes | no | no | no | no | store app, only with client ids | Needs the Google clients and the provider |
| Username | yes | yes | part | n/a | no | no | visible for accounts | Staging: rows rolled back only |
| Guest becomes an account; guest merged into an existing one | yes | yes | part | no | no | no | visible | Staging: rows rolled back only |
| Sign out | yes | yes | no | n/a | no | no | visible | |
| Delete account | yes | yes | part | no | no | no | visible | Staging has the older `delete-account`; it refused a guest as it should. No real account was ever deleted there |
| Apple access revoked when an account is deleted | yes | yes | no | no | no | n/a | needs four secrets | `supabase/functions/_shared/apple.ts`. Never tried with Apple |
| Delete my data | yes | yes | yes | n/a | no | no | visible | |
| Backup with a code, kept up to date | yes | yes | yes | n/a | no | no | visible | |
| Sync between two phones of one account | yes | yes | part | n/a | no | no | visible for accounts | Staging: rows rolled back only |
| CAPTCHA for new guests | yes | yes | no | no | no | no | off, build variables and dashboard | Prepared only, `docs/CAPTCHA.md`. Not needed for "finished" until the owner picks a provider |

## Friends

| Feature | Built | Local | Staging | Real service | iPhone | Android | Visible, switch | Evidence and what is missing |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Friends by code and username, requests, block | yes | yes | part | n/a | no | no | accounts only | Staging: rows rolled back only |
| Active now, with its privacy switch | yes | yes | no | n/a | no | no | accounts only | |
| Leaderboard, head to head | yes | yes | no | n/a | no | no | Premium | |
| Groups with their statistics, activity feed | server only | server only | no | n/a | no | no | not in the app | Taken off the Friends page on 2026-12-23 (owner: keep it simple). The server's functions are still there and nothing calls them |

## Progress and Dice

| Feature | Built | Local | Staging | Real service | iPhone | Android | Visible, switch | Evidence and what is missing |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Verified games, one-phone games | yes | yes | yes | n/a | no | no | visible | Real games of War in the web app |
| Achievements by number of games | yes | yes | part | n/a | no | no | visible | `first-game` really earned, the higher ones with invented rows |
| Room achievements (`room-first`, `friend-game`, `crew-6`, `friends-5`, `big-crew`, `people-25`) | yes | yes | part | n/a | no | no | visible | `room-first` by API with three guests, not yet from the app. `big-crew` and `people-25` also need an Apple or Google sign-in |
| Winning achievements (`win-1`, `wins-10`, `wins-50`) | yes | yes | no | n/a | no | no | visible | Needs migration 38 and three established accounts in one room, see Known gaps. `wins-50` also needs an Apple or Google sign-in |
| Dice wallet, history, account bonus | yes | yes | yes | n/a | no | no | visible | |
| Collecting a game's reward | yes | yes | yes | n/a | no | no | visible | `docs/STAGING_SETUP.md`, third round |
| Daily and weekly challenges | yes | yes | part | n/a | no | no | off: `private.challenge_rules.enabled` | Daily claim real, weekly with invented rows. A real change of day and week is untested. Room challenges need migration `20270109000000_room_challenge_participants.sql`, see Known gaps |
| Seasons and Season Pass | part | yes | no | no | no | no | off: no published season | Season 1's artwork and rewards are missing |
| Store and wallet | part | yes | part | n/a | no | no | visible | For Dice where `20270112000000` is applied: on staging since 2026-12-25, not in production. Without it looks and modes show as Premium. Buying on a real phone is not tested yet |

## Premium and purchases

| Feature | Built | Local | Staging | Real service | iPhone | Android | Visible, switch | Evidence and what is missing |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Paywall, locks, restore, manage subscription | yes | yes | no | no | no | no | visible | Needs RevenueCat and products in both stores |
| Premium modes, rules and packs in the games | yes | yes | n/a | no | no | no | Premium | The gates are frozen by `catalog.test.ts`. List in `PREMIUM_FEATURE_MATRIX.md` |
| Looks: card backs, tables, dice, wheels and others | yes | yes | n/a | no | no | no | Premium | |
| Presets, saving and sharing | yes | yes | no | n/a | no | no | Premium | |
| No Ads | yes | yes | no | no | no | no | product | |
| Buying Dice, refunds | yes | yes | no | no | no | no | needs products | Names "500 Dice" or "500 Dice Coins" in the stores: owner |
| Webhook and `sync-entitlements` | yes | yes | part | no | n/a | n/a | server | Deployed on staging without a valid call |
| Premium profile styling | no | no | no | n/a | no | no | not in the app | Owner |
| Avatar and sound packs, loadouts | no | no | no | n/a | no | no | not in the app | Owner |

## Ads

| Feature | Built | Local | Staging | Real service | iPhone | Android | Visible, switch | Evidence and what is missing |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Consent (Google's form, Apple's tracking question) | yes | part | n/a | no | no | no | store app; Apple's question only with an ad unit and without Premium or No Ads | |
| Advertisement after a game | yes | part | n/a | no | no | no | store app, not with Premium or No Ads | |
| Wheel of Luck advertisement | yes | yes | part | no | no | no | off: `private.ad_rules.enabled` | The callbacks on staging were simulated |
| Wallet advertisement, 5 Dice, three a day | yes | yes | no | no | no | no | off, the same switch | |
| Google's signed callback (`admob-ssv`) | yes | yes | part | no | n/a | n/a | server | A forged one was refused. A real one never arrived |

## Phone features

| Feature | Built | Local | Staging | Real service | iPhone | Android | Visible, switch | Evidence and what is missing |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Hub widget, small and medium | yes | part | n/a | n/a | no | n/a | iPhone home screen | Compiled in iOS builds 4 to 6, `docs/NATIVE_RELEASE_CHECKS.md` |
| Hub widget with four buttons | yes | part | n/a | n/a | n/a | no | Android home screen | Placed and tapped in the emulator |
| Shortcuts on the app icon | yes | part | n/a | n/a | no | no | both | iOS compiled only, Android registered and opened by link in the emulator |
| Links `prost://hub/...` and `prost://join/...` | yes | yes | n/a | n/a | no | no | both | |
| Season Pass page left of the first home page | yes | yes | no | n/a | no | no | visible with a season | P6-C |
| Menu to arrange home screen widgets, albums of four games (P6-A) | yes | yes | n/a | n/a | no | no | visible | Hold an empty spot, then the + next to Done. Tried in Chromium and in Safari's engine |
| Stories: a picture or video with texts, widget with rings (P6-B) | yes | yes | no | no | no | no | accounts with a friend code; posting fails until the server part is there | Needs `20270115000000_story_media.sql` with its bucket and the new `delete-account`. Tried in Chromium and Safari's engine against a stand-in server; Supabase Storage itself never. Nobody has a screen to look at reported stories |
| Home indicator (P6-E) | no | no | n/a | n/a | no | no | not in the app | Owner |

## Known gaps

Found or confirmed while room sessions were connected. Only number 3 has been changed since; 1, 2 and 4 would change who earns what.

1. **A win needs three established accounts.** The server counts a win only when more than half of at least three accounts, each seven days old with five verified games, name the same winner. So two-player games never count towards `win-1`, `wins-10`, `wins-50` or `weekly-wins-2`.
2. **Some results name no winner:** team games, ties, Fool (only a loser) and President (open-ended). Players still get the game itself.
3. **The room challenges trusted the word "room".** Fixed in `20270109000000_room_challenge_participants.sql`, applied on staging and tested there on 2026-12-22, **not in production**: without it `daily-room-1` and `weekly-room-5` count a room nobody else was in. Do not switch challenges on where it is missing. What stays: one person with two phones and two guests is a room of two for the server, as for the room achievements. If the other player deletes their account before you claim, that room no longer counts.
4. **Phones that never report.** If half of a room closes the app before the end screen, nobody settles the win. The server has a call for it (`session_settle`), the app does not use it.
5. **One list for the public build does not exist yet.** Hiding a feature that is not finished (button, page and link) is a change in the code, to be made when the launch scope is decided. Friends, usernames and sync have no switch on the server either, see `docs/PRODUCTION_MIGRATION_PLAN.md`.
6. **Late calls around a sign-in merge.** Fixed in `20270110000000_late_calls.sql`, tested locally and on staging (`docs/STAGING_SETUP.md`, "Fifth round"), **not in production**: a store purchase reported during or after the merge was paid to the emptied guest and lost for the account, a shop purchase during it was not charged, a refund could deadlock with it, two phones syncing at once could hide a change from a third, and a game ending during "Delete my data" left rows behind. Apply it before the shop and purchases are switched on. Achievement rewards never had the gap: guests are not paid any. Still open: an ad watched as a guest and confirmed after the merge pays nobody.

## Decisions that are open

- The first shop items and Season 1's content.
- Crepet, Summit, Advanced Host Mode, Premium profile styling, avatar and sound packs, animated backgrounds, widget menu, home indicator: one by one.
- Domain and e-mail sender, legal page, Supabase's paid plan.
- Names of the Dice packages in the stores.
- How the stores' reviewers can test a purchase of Dice, since test purchases pay nothing in production.
- Whether two-player rooms should be able to win (gap 1).
