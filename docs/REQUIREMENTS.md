# Requirements and status

Every requirement from the owner's "prost fixes" notes and the six-phase master prompt, with the
phase it belongs to, its status and the evidence. The master prompt restates the notes, so each note
appears under the master prompt's letter; the few notes it did not restate are listed under
"Notes only" in Phase 2.

Statuses: NOT STARTED, ALREADY IMPLEMENTED — VERIFIED, PARTIALLY IMPLEMENTED, IN PROGRESS,
IMPLEMENTED — NOT VERIFIED, VERIFIED, BLOCKED.

"VERIFIED" here means unit tests plus a check in desktop Chromium. Nothing in this list was tested
on a phone, a simulator or an emulator. Items whose behaviour only shows on a device (native splash,
keyboard feel, Android animations) are IMPLEMENTED — NOT VERIFIED until someone checks them on one.

Commits are on `claude/phase2-game-fixes` unless a PR is named.

How far each feature is on the way to a release, with the results on iPhone and Android, is in `docs/FEATURE_READINESS.md`.

## Phase 1: foundation, renames, terminology, shared UI

Open, unmerged stack: [moritzherb/prost#263](https://github.com/moritzherb/prost/pull/263) ← [moritzherb/prost#264](https://github.com/moritzherb/prost/pull/264) ← [moritzherb/prost#265](https://github.com/moritzherb/prost/pull/265). Not redone in Phase 2.

| ID | Requirement | Status | Evidence |
|---|---|---|---|
| P1-01 | Schweinerei → Pigs, Beggar → Fool (Arschloch in German), Mäxchen → Max und Moritz (since the Build 8 fixes: Max), Egyptian Rat Screw → ERS, Klatschen → Rulebreaker; legacy ids and saved data kept | VERIFIED | #263, `i18n.test.ts`, rename tests |
| P1-02 | Rulebreaker: Kippen / Kip; pouring kept apart from drinking; literal clapping kept | VERIFIED | #263 |
| P1-03 | The 21 roll in Max (`maexchen`) is called Max in both languages | VERIFIED | #263 |
| P1-04 | No "•" as a separator between words; normal punctuation | VERIFIED | #264, `separators.test.ts` |
| P1-05 | Shared menus, modals and screen centring; Play Together, Host a Room, Collection & Studio centred (master 2-I) | VERIFIED | #265 |
| P1-06 | Shared status-bar behaviour | VERIFIED | #265 |
| P1-07 | Crew tiles balanced; name editing keeps the screen fixed; removing a member has no delay (master 2-G) | VERIFIED | #265 |
| P1-08 | End screens: content scrolls, bottom buttons stay (master 2-D) | VERIFIED | #265, 33-game sweep |
| P1-09 | Setup buttons, menus and dropdowns centred; no jumps when a dropdown opens; 5000 as the Who Starts? reference (master 2-E) | VERIFIED | #265 (`lib/fold.ts`), Horse and Pub Quiz checks in Phase 2 |
| P1-10 | Keyboard: screen stays still, no needless close button, Enter confirms (master 2-F) | IMPLEMENTED — NOT VERIFIED | #265; keyboard simulated in Chromium only |

## Phase 2: existing game fixes, global UX, Premium UI, ads

### A. Splash and loading

| ID | Requirement | Status | Evidence |
|---|---|---|---|
| P2-A1 | Icon sharp for the whole flight; no low-to-high quality swap | VERIFIED | 067b3fe: grows by `transform: scale` from a full-size picture; `launch.test.ts`; frame grabs |
| P2-A2 | Swoosh in and out evenly; no abrupt stop at the settle; shadow follows smoothly, no darker shadow before the idle bob | VERIFIED | 067b3fe: `swoosh` ease, slow drift instead of a stop, one shadow layer, one-frame hand-over to the bobbing icon |
| P2-A3 | No dark band over the clock; clock colour stays steady through the splash | VERIFIED | 1f1ab35: `holdIcons()` keeps the icon colour while a splash passes; native bars recorder showed no white→black→white; `themeColor.test.ts` |
| P2-A4 | No big static green die before the spinner; spinner as long as loading takes; no added delay | IMPLEMENTED — NOT VERIFIED | 66f759d: the page tells the store app when its turning die is drawn and the native splash hides then; native splash die sized to the page's die. Needs a native build and a device |

### B. Blur and search

| ID | Requirement | Status | Evidence |
|---|---|---|---|
| P2-B1 | Blur at once when the Hub opens, no sharp flash | VERIFIED | 4c673db: blur on its own layer with no fade-in; `homeLayers.test.ts`; frame grabs |
| P2-B2 | Hub blur fades as the last tile flies in; gone when it lands | VERIFIED | 4c673db: measured 1.00 at 150 ms, 0 at 550 ms |
| P2-B3 | Pulling search down: blur only, no brightness change | VERIFIED | 4c673db: pull veil and search sheet use the same blur and dim and swap in one frame |

### C. Home screen and App Library

| ID | Requirement | Status | Evidence |
|---|---|---|---|
| P2-C1 | Pull down in the App Library opens its search; the screen does not shift | VERIFIED | e66eca5; Chromium touch run |
| P2-C2 | Long-press an app in the App Library and drag it onto the home screen | VERIFIED | e66eca5, `useLibraryDrag.test.ts`; Chromium touch run. Works inside the app's own home screen; iOS's system home screen is out of reach of a web app |
| P2-C3 | Four search suggestions, a full row | VERIFIED | 213d8a5, `recent.test.ts` |

### D, E, G, I

Done in Phase 1 (P1-05, P1-07, P1-08, P1-09). Not redone.

### F. Keyboard

| ID | Requirement | Status | Evidence |
|---|---|---|---|
| P2-F1 | Shared keyboard behaviour | ALREADY IMPLEMENTED — VERIFIED | P1-10 |
| P2-F2 | X to dismiss the keyboard in the Kings Cup writer | IMPLEMENTED — NOT VERIFIED | 984f790; the X closes the writer. Keyboard feel needs a device |

### H. Quit dialogs

| ID | Requirement | Status | Evidence |
|---|---|---|---|
| P2-H1 | Party: no Back to Menu; Quit game and Keep playing only, Titanic spacing | VERIFIED | 6aea7ef |
| P2-H2 | Same spacing in every quit dialog | ALREADY IMPLEMENTED — VERIFIED | One shared dialog in `screens/Play.tsx` and `screens/OnlinePlay.tsx` |

### J–P. Single items

| ID | Requirement | Status | Evidence |
|---|---|---|---|
| P2-J1 | Party pawn icon in its parts with even gaps | VERIFIED | 6aea7ef |
| P2-K1 | Tic Tac Toe: board and rules behind an icon next to X; X/O swap as a grey box | VERIFIED | 3d859d3 |
| P2-L1 | Dice Roulette: one grey die in the setup | VERIFIED | 5dc8514 |
| P2-L2 | Beer handle clear of the beer; same frosted inside rim on every glass (also AG) | VERIFIED | 5dc8514; screenshots of every glass |
| P2-M1 | Quiz Board: the referee sees the answer as soon as someone buzzes | VERIFIED | 90360d8 |
| P2-N1 | "We know the games" hides tips and tutorials, keeps what is needed to play | VERIFIED | 276fd9d (the six games that still showed tips), `knowsGames.test.tsx`; the others already used `knows()` |
| P2-O1 | Rate prost opens the store review page; native sheet as fallback | IMPLEMENTED — NOT VERIFIED | 49c8b58, `mobile/src/review.test.ts`. iOS needs `EXPO_PUBLIC_APP_STORE_ID` set (docs/STORE.md); needs a native build |
| P2-P1 | Spin the Bottle: a Premium mode that gives a question, dare or task; original mode unchanged | VERIFIED | f726fba: new gate `spin-bottle.prompts` (asked for), `logic.test.ts`, `catalog.test.ts`; paywall shown to free users in Chromium |

### Q. Achievements

| ID | Requirement | Status | Evidence |
|---|---|---|---|
| P2-Q1 | Achievements progress (tracking, recording, persistence, completion, UI) | BLOCKED | Production has none of the migrations, so the session and achievement functions do not exist there. Client paths checked and fine. Applying the migrations is a production change for the owner. See `docs/ACHIEVEMENTS_AUDIT.md` |
| P2-Q2 | Staged milestones: Finish 500 and 1,000 games | IMPLEMENTED — NOT VERIFIED | Owner decision E10: `games-500` and `games-1000` from verified plays, once (`20261229000000_achievement_rewards.sql`, PGlite tested). Every verified game counts toward them, with no daily limit (owner decision, `20270105000000_achievement_games_uncapped.sql`, superseding `20270104000000_achievement_game_cap.sql`). Names, titles and 500 XP each approved in the final owner decisions (Regular / Regular Player, Veteran / Veteran; `20270101000000_owner_decisions.sql`); not in production |

### R–AH. Game items

| ID | Requirement | Status | Evidence |
|---|---|---|---|
| P2-R1 | Bus Driver: random dealer as a grey box | VERIFIED | 9c0ca18 |
| P2-R2 | Pyramid result: driver ringed green, cards left only | VERIFIED | b48bd1b, `PyramidResult.test.tsx` |
| P2-R3 | Ride setup: head fixed, list scrolls; Daily challenge last | VERIFIED | af077b7, `BusRideSetup.test.tsx` |
| P2-S1 | Kings Cup: Rules & Deck under the ring | VERIFIED | 984f790 |
| P2-S2 | Rule sheets close by swipe evenly, in every game | VERIFIED | 984f790 |
| P2-S3 | Set a Rule, Pick a mate under the ring, above Next; up top while writing | VERIFIED | 984f790 |
| P2-S4 | Writer stays put with the keyboard; X to close | IMPLEMENTED — NOT VERIFIED | 984f790; device needed for the keyboard |
| P2-S5 | Rule, mate and Queen displays wait for the card to turn | VERIFIED | 984f790 |
| P2-S6 | Queen display never flashes green | VERIFIED | 984f790 |
| P2-S7 | Last King's crown about 5% earlier | VERIFIED | 984f790 |
| P2-S8 | End screen centred | VERIFIED | 984f790 |
| P2-S9 | Add or remove crew mid-game without a restart, turn order kept | VERIFIED | 984f790, tests |
| P2-S10 | Random category ideas | VERIFIED | 984f790 |
| P2-T1 | Rulebreaker: no table design in the setup | VERIFIED | d5002be |
| P2-U1 | 5000: Random Pick as a grey box | VERIFIED | 9c0ca18 |
| P2-U2 | Timed Next after Banked | VERIFIED | 9b01cb6, `NextButton.test.tsx` |
| P2-U3 | Win animation over the board, no page jump | VERIFIED | ef9b6c7 |
| P2-U4 | Custom goal shown in the win (10,000, not 5000) | ALREADY IMPLEMENTED — VERIFIED | `fmt(target)` already; existing tests |
| P2-V1 | Pigs: Random Pick as a grey box | VERIFIED | 9c0ca18 |
| P2-V2 | Pigs: no table menu in the setup, pigs menu kept | VERIFIED | bd05800 |
| P2-V3 | Nose and tail right in every formation; tail attached | VERIFIED | 1897e37, `Pigs.test.tsx`, grid of every pose |
| P2-V4 | Grey timed Next | VERIFIED | 9b01cb6 |
| P2-V5 | Snout sniffs the points into the pen | VERIFIED | 1897e37 |
| P2-W1 | Horse: Random for rest as a grey box | VERIFIED | 9c0ca18 |
| P2-W2 | Mode dropdown no longer moves And they're off | VERIFIED | Phase 1 fold fix plus the 60 px button height, `Racer.test.tsx` |
| P2-W3 | Side card turn is its own tap, then the Ace moves | VERIFIED | 502311b, `logic.test.ts` |
| P2-W4 | Auto mode keeps time | VERIFIED | 502311b |
| P2-X1 | Trash: Who starts? like 5000; random dealer under Players | VERIFIED | 9c0ca18 |
| P2-X2 | "Fits nowhere" in red | VERIFIED | 719152f |
| P2-X3 | Crew keyboard in game | IMPLEMENTED — NOT VERIFIED | Shared handling from P1-10 |
| P2-Y1 | Who Drinks: shorter spin with many players | VERIFIED | 6f18a37 |
| P2-Y2 | Action board fixed on top, resizes, never scrolls | VERIFIED | 6f18a37, `WhoDrinks.test.tsx` |
| P2-Y3 | Sheets no longer push Spin again off screen, in any game | VERIFIED | 6f18a37 (`html.sheet-open`) |
| P2-Z1 | Princess/King and 10/10: Save and Share decks removed | VERIFIED | 978b925. This removed the Premium presets for these two games, as asked |
| P2-AA1 | Party: + Custom board ring brief, editor opens at once | VERIFIED | 236fec0 (120 ms), `play.test.ts` |
| P2-AA2 | Party: keyboard does not move the layout | IMPLEMENTED — NOT VERIFIED | Shared handling from P1-10 |
| P2-AA3 | Bridge crossed before Roll again appears | VERIFIED | 236fec0 |
| P2-AA4 | Ace chip shows the card | VERIFIED | 236fec0 |
| P2-AA5 | No Back to Menu on X | VERIFIED | P2-H1 |
| P2-AB1 | Number Flip: 4 players and Survival swapped | VERIFIED | 5e39988, `setupScreens.test.tsx` |
| P2-AB2 | Number Flip setup centring audited | ALREADY IMPLEMENTED — VERIFIED | Uses the shared centred setup from #265 |
| P2-AB3 | No new Custom Scoring | VERIFIED | none added; `catalog.test.ts` |
| P2-AC1 | Tic Tac Toe (same as K) | VERIFIED | P2-K1 |
| P2-AD1 | Beat the Deck: Played cards switch above the 5, 9 or 12 places | VERIFIED | 19bb9e1, `setupScreens.test.tsx` |
| P2-AE1 | Pub Quiz: no "Free: …" text under the pickers | VERIFIED | f9a7391 |
| P2-AE2 | Pub Quiz: Mode dropdown does not move Start the quiz | VERIFIED | Phase 1 fold fix |
| P2-AF1 | Geo Bee: country list shorter and scrollable | VERIFIED | 3e3479f |
| P2-AF2 | Round end fits the answer and every pin | VERIFIED | 3e3479f |
| P2-AF3 | No close-up flash before the whole map | VERIFIED | 3e3479f |
| P2-AF4 | Round and end screens centred | VERIFIED | 3e3479f |
| P2-AF5 | No glitch when a round starts or players switch | VERIFIED | 3e3479f |
| P2-AG1 | Dice Roulette glass artwork (same as L2) | VERIFIED | P2-L2 |
| P2-AH1 | Rulebreaker pop-art over the whole background | VERIFIED | d5002be |

### AI. Android

| ID | Requirement | Status | Evidence |
|---|---|---|---|
| P2-AI1 | Icon grows out of the round launcher icon without a jump | IMPLEMENTED — NOT VERIFIED | 9007ebb: on Android the splash shows the adaptive icon's own die at the launcher scale (288 dp slot), so the zoom does not shrink it; `mobile/src/splash.test.ts`. Needs a native build and a device |
| P2-AI2 | Closing back to the home screen animates cleanly | NOT STARTED | The close animation is drawn by the launcher from the app window; nothing in the app config changes it. Needs a device to see what goes wrong |
| P2-AI3 | Closing the Hub without a stutter | IMPLEMENTED — NOT VERIFIED | 5201b7f: no page-wide rescans each frame (60 per close before), one layout pass at the tap. Chromium with 6x CPU slowdown: longest frame 117–133 ms → 33–67 ms. Needs an Android phone |

### AJ. Premium UI and ads

| ID | Requirement | Status | Evidence |
|---|---|---|---|
| P2-AJ1 | Locks shown where gates exist, one look, paywall on tap; nothing unlocked by accident | VERIFIED | c9e042a, `PremiumLock.test.tsx`, `catalog.test.ts` (93 gates frozen), Free/Premium audit in EN and DE |
| P2-AJ2 | No banners anywhere; post-game interstitial only, caps unchanged; Premium and No Ads suppress it | VERIFIED | 2fbfbaf, `mobile/src/ads.test.ts` |
| P2-AJ3 | No change to prices, entitlements, RevenueCat or production | VERIFIED | none made |

### Notes only (not restated in the master prompt)

| ID | Requirement | Status | Evidence |
|---|---|---|---|
| P2-N-01 | Cross Out: circling the right number counts | VERIFIED | e5e27f8 |
| P2-N-02 | Titanic: Full glass mode removed | VERIFIED | 73aff17, `Titanic.test.tsx` |

## Phase 3: game Premium features and new games

Plan: `docs/PHASE3_PLAN.md`. Approved so far: 3.0 (code splitting) and 3.1 (Premium audit). The game batches wait until 3.0 and 3.1 are reported. Rule decisions Q1 to Q20 are approved; Crepet and Summit stay blocked.

| ID | Requirement | Status | Evidence |
|---|---|---|---|
| P3-0 | Games load on demand; offline, ids, deep links and registry order kept; no loading flash; load error with retry | Implemented, awaiting simulator/device verification | `docs/CODE_SPLITTING.md`, `src/games/lazy.test.tsx`, `src/lib/serviceWorker.test.ts`, `src/lib/appBuild.test.ts`, browser checks |
| P3-A | Pigs dice mode (1 or 2 dice, bank or keep rolling, a 1 loses the unbanked turn; 5 to 20 rounds, the most points win) | Implemented, awaiting simulator/device verification | Batch 3.2 (`docs/PHASE3_BATCH_3_2.md`): `src/games/schweinerei/dice.ts` and tests, English and German, browser play-through to the end screen |
| P3-B | Ready Steady Go (3+ players, roles reset after the third 6) | Implemented, awaiting simulator/device verification | Batch 3.2 (`docs/PHASE3_BATCH_3_2.md`): logic and unit tests, English and German, browser play-through to the end screen; no verified XP until the catalog migration is approved |
| P3-C | Pizza Box / Pizzakarton | Implemented, awaiting simulator/device verification | Batch 3.4 (`docs/PHASE3_BATCH_3_4.md`): `src/games/pizza-box/logic.ts` and tests (the throw, hits, hand-drawn circles, full box), coin thrown by hand, English and German, browser play-through to a full box in four variants; catalog migration written, not in production |
| P3-D | 20 Words or Less / 20 Wörter oder weniger | Implemented, awaiting simulator/device verification | Batch 3.4 (`docs/PHASE3_BATCH_3_4.md`): `src/games/twenty-words/logic.ts` and tests (hint checks, the 20-hint limit, match result), two rounds with roles swapped, English and German, browser play-through in four variants; catalog migration written, not in production |
| P3-E | Pairs / Paare (was Memory) | Implemented, awaiting simulator/device verification | Batch 3.3 (`docs/PHASE3_BATCH_3_3.md`): `src/games/pairs/logic.ts` and tests, Solo best result, one or two decks, four of a kind, English and German, browser play-through in four variants; catalog migration written, not in production |
| P3-F | Gin (room game) | Implemented, awaiting simulator/device verification | Batch 3.5 (`docs/PHASE3_BATCH_3_5.md`): `src/games/gin/logic.ts` and tests (runs and sets, Ace high or low, seven-card run, stock reshuffle, Gin check, private views), English and German, three-phone browser room run with the wire checked for hidden cards; catalog migration written, not in production |
| P3-G | Reverse Charades / Umgekehrte Scharade (since the Build 8 fixes: Pantomime) | Implemented, awaiting simulator/device verification | Batch 3.4 (`docs/PHASE3_BATCH_3_4.md`): `src/games/reverse-charades/logic.ts` and tests (teams, word bowl, guesser rotation, 11-point win), 30-second turns, English and German, browser play-through in four variants; catalog migration written, not in production |
| P3-H | Summit / Gipfelsturm (working title, Phase 10-style) | Blocked pending approval: a more original design is requested | |
| P3-I | Crepet | Blocked pending approval: starting-card placement to be confirmed visually (Q8) | |
| P3-J | Luck of the Irish (since the Build 8 fixes: Luck / Glück) | Implemented, awaiting simulator/device verification | Batch 3.2 (`docs/PHASE3_BATCH_3_2.md`): logic and unit tests, English and German, browser play-through to the end screen; no verified XP until the catalog migration is approved |
| P3-K | Spoons (room game) | Implemented, awaiting simulator/device verification | `src/games/spoons/` (logic tests, private views); browser run with 5 phones in EN and DE; `docs/PHASE3_BATCH_3_6.md` |
| P3-L | War (with Flip for Both) | Implemented, awaiting simulator/device verification | Batch 3.3 (`docs/PHASE3_BATCH_3_3.md`): `src/games/war/logic.ts` and tests (wars, running out during a war, recycling, 52-card invariant), English and German, browser play-through to the end; catalog migration written, not in production |
| P3-M | King's Corner (room game) | Implemented, awaiting simulator/device verification | Batch 3.5 (`docs/PHASE3_BATCH_3_5.md`): `src/games/kings-corner/logic.ts` and tests (building down in alternating colours, Kings in corners, pile moves, private views), English and German, three-phone browser room run to a winner; catalog migration written, not in production |
| P3-N | Sevens Out | Implemented, awaiting simulator/device verification | Batch 3.2 (`docs/PHASE3_BATCH_3_2.md`): logic and unit tests, English and German, browser play-through to the end screen; no verified XP until the catalog migration is approved |
| P3-O | Elevens (room game) | Implemented, awaiting simulator/device verification | Batch 3.5 (`docs/PHASE3_BATCH_3_5.md`): `src/games/elevens/logic.ts` and tests (captures to 11, Queen and King pairs, Jack sweep, refills in fours, unclaimed middle, private views), English and German, three-phone browser room run to the end screen; catalog migration written, not in production |
| P3-P | 21 (room game) | Implemented, awaiting simulator/device verification | Batch 3.5 (`docs/PHASE3_BATCH_3_5.md`): `src/games/twenty-one/logic.ts` and tests (soft Aces, dealer draws to 17, ties, dealer wins when all others fold or bust, first to five, private views), English and German, three-phone browser room run to the champion screen; catalog migration written, not in production |
| P3-Q | Spit, as a mode of Speed | Implemented, awaiting simulator/device verification | Variant in Speed's setup (`src/games/speed/`), room capability `rules-spit-1`; Spit logic tests; browser run with 2 phones in EN and DE; `docs/PHASE3_BATCH_3_6.md` |
| P3-R | Kemp's (room game) | Implemented, awaiting simulator/device verification | `src/games/kemps/` (logic tests, private views, no penalty for wrong calls); browser run with 4 phones in EN and DE; open cases in `docs/PHASE3_BATCH_3_6.md` |
| P3-S | Double Trouble (since the Build 8 fixes: Rows / Reihen) | Implemented, awaiting simulator/device verification | Batch 3.2 (`docs/PHASE3_BATCH_3_2.md`): logic and unit tests, English and German, browser play-through to the end screen; no verified XP until the catalog migration is approved |
| P3-T | Six Stack / Sechserstapel (was James Bond; room game) | Implemented, awaiting simulator/device verification | `src/games/six-stack/` (logic tests, private views, one pile visible); browser run with 2 phones reached play but not the end screen; `docs/PHASE3_BATCH_3_6.md` |
| P3-U | Audit and finish existing game Premium features (Bus Driver roads and lengths, Kings Cup, Rulebreaker deck, Party boards, Number Flip, Pigs, Hose Runter) | Implemented and tested | Batch 3.1 audit: every gate matches the approved requirements, none changed or removed (`docs/PREMIUM_AUDIT_PHASE3.md`) |
| P3-U-HR | Hose Runter long-term stats as Premium (new gate, stored on the phone) | Implemented, awaiting simulator/device verification | `hose-runter.stats`; unit tests and a two-phone browser room run pass; cloud sync is Phase 4 (`docs/PREMIUM_AUDIT_PHASE3.md`) |
| P3-CAT | The four new 3.2 games in the server catalog (`private.games`) for verified XP | Implemented and tested (migration not in production) | `supabase/migrations/20261213000000_phase3_dice_games.sql`, checked in PGlite by `supabase/tests/verifiedSessions.test.ts`; applying it needs approval |
| P3-PRIV | Hidden hands stay on each player's own phone in every room game; no hidden cards in shared room state | Implemented, awaiting simulator/device verification | Batches 3.7 and 3.7b: every room message is sealed per phone (`src/net/seal.ts`) and seats are bound to device keys; President, Arschloch, Color Clash, Vierer, Rat Screw, Speed and Spit, Spellbound, Trash and Fuck the Dealer send each phone only what it may see (`src/net/table.ts`), and Bus Driver hides its deck, unturned pyramid and the ride's face-down cards (`hideBus`, `useShared` `hide`). `private.test.ts` per game; browser runs of the seven requested games and Bus Driver (`docs/PHASE3_BATCH_3_7.md`). Batch 3.8a: keys before any profile, the host's key fingerprint in the join link and QR code, the room's claim naming the host's key, safety code, room lock, strict message shapes, older apps kept out of private games; 30-check browser run with an attacker on the broker (`docs/PHASE3_BATCH_3_8.md`). Batch 3.8b: whole games played by bots through each phone's own screen in Speed, Spit, Spellbound and F*ck the Dealer, five rounds of Trash, Spit's fallbacks (a phone without Spit, an older app, an older host), reloads of guest and host, every opened message checked: 0 hidden cards received, 0 game messages in the clear. Batch 3.8c: Pub Quiz buzzers get no question or answer, Quiz Board players only the read-out part of the open clue and its answer once shown, Geography Bee players no other pin before the reveal (`private.test.ts` in each game; 17-check browser run). Limits in `docs/ROOM_SECURITY.md`: the host sees everything, a typed-code join relies on the rooms server |
| P3-CAT-35 | The four 3.5 games in the server catalog | Implemented and tested (migration not in production) | `supabase/migrations/20261216000000_phase3_hand_games.sql`, checked in PGlite by `supabase/tests/verifiedSessions.test.ts`; applying it needs approval |
| P3-CAT-36 | Six Stack, Spoons and Kemp's in the server catalog | Implemented and tested (migration not in production) | `supabase/migrations/20261217000000_phase3_live_games.sql`, checked in PGlite by `supabase/tests/verifiedSessions.test.ts`; applying it needs approval |

## Phase 4: accounts, Hub, social

| ID | Requirement | Status | Evidence |
|---|---|---|---|
| P4-A | Real accounts (email, social login, username and password) | PARTIALLY IMPLEMENTED | 4.1: usernames, account state and account deletion on the server (`20261218000000_accounts.sql`, `delete-account`), tested in PGlite and unit tests, not in production. 4.2: e-mail code sign-up and sign-in, optional password, recovery, username, sign-out, deletion in Settings (`src/net/account.ts`, `AccountSection.tsx`), unit tested; not run against a real Auth server. 4.3: Apple and Google through the store app (native modules, bridge, link or merge), unit tested, awaiting simulator/device verification and the owner's provider settings (docs/PHASE4_ACCOUNTS.md). 4.8: a new e-mail account picks a password right after its code |
| P4-B | Move anonymous accounts to real ones | PARTIALLY IMPLEMENTED | Upgrade in place keeps the same id; 4.1 adds the merge into an existing account (`account_merge_ticket`, `account_merge`), tested in PGlite, not in production. 4.2: the app makes the ticket before signing in and redeems it after, retrying on the next start; unit tested |
| P4-C | Profiles with real stats | PARTIALLY IMPLEMENTED | 4.4: verified stats (games, room wins and losses, achievements) on the Profile and a friend's totals in the friend sheet (`profile_stats` in `20261219000000_social_accounts.sql`, `src/hub/VerifiedStats.tsx`), PGlite and unit tested, not in production; checked in Chromium against a fake backend in English and German (4.7) |
| P4-D | Friends | PARTIALLY IMPLEMENTED | Friend codes and `20261208000000_social.sql`; 4.4 adds adding by username and usernames in the lists (`friend_add_username`), tested in PGlite, not in production; checked in Chromium against a fake backend in English and German (4.7); 4.8: friends and stories for accounts only (decision D1, `20261222000000_accounts_only_social.sql`), PGlite and browser tested, not in production |
| P4-E | Hub and social features | PARTIALLY IMPLEMENTED | Hub exists; 4.4 adds "active now" for friends with its own privacy switch (heartbeat, five-minute window), PGlite and unit tested, not in production; checked in Chromium against a fake backend in English and German (4.7) |
| P4-F | Stories | PARTIALLY IMPLEMENTED | 4.5: text stories with an optional game for friends, 24 hours, seen per viewer, green and grey ring row, report and block (`20261220000000_stories.sql`, `src/hub/Stories.tsx`), PGlite and unit tested, not in production; checked in Chromium against a fake backend in English and German (4.7). 2026-12-26 (owner, decision D2): a story is a picture or video with texts on it, no longer a text (`20270115000000_story_media.sql`, `src/home/StoryEditor.tsx`, `StoryViewer.tsx`, `src/lib/storyFile.ts`); written and tested locally, not applied anywhere, Supabase Storage itself not tried |
| P4-G | Cloud sync | PARTIALLY IMPLEMENTED | Backups table in production; sync migration not applied. 4.6: account sync per key (`20261221000000_account_sync.sql`, `src/net/accountSync.ts`): counters per device, history union, id lists merged, last change wins otherwise, applied at next start, restore-safe; PGlite and two-phone unit tests, not in production, not tried on real phones; the switch checked in Chromium against a fake backend (4.7); the sync itself only in unit tests |

## Phase 5: progression, Season Pass, Dice Coins, shop

| ID | Requirement | Status | Evidence |
|---|---|---|---|
| P5-A | Keep the XP system | PARTIALLY IMPLEMENTED | Server-side XP in `20261210000000_verified_sessions.sql`; not in production |
| P5-B | Season Pass | PARTIALLY IMPLEMENTED | Server, Season 1 seed script and pass page (`docs/PHASE5_ECONOMY.md` 5.3, 5.4). Season 1 stays unlaunched (E9): seasons are unpublished by default and invisible until the owner publishes one (`20261230000000_season_published.sql`); real rewards and dates open; Season 1 content, theme, dates and publishing are deferred until the owner approves them (final owner decisions); not in production |
| P5-C | Dice Coins | IMPLEMENTED — NOT VERIFIED | Wallet, ledger, history, merge and deletion (5.5), shop (5.6), two separate rewarded-ad systems (final owner decisions, `20270101000000_owner_decisions.sql`), coin packages `dice_coins_*` (E12), refunds recorded and taken back from unspent bought coins only (E14), sandbox purchases unpaid in production (E15, now also a `purchase_settings.environment` guard), refunds and merge duplicates that were already spent go to an admin review (`admin_economy_reviews`, `admin_review_resolve`). Tested locally (PGlite, real PostgreSQL 16 harness 89 of 89); no real Supabase, RevenueCat or store run; not in production |
| P5-D | Prost Shop | PARTIALLY IMPLEMENTED | Category prices as approved in E8, catalogue, buying, inventory, Use, merge and deletion (`docs/PHASE5_ECONOMY.md` 5.6, Corrections); for sale with `20270112000000_store_goods.sql`, on staging since 2026-12-25, not in production: 49 looks and the modes of 28 games, as the owner wished on 25 December 2026, prices partly waiting for approval (`docs/PHASE5_ECONOMY.md`, "Everything in the Store for Dice"); not in production |
| P5-E | Earning Dice Coins | PARTIALLY IMPLEMENTED | Verified games 5 / 10 / 15 and the first game of the day (5.5), no daily cap (E7), post-game ad with the wheel (E3), standalone "Watch an ad for coins" in the shop (verified accounts only, 5 Dice Coins per verified ad, at most 3 ads per UTC day, `20270102000000_standalone_ad_reward.sql`, `20270103000000_standalone_ad_verified.sql`), achievement Dice (E13, All Set! 100 Dice), daily 15 and weekly 50 challenges with a provisional pool of 9 (UTC resets, weeks Monday to Sunday; `challenge_rules.enabled` stays false until approved). No daily game-session limit (the proposed 100 per day was rejected). Session-length games still pay nothing (E5 open) |
| P5-F | Rewarded ads and multiplier wheel | IMPLEMENTED — NOT VERIFIED | Two separate systems (`docs/PHASE5_ECONOMY.md`, Final owner decisions). Wheel of Luck: one ad per finished game, multiplier rolled on the server before the ad from x2 50 %, x3 30 %, x5 20 % (x1 removed), base x (multiplier - 1) extra paid only by AdMob's verified callback, no limit or cooldown, no carryover. Standalone shop ad: verified accounts only (Apple, Google or a confirmed email; guests and unconfirmed email accounts get nothing, `20270103000000_standalone_ad_verified.sql`), 5 Dice Coins per verified ad (`20270102000000_standalone_ad_reward.sql`), at most 3 verified ads per player per UTC day (15 Dice), failed or unverified ads count nothing, own tickets and ledger source. Browser run with a fake backend 80 of 80 (EN and DE); `ad_rules.enabled` stays false until a release turns it on; no real AdMob run; not deployed, not in production Since `20270107000000_reward_claims.sql` a game's reward waits for Collect or its ad on the home screen (`docs/PHASE5_ECONOMY.md`, Collecting a game's reward); applied to staging on 2026-12-22 and verified there with simulated ad callbacks, not applied to production |
| P5-G | Premium and subscriptions | ALREADY IMPLEMENTED — VERIFIED | Existing; prices, products and entitlements unchanged (P2-AJ). 5.8 keeps coin packages out of the Premium sheet and proves Premium grants no coins (`docs/PHASE5_ECONOMY.md` 5.8) |
| P5-H | Ad policy | ALREADY IMPLEMENTED — VERIFIED | P2-AJ2 |
| P5-I | Security and economy integrity | PARTIALLY IMPLEMENTED | Server-side validation in the migrations, attack tests per batch, races on a real PostgreSQL (89 of 89 with the final owner decisions, the 5-coin standalone ad and the verified-only rule, including standalone ad limits and merge reconciliation), database-wide grants audit (`supabase/tests/grants.test.ts`, `docs/PHASE5_ECONOMY.md` 5.9, Corrections); not on a staging or production project |

## Phase 6: native features, widgets, polish

| ID | Requirement | Status | Evidence |
|---|---|---|---|
| P6-A | Widget Menu to customise the home screen | IMPLEMENTED | Holding an empty spot starts rearranging; the + next to Done adds widgets, the minus takes them off; albums of four games with a name of their own (`src/home/WidgetPicker.tsx`, `AlbumSheet.tsx`). Unit tests, Chromium and Safari's engine; not on real phones |
| P6-B | Story widget (rings, green when unseen) | PARTIALLY IMPLEMENTED | `src/home/Stories.tsx`; needs the server part of P4-F. Unit tests, Chromium and Safari's engine against a stand-in server; not on real phones |
| P6-C | Season Pass page left of the first home page, iOS and Android | IMPLEMENTED — NOT VERIFIED | `src/home/PassPanel.tsx`, browser runs in `docs/PHASE5_ECONOMY.md` 5.4; awaiting simulator and phone checks |
| P6-D | Native widgets and integrations | PARTIALLY IMPLEMENTED | iOS and Android: Hub widget and shortcuts on the icon are built in code (`mobile/widgets/HubWidget.tsx`, `mobile/plugins/withHubLinks.js`). iOS compiled in builds 4 to 6, Android never; no recorded test on a phone. Lock Screen and Today View are not built |
| P6-E | Home Indicator | NOT STARTED | |
| P6-F | Native animation and performance | PARTIALLY IMPLEMENTED | Android splash and Hub close in P2-AI |
| P6-G | Final release readiness | NOT STARTED | |

## Owner fixes list (December 2026)

Branch `claude/phase6-fixes`. "Browser" means a headless Chromium run against a local build with a fake backend and a fake Android bridge, EN and DE; no simulator, phone, real Supabase, AdMob or RevenueCat run.

| ID | Requirement | Status | Evidence |
|---|---|---|---|
| FX-01 | Names on screen in green when it is someone's turn or an action is due | IMPLEMENTED — NOT VERIFIED | `.bd-player-name`, `.turn-name`, `.pt-turn-name`, `.tr-status-name` use `--good-ink` (`src/styles/global.css`); seen in the Pigs turn screenshot; room-game headlines through `NextName` keep the accent colour |
| FX-02 | Accordion: softer row removal, cards visibly moving up one, end screen buttons fixed | IMPLEMENTED — NOT VERIFIED | FLIP animation of every moved pile (`src/games/accordion/Accordion.tsx`); end screens use the shared `.ended` layout |
| FX-03 | Beat the Deck: end screen buttons fixed, no scrolling | IMPLEMENTED — NOT VERIFIED | Browser: end box 600 of 600 px, no scroll (the `-20px` margin no longer applies on `.ended`) |
| FX-04 | Number Flip: round and end screen buttons fixed; sideways one/two dice buttons not stretched; no iOS long-press loupe | IMPLEMENTED — NOT VERIFIED | Browser: no document scroll at 390 x 664; `.nf-play.sideways .nf-one-btn` sizes; `-webkit-touch-callout: none` and `user-select: none` on `.nf-play`. The loupe needs an iPhone to confirm |
| FX-05 | Pigs: landing odds and all positions | IMPLEMENTED — NOT VERIFIED | `src/games/schweinerei/PigOdds.tsx` from `POSE_ODDS`, `TOUCH_ODDS`, `PIGGYBACK_ODDS`; browser screenshot EN |
| FX-06 | Pigs: a set number of rounds, most points wins (owner: 5 / 10 / 15 / 20, default 10, free for everyone; replaces the Premium points-to-win setting) | IMPLEMENTED — NOT VERIFIED | `newGame(..., rounds)`, `handOn()` in `src/games/schweinerei/logic.ts`, 26 tests; browser: 5 rounds played to the end EN and DE, ties name every leader |
| FX-07 | Pigs: end screen fixed buttons, no scrolling or panning sideways | IMPLEMENTED — NOT VERIFIED | Browser: page 664 of 664 px high, 390 of 390 px wide; the two end pigs fit (they ran off the right edge before) |
| FX-08 | Color Alarm: renamed, vibrates while it shows, earliest and latest asked again for another timer | IMPLEMENTED — NOT VERIFIED | `useAlarmBuzz` in `src/shot/ShotOClock.tsx`, `close(..., range)` in `src/shot/logic.ts` with a test. Vibration needs a phone |
| FX-09 | Button gaps in sheets the same everywhere (Language sheet and others) | IMPLEMENTED — NOT VERIFIED | Language, Party board naming and Mäxchen announce sheets put their button in the sheet's `action` slot, like every other sheet |
| FX-10 | Earned app icons: Bronze 100, Silver 500, Gold Medal 1,000, Diamond 10,000 finished games | IMPLEMENTED — NOT VERIFIED | Four icons in `mobile/assets/icons`, `expo-alternate-app-icons` entries in `mobile/app.config.ts`, Settings shows them locked until the achievement is unlocked (browser). The existing free icons stay. The lock is in the app only (cosmetic). The icons themselves need a new native build |
| FX-11 | games-10000 achievement, 500 XP | IMPLEMENTED — NOT VERIFIED | `supabase/migrations/20270106000000_games_10000.sql` (legendary and 500 XP like games-500 and games-1000, confirmed by the owner; the badge looks like theirs, the app draws every achievement the same way), rollback, `supabase/tests/achievementGames10000.test.ts`; PostgreSQL 16 harness 89 of 89; not applied to production (on staging since 2026-12-21) |
| FX-12 | Custom background: position the photo first, X to pick another | IMPLEMENTED — NOT VERIFIED | `PhotoCrop` wallpaper mode (`src/components/PhotoCrop.tsx`), browser screenshot EN and DE |
| FX-13 | Android: house button to the Hub in the search bar | IMPLEMENTED — NOT VERIFIED | `src/home/Launcher.tsx`; browser: the house opens `#/hub` |
| FX-14 | Android: a game opened from All Games splashes over the drawer | IMPLEMENTED — NOT VERIFIED | `.launch-veil` above sheets (z-index 1700); browser: the splash is on top 150 ms after the tap |
| FX-15 | Android: Done button over the keyboard for the All Games search | IMPLEMENTED — NOT VERIFIED | A Done bar follows `visualViewport` while the field is focused, and the Enter key says Done; browser: Done closes the keyboard focus. The keyboard itself needs a phone |
| FX-16 | Horse: track length shown when the section is folded | IMPLEMENTED — NOT VERIFIED | `data-fold-sum` on the free Track length section |
| FX-17 | Splash: no leftover icon after going back quickly | IMPLEMENTED — NOT VERIFIED | `launch()` notices the return to the screen it came from and fades the splash in 140 ms; browser: gone 200 ms after going back (it stayed for about a second before) |
| FX-18 | 5000: "Over 5000" only | IMPLEMENTED — NOT VERIFIED | `src/games/five-thousand/FiveThousand.tsx` |
| FX-19 | Quiz Board: no taps while the right or wrong animation plays | IMPLEMENTED — NOT VERIFIED | The verdict overlay takes every tap for 1.7 s (`src/games/quiz-board/QuizBoard.tsx`) |
| FX-20 | Geography Bee: no End Game button on the round screens | IMPLEMENTED — NOT VERIFIED | `src/games/geo-bee/GeoBee.tsx` |
| FX-21 | Pub Quiz: crew button in the game | IMPLEMENTED — NOT VERIFIED | `useCrewButton` and `addSides` in `src/games/pub-quiz`, 2 new tests |
| FX-22 | Question: are animated backgrounds possible? | NOT STARTED | Answered in the report only: yes (CSS gradients and shapes, a short looping video, or Lottie), at some battery cost; nothing built |
