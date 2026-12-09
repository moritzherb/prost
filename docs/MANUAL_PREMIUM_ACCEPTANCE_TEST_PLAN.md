# prost! Premium: manual acceptance test plan

**Status: NOT RUN.** Nothing in this plan has been tested by hand. The automated tests (Vitest, PGlite, Deno) passing does not count as a pass for any row here. Only mark a row **Pass** after you did it yourself on the device and in the state it names.

> **Changed after this plan was written (skip these rows):** tournaments are removed from every game (all "Tournament" and best-of-3/5/7 rows); the "Clean table" button is gone; 5000 teams can set their own target; Who Drinks has no points scoring screen; Tic Tac Toe never keeps its mode (blitz, best of) for the next game; options (Beat the Deck, Accordion, Who Drinks) and Undo (Accordion) live in the bar next to the X.

- **Owner and tester:** the product owner.
- **Written:** 2026-12-03, on branch `claude/busy-mccarthy-am20vd`.

**Sources cross-checked:**
- the master specification `PROST_PREMIUM_MASTER_PROMPT.md` (§3–§15);
- `PREMIUM_FEATURE_MATRIX.md`, `PREMIUM_RELEASE_READINESS.md`, `PREMIUM_OPEN_ISSUES.md`, `PREMIUM_ROOM_TEST_PLAN.md`, `PREMIUM_RELEASE_NOTES.md`, `PREMIUM_BILLING_SETUP.md`, `PREMIUM_SECURITY_AND_DATA.md`;
- the feature catalog `src/premium/catalog.ts` and every game's setup screen.

Where the master specification and the code differ, the row says so. Section 12 lists those differences, and nothing was changed to resolve them.

---

## Summary dashboard

Update the counts as you go. A failed row marked 🔴 counts as a **release-blocking failure**. So does any crash, any lost data, or any Premium feature a Free user can use.

| Section | Tests | Passed | Failed | Blocked | Not tested | Release-blocking failures |
|---|---|---|---|---|---|---|
| 1. Games (27) | 289 | 0 | 0 | 25 | 264 | 0 |
| 2. Locks, labels, paywall | 14 | 0 | 0 | 0 | 14 | 0 |
| 3. Shared presets and share codes | 14 | 0 | 0 | 11 | 3 | 0 |
| 4. Cosmetics and collections | 11 | 0 | 0 | 1 | 10 | 0 |
| 5. Hub and social | 21 | 0 | 0 | 9 | 12 | 0 |
| 6. Battle Pass and progression | 18 | 0 | 0 | 16 | 2 | 0 |
| 7. Host Mode and multiplayer | 12 | 0 | 0 | 1 | 11 | 0 |
| 8. Cloud Sync and identity | 15 | 0 | 0 | 11 | 4 | 0 |
| 9. Purchases, restore, expiry, refund, subscription (sandbox) | 20 | 0 | 0 | 18 | 2 | 0 |
| 10. Accessibility and mobile UI | 12 | 0 | 0 | 0 | 12 | 0 |
| **Total** | **426** | **0** | **0** | **92** | **334** | **0** |

Release-blocking tests (🔴): 151 of 426. (2026-12-09: section 6 rewritten for verified sessions and server achievements, PASS-13–18 added. Before: 148 of 420. Was 139 of 399; on 2026-12-08 sections 5, 6 and 8 were rewritten for the built Hub, progression and Cloud Sync, giving 143 of 407; the release audit the same day added 13 cases: HUB-16–21, PASS-11–12, SYNC-11–15.)

**Blocked at the start (92):**
- 88 need the Supabase migrations on a test project (SB), RevenueCat, or store sandbox testers. Those are owner actions that wait for your approval.
- 3 test features that the master specification approves but that are **not built** (Premium profile styling, Advanced Host Mode, extra cosmetic packs). iOS widgets and Quick Actions are now built in code but not yet compiled (HUB-14). See section 11.

---

## How to use this plan

### Status values

Write one of these in each row's **Status** cell:

| Status | Meaning |
|---|---|
| **Pass** | You did every step and saw the expected result. |
| **Fail** | Something differed. Write what in Notes, add a screenshot name, and log it in `PREMIUM_OPEN_ISSUES.md`. |
| **Blocked** | A prerequisite is missing (its code is in brackets). Change it to Not tested once the prerequisite exists. |
| **Not tested** | Not done yet. This is the starting value. |

🔴 in the ID column marks a **release-blocking** test.

### Where a test can run (Env)

| Code | Environment | Available now? |
|---|---|---|
| **L** | Local dev build in a browser: `npm install`, then `npm run dev`. Use a desktop browser, or a phone browser via `npx vite --host`. Premium comes from the DEV simulator. | yes |
| **D** | Two to eight real phones, each opening the dev build from `npx vite --host` in its browser (same Wi-Fi). Used for rooms. Room traffic goes over the relay servers. | yes |
| **N** | The store app (Expo internal/development build) on a real iPhone and a real Android phone. Live billing is not configured, so the paywall says "Not available yet". | yes, once you have built it |
| **SB** | A Supabase project where every migration after `20261103000000_init.sql` is applied, in the order of `PREMIUM_MIGRATION_REVIEW.md` ("Full apply order", ending with `20261209000000_hub_hardening.sql`), with the Edge Functions deployed. **Use a test project, not production,** until you approve production. | **no** (owner approval) |
| **RC** | RevenueCat configured, with App Store sandbox testers and Google Play license testers. | **no** (owner approval) |

### Kinds of test, and what is not a test

| Kind | Where | Counted in this plan? |
|---|---|---|
| Automated | Vitest (web, `supabase/tests` in PGlite, `mobile/`), TypeScript, builds, `expo export`. Run by `npm test`, `npm run test:mobile` and CI. | No. Passing them never marks a row here. |
| Manual, local | Env **L** and **D** (dev build in browsers and phone browsers). | Yes |
| Real device | Env **N** (store-app builds on a real iPhone and Android phone), including shortcuts, the widget and deep links. | Yes |
| Backend-dependent | Env **SB** (migrations and functions on a test project). | Yes, blocked until SB exists |
| Store sandbox | Env **RC** (RevenueCat with sandbox and license testers). | Yes, blocked until RC exists |
| Production configuration | Applying migrations, deploying functions, secrets, store products, RevenueCat, a season row, privacy forms (`PREMIUM_RELEASE_READINESS.md`, "Production steps"). | No: these are owner tasks, not tests. |

### Account states (State)

| Code | How to get it |
|---|---|
| **F** | Free. Dev build: Settings → prost! Premium, then press "DEV: drop simulated Premium" if it shows. Store app: no purchase. |
| **P** | Premium. Dev build: Settings → prost! Premium → "DEV: simulate Premium". Store app: a sandbox subscription (RC). |
| **P→F** | Premium first, then Premium ends: press "DEV: drop simulated Premium" (L/D), or let a sandbox subscription expire (RC). |

The DEV simulator exists only in `npm run dev` builds. It **never** reaches the server, so a test that needs the server to know about Premium (sharing) needs **SB + RC**, or a test entitlement row written in a test project by you.

### Conventions used in the steps
- **Open \<Game\>** means: from Home, tap the game's tile (or find it with Library search), so its setup screen shows.
- **Lock check** means: the control is still in its place and readable, slightly muted, with a small closed lock and "Premium". Tapping it opens the Premium sheet, titled "prost! Premium", which names that feature and describes it. Tapping does not change the setting.
- **Classic regression** means: play a full game with the default settings and compare it with the game's rules (the ⓘ help sheet). Check the turn order, the scoring, the end of the game and Play again. Note any difference from how the game played before Premium.
- **Premium lapse** means: with Premium, set and save Premium options, then switch to F and start a game again. The game plays its free part, the controls show as locked, a notice explains it, and nothing saved is deleted. Switching back to P brings the options back.
- Try every game once in **German** and once in **English** (the phone's system language).

### Before you start
1. On the dev build (L), clear the browser's site data, so you start like a new install.
2. Open Settings → prost! Premium. Check the sheet shows the "DEV:" button. If it doesn't, you are not on a dev build.
3. Keep a folder for screenshots, and name each file after its test ID, e.g. `BUS-03.png`.

---

## 1. Games and their approved Premium features

There are 27 games, and there is no 28th (implementation plan, "Game registry"). The free/Premium boundary per game is the one in the master specification §6 and the feature matrix. Room games, where several phones play together, also have rows in section 7 and `PREMIUM_ROOM_TEST_PLAN.md`.

### 1.1 Bus Driver (one phone)

- **Free:** the Classic road at the classic length, the base game (parts 1–3), and the **Daily challenge** (spec §6.1).
- **Premium:** Diamond and Zigzag roads; Short, Classic and Long ride lengths to choose from; the Custom Ride Editor; saved rides with save, rename, edit and delete; sharing and loading by code.
- **Daily challenge (free, added 2026-12-03):**
  - The "Daily challenge" switch at the top of "Part 3 · The bus ride" plays the classic ride (classic road, all five questions, a miss back to question 1) on today's deck.
  - The deck is shuffled by the phone's date, so everyone who drives today gets the same cards.
  - The phone keeps its fewest cards of the day.
  - There is no server and no shared leaderboard (`bus-driver/daily.ts`).

| ID | Feature | Env · State | Steps | Expected | Free-user check | Status | Notes / bugs / screenshots |
|---|---|---|---|---|---|---|---|
| 🔴 BUS-00 | Classic regression | L · F | 1. Open Bus Driver. Add 3 players. 2. Play parts 1 and 2. 3. In "Part 3 · The bus ride", keep the Classic road and start the ride. 4. Answer right and wrong, and finish the ride. | It plays as before Premium. A miss costs what the classic ride says. The end screen and Play again work. | – | Not tested | |
| 🔴 BUS-01 | Locks on the ride setup | L · F | 1. Reach "Part 3 · The bus ride". 2. Look at "Which road?", "How long?", "Your rides". 3. Tap Diamond, Zigzag, Short, Long and "Custom rides". | Lock check on every Premium choice. The Classic road is free and selected. The ride still starts with Classic. | Each tap opens the paywall for that feature. Nothing changes the ride. | Not tested | |
| BUS-02 | Diamond and Zigzag roads | L · P | 1. Switch to P. 2. In "Which road?", pick Diamond and play the ride. 3. Repeat with Zigzag. | The bus drives the diamond or zigzag of cards. Right and wrong answers work, the ride finishes, and no lock shows. | BUS-01 | Not tested | |
| BUS-03 | Ride length: Short, Classic, Long | L · P | 1. In "How long?", pick Short and ride. 2. Repeat with Long, on Diamond too. | Short and Long change the number of cards. **A miss never costs more than 5 sips**, on any length or road. | BUS-01 | Not tested | |
| BUS-04 | Custom Ride Editor | L · P | 1. Tap "Custom rides" → New. 2. Set the road, the length, which questions in which order, and what a miss does. 3. Save it, then play it. | The ride follows every setting. An impossible ride can't be saved. A miss costs at most 5 sips. | Free: "Custom rides" is locked. | Not tested | |
| BUS-05 | Saved rides: rename, edit, delete | L · P | 1. In "Your rides", rename a ride (40 characters at most). 2. Edit it and save. 3. Delete it. 4. Reload the page. | Each change is kept after the reload. A deleted ride is gone. | Free: the list is locked and nothing can be saved. | Not tested | |
| BUS-06 | Share a ride / load a ride by code | SB+RC · P | 1. Share a saved ride and note the 6-letter code. 2. On a second Premium phone, "Load a code" with it, then play it. | The code loads the same ride. | A Free phone can't load (locked). | Blocked (SB+RC) | |
| 🔴 BUS-07 | Premium lapse | L · P→F | Premium lapse with a Diamond Long custom ride selected. | The next ride is Classic road, classic length, with a notice. The saved ride is kept. | – | Not tested | |
| 🔴 BUS-08 | Daily challenge is free | L, N · F | 1. Play parts 1 and 2. 2. In "Part 3 · The bus ride", turn on "Daily challenge". 3. Tap "Start the ride" and finish the ride. | No lock, no Premium label and no paywall anywhere. While the switch is on, "Which road?", "How long?" and "Your rides" are hidden. The ride is the classic one (five questions; a miss costs the question number, at most 5 sips, and sends you back to question 1). The finish screen's kicker says "Daily challenge". | This is the Free-user test: everything works without Premium. | Not tested | |
| BUS-09 | Same cards for everyone today | L (two browsers or phones, same date) · F | 1. On phone A and phone B, start the daily ride. 2. Make the same guesses in the same order on both. 3. Turn the switch off and start a normal ride on A. 4. Repeat on the next day (or set the phone's date to tomorrow). | Steps 1–2: both phones flip the same cards in the same order, also after the deck runs out. Step 3: the normal ride has a different, random order. Step 4: tomorrow's deck differs from today's. | – | Not tested | |
| BUS-10 | Best of the day | L · F | 1. Finish a daily ride and note "Cards flipped". 2. Play again and finish the daily ride with more cards. 3. Then with fewer cards. 4. On the next day, finish one. | 1: "Your best today: {n} cards." 2: "{n} cards. Your best today: {best} cards." (the best stays the lower number). 3: the new lower number is the best. 4: the best starts again. | – | Not tested | |
| BUS-11 | Daily challenge with Premium | L · P | 1. Pick Diamond, Long and a custom ride. 2. Turn on "Daily challenge" and start. 3. Turn it off again. | 2: the classic daily ride is played, not the Premium choices. 3: the Premium choices are back as they were. | – | Not tested | |

### 1.2 Hose Runter (one phone and rooms)

- **No Premium feature was approved** (§6.2). The global benefits (No Ads, cosmetics where they apply) still apply.
- **Free:**
  - The whole game.
  - The **starting lives**, added 2026-12-03 (spec §6.2): in the lobby, the host sets "Lives" with − and + from 1 to 10 before "Deal the cards" (default 5). The setting is remembered on the host's phone.
  - More than five lives show as one heart and the number.

| ID | Feature | Env · State | Steps | Expected | Free-user check | Status | Notes / bugs / screenshots |
|---|---|---|---|---|---|---|---|
| 🔴 HOSE-00 | Classic regression, one phone and room | L, D · F | 1. Open Hose Runter, leave "Lives" at 5, and play a full game on one phone. 2. Play one in a room with 3 phones. | 5 lives each. Turn order, losing lives and the end of the game work, and the room stays in sync. | – | Not tested | |
| 🔴 HOSE-01 | No Premium anywhere in Hose Runter | L · F | Look through the setup (including "Lives"), the in-game menus and the end screen. | No lock, no Premium label, no rules editor and no presets (they were rejected). | Free gets the whole game, starting lives included. | Not tested | |
| HOSE-02 | Starting lives setting | L, D · F | 1. As the host, in the lobby, press − on "Lives" until it stops. 2. Press + until it stops. 3. Set 7. 4. Look at the lobby's rows and, with the game not known yet, the intro text. 5. Look at a guest phone's lobby. | 1: it stops at 1 and − is disabled. 2: it stops at 10 and + is disabled. 4: every row shows 7 lives (one heart and "7"); the intro says "7 lives each." 5: the guest sees "Waiting for … to deal…" and can't change the setting. | No lock and no paywall (it is free). | Not tested | |
| 🔴 HOSE-03 | Lives applied through the whole game | D · F | 1. Set 2 lives and deal (3 phones). 2. Play rounds until someone loses twice. 3. Repeat with 1 life. 4. Repeat with 10. | Every phone shows the same starting lives on every seat. Each loss takes one. The extra-life rule still applies: the first player to hit 0 gets one more life, anyone after that is out. The game ends with one player left. Nothing differs between phones. | – | Not tested | |
| HOSE-04 | Setting remembered | L · F | Set 3, leave the game, open Hose Runter again (also after a reload). | "Lives" shows 3. The next game deals 3 lives each. | – | Not tested | |

### 1.3 Kings Cup (one phone)

- **Free:** the classic deck and rules.
- **Premium:** a rules editor for all 13 values; a deck builder; card backs, card reveals and tables.
- The **Rules & deck** button (rule icon) opens a sheet with Rules, Deck and Cards & table.

| ID | Feature | Env · State | Steps | Expected | Free-user check | Status | Notes / bugs / screenshots |
|---|---|---|---|---|---|---|---|
| 🔴 KC-00 | Classic regression | L · F | 1. Open Kings Cup. 2. Play through the whole deck: rules, the mate, the 4th King. | It plays as before Premium. | – | Not tested | |
| 🔴 KC-01 | Locks in Rules & deck | L · F | 1. Open Rules & deck. 2. Tap "Your own rule for every card", "Which cards, how many of each", and the Premium tiles in Cards & table. | Lock check on each. The classic rules stay in force. | Nothing changes the rules or the deck. | Not tested | |
| KC-02 | Rules editor (13 values) | L · P | 1. In Rules, write a rule for each of Ace–King. 2. Play and draw cards. | Each card shows your rule text. The 8, Jack, Queen and King keep their game effect: a custom rule changes only what the card says. | KC-01 | Not tested | |
| KC-03 | Rule sets: save, rename, edit, delete | L · P | Save a rule set, rename it, change it and save, delete it, then reload the page. | It works like the shelf in section 3, and every change survives the reload. | Locked for F. | Not tested | |
| KC-04 | Deck builder | L · P | 1. In Deck, set the counts per value. 2. Try 7 cards, 0 Kings and 5 Kings. 3. Make a valid deck of 8–52 cards with 1–4 Kings and play it. | A valid deck plays with exactly those cards. Invalid decks can't be played. Known #51: an invalid deck can still be closed, so note what happens. | Locked for F. | Not tested | |
| KC-05 | Decks: save and load | L · P | Save two decks and switch between them. | The right deck is used. | Locked for F. | Not tested | |
| KC-06 | Rules and deck fixed once play starts | L · P | Draw the first card, then open Rules & deck and change a rule. | The running game keeps the rules and deck it started with. The change applies to the next game. | – | Not tested | |
| KC-07 | Card reveals, backs and table | L · P | In Cards & table, pick each reveal (spin, drop, zoom), a card back and a table, then draw cards. | The look changes and every card stays readable. | Free: locked tiles show a preview but can't be picked. | Not tested | |
| KC-08 | Share and load rule sets and decks | SB+RC · P | Share a rule set and a deck; load both on a second Premium phone. | Same rules and deck on the second phone. | F can't load. | Blocked (SB+RC) | |
| 🔴 KC-09 | Premium lapse | L · P→F | Premium lapse with a custom rule set and deck selected. | The next game uses the classic rules and deck. Saved sets are kept. | – | Not tested | |

### 1.4 Klatschen (one phone)

- **Free:** the original 60-card deck and "The three rules".
- **Premium:** your own decks (cards on and off, how many of each, cards of your own with title, description and icon); saving and sharing decks; tables.
- **Excluded:** custom standing rules.

| ID | Feature | Env · State | Steps | Expected | Free-user check | Status | Notes / bugs / screenshots |
|---|---|---|---|---|---|---|---|
| 🔴 KLAT-00 | Classic regression | L · F | Open Klatschen and play with the 60-card deck. | It plays as before. "The three rules" are unchanged. | – | Not tested | |
| 🔴 KLAT-01 | Locks | L · F | In Deck, tap "Your own decks". In Table, tap a Premium tile. | Lock check. Only the 60-card deck plays. | No other deck can be picked. | Not tested | |
| KLAT-02 | Cards on and off, how many of each | L · P | Turn cards off, change counts, and try under 8 and over 60 cards, and 0 or 5 clap glasses. | 8–60 cards and 1–4 clap glasses are allowed; anything else is refused. The game deals exactly the deck. | KLAT-01 | Not tested | |
| KLAT-03 | Cards of your own | L · P | Add cards with title, description and icon, up to 20. Edit one, delete one, then play. | Your cards appear in play, readable. The 21st is refused. | Locked for F. | Not tested | |
| KLAT-04 | Decks: save, rename, edit, delete | L · P | The full shelf cycle, then reload. | Changes persist. | Locked for F. | Not tested | |
| KLAT-05 | Share and load a deck | SB+RC · P | Share a deck; load it on a second Premium phone. | Same deck, cards of your own included. | F can't load. | Blocked (SB+RC) | |
| 🔴 KLAT-06 | Exclusion: no custom standing rules | L · P | Look through every Klatschen setting as Premium. | "The three rules" can't be edited or turned off anywhere. | – | Not tested | |
| KLAT-07 | Tables | L · P | Pick a Premium table and play. | The look changes and the cards stay readable. | Preview only for F. | Not tested | |
| 🔴 KLAT-08 | Premium lapse | L · P→F | Premium lapse with your own deck selected. | The next game uses the 60-card deck. Saved decks are kept. | – | Not tested | |

### 1.5 Fuck the Dealer (one phone; room: host plus a deck phone, capability `rules-1`)

- **Free:** Classic.
- **Premium:**
  - Custom rules: card order, misses before the deck moves on, rewards, points instead of sips, house rules for right and wrong guesses.
  - Reverse Dealer and Survival modes.
  - Rule sets you can save and share.

| ID | Feature | Env · State | Steps | Expected | Free-user check | Status | Notes / bugs / screenshots |
|---|---|---|---|---|---|---|---|
| 🔴 FTD-00 | Classic regression | L · F | Play a full classic game on one phone. | It plays as before. | – | Not tested | |
| 🔴 FTD-01 | Locks | L · F | In Mode, tap Reverse Dealer and Survival. In Rules, tap the locked "Order, misses, rewards, points instead of sips". | Lock check. Classic is selected. | Nothing changes. | Not tested | |
| FTD-02 | Card order | L · P | Set your own order of values, low to high, and play. | Higher/lower is judged by your order. | Locked for F. | Not tested | |
| FTD-03 | Misses before the deck moves on | L · P | Set a different miss count and play. | The dealer changes after that many misses. | Locked for F. | Not tested | |
| FTD-04 | Rewards for a right guess | L · P | Set rewards and play. | Rewards apply. They are **capped at the classic 6 and 3**. | Locked for F. | Not tested | |
| FTD-05 | House rules for right and wrong guesses | L · P | Write a rule for right and one for wrong, and play. | Each shows at the right moment. | Locked for F. | Not tested | |
| FTD-06 | Points instead of sips | L · P | Turn on points and play to the end. | Scores are points, with no sips shown. The end screen ranks by points. | Locked for F. | Not tested | |
| FTD-07 | Reverse Dealer | L · P | Pick Reverse Dealer and play. | Misses fill the dealer's pot to hand out. **The pot is capped at 10.** | Locked for F. | Not tested | |
| FTD-08 | Survival | L · P | Pick Survival and play. | A card missed twice costs a life; the last player in wins. Lives show in play. | Locked for F. | Not tested | |
| FTD-09 | Rule sets: save, rename, edit, delete | L · P | The shelf cycle, then reload. | Changes persist. | Locked for F. | Not tested | |
| FTD-10 | Free deck phone, Premium host | D · P host, F deck phone | Room: the Premium host sets custom rules; the free deck phone joins and plays (#49). | The deck phone plays by the host's rules. | The free phone can't change them. | Not tested | |
| FTD-11 | Saved game continued | L · P | Start a custom game, close the app, reopen it and continue (#50). | The rules are kept. | – | Not tested | |
| FTD-12 | Share and load rule sets | SB+RC · P | Share and load on a second Premium phone. | Same rules. | F can't load. | Blocked (SB+RC) | |
| 🔴 FTD-13 | Premium lapse | L · P→F | Premium lapse with Survival and custom rules selected. | The next game is Classic. Rule sets are kept. | – | Not tested | |

### 1.6 5000 (one phone and rooms, `rules-5000-1`)

- **Free:** Classic.
- **Premium:**
  - Custom target (1,000–20,000), custom entry (0–1,000), custom penalties (0–1,000).
  - Rule sets: save, rename, edit, delete, share, load.
  - Team Mode: two or more teams, one shared score, turns alternate, target fixed at 5,000.
  - Dice and tables.
- **Excluded:** Custom Scoring.

| ID | Feature | Env · State | Steps | Expected | Free-user check | Status | Notes / bugs / screenshots |
|---|---|---|---|---|---|---|---|
| 🔴 5K-00 | Classic regression | L · F | Play a full classic game. | Scoring and the finish (exactly 5,000) are as before. | – | Not tested | |
| 🔴 5K-01 | Locks | L · F | In Rules, tap "Target, entry and penalty". In Teams, tap "Team mode". In Dice & table, tap a Premium tile. | Lock check. The game plays classic. | Nothing changes. | Not tested | |
| 5K-02 | Custom target | L · P | Set 3,000, then 10,000, then try 500 and 25,000. | The game ends at the target. Out-of-range values are refused or clamped to 1,000–20,000. In play: "Exactly {n}", "{left} to go" and the score bars. | Locked for F. | Not tested | |
| 5K-03 | Custom entry | L · P | Set the entry to 0, then to 1,000. | A player is "in" only at or above the entry. | Locked for F. | Not tested | |
| 5K-04 | Custom penalties | L · P | Set a penalty and trigger it. | The penalty is applied as set (0–1,000). | Locked for F. | Not tested | |
| 5K-05 | Rule sets | L · P | Save, rename, edit and delete a rule set, then reload. | Changes persist. | Locked for F. | Not tested | |
| 5K-06 | Team Mode | L · P | Make 2 teams of 2, then 3 teams. Play to the end. | One score per team and turns alternate. The target is fixed at 5,000. The winner's teammates get the win, not the boo. Team chips show in play. | Locked for F. | Not tested | |
| 🔴 5K-07 | Exclusion: no custom scoring | L · P | Look through all the settings. | What the dice are worth can't be changed anywhere. | – | Not tested | |
| 5K-08 | Dice and tables | L · P | Pick Premium dice and a table, then play. | All dice faces are clearly readable. | Preview only for F. | Not tested | |
| 5K-09 | Room: Premium host, free guest | D · P host, F guest | Room game with a custom target and teams. | Guests see no rules in the lobby, only "Waiting for … to start". The host's lead text names the target. In play every phone shows the target and the team chips. | The free guest can't change the rules. | Not tested | |
| 5K-10 | Share and load rule sets | SB+RC · P | Share a rule set; load it on a second Premium phone. | Same rules. | F can't load. | Blocked (SB+RC) | |
| 🔴 5K-11 | Premium lapse | L · P→F | Premium lapse with a custom target and teams selected. | The next game is Classic. | – | Not tested | |

### 1.7 Mäxchen (one phone)

- **Free:** Classic.
- **Premium:** house rules (blind shake, equal values, what a Mäxchen costs) saved as presets; playing for points or lives; a tournament (set rounds, fewest points wins); dice and tables.

| ID | Feature | Env · State | Steps | Expected | Free-user check | Status | Notes / bugs / screenshots |
|---|---|---|---|---|---|---|---|
| 🔴 MAX-00 | Classic regression | L · F | Play a full classic game. | It plays as before. | – | Not tested | |
| 🔴 MAX-01 | Locks | L · F | Tap "Blind shake, equal values, what a Mäxchen costs", the Premium choices under "Playing for", the tournament, and the Premium dice and tables. | Lock check. | Nothing changes. | Not tested | |
| MAX-02 | House rules | L · P | Turn the blind shake on, change equal values, and set a Mäxchen to cost 1, then 2. | Each rule applies in play. | Locked for F. | Not tested | |
| MAX-03 | House rules as presets | L · P | Save, rename, edit and delete, then reload. | Changes persist. | Locked for F. | Not tested | |
| MAX-04 | Points or lives | L · P | Play once for points and once for lives. | Points: the fewest wins. Lives: the last player standing wins. | Locked for F. | Not tested | |
| MAX-05 | Tournament | L · P | Set a number of rounds and play them. | Penalty points add up, and the fewest wins overall. | Locked for F. | Not tested | |
| MAX-06 | Dice and tables | L · P | Pick Premium dice and a table. | The dice stay readable. | Preview only for F. | Not tested | |
| MAX-07 | Share and load house rules | SB+RC · P | Share and load on a second Premium phone. | Same rules. | F can't load. | Blocked (SB+RC) | |
| 🔴 MAX-08 | Premium lapse | L · P→F | Premium lapse with house rules and a tournament selected. | The next game is Classic. | – | Not tested | |

### 1.8 Schweinerei (one phone)

- **Free:** Classic.
- **Premium:**
  - Risk mode (points only).
  - A tournament, best of 3/5/7.
  - Throw characters: cows, ducks, frogs, with the same shapes and odds.
  - Tables.
  - Custom challenges (your own bonus throws, points to win) as presets.

| ID | Feature | Env · State | Steps | Expected | Free-user check | Status | Notes / bugs / screenshots |
|---|---|---|---|---|---|---|---|
| 🔴 SCHW-00 | Classic regression | L · F | Play a full classic game. | It plays as before. | – | Not tested | |
| 🔴 SCHW-01 | Locks | L · F | Tap "Risk mode", "Custom challenges", "Tournament", and the Premium tiles in "Pigs & table". | Lock check. | Nothing changes. | Not tested | |
| SCHW-02 | Risk mode | L · P | Play in Risk mode. | Scoring throws count double, and a Faule Sau costs 10 points from your pen. It is about points only and adds no drinking. | Locked for F. | Not tested | |
| SCHW-03 | Tournament | L · P | Play best of 3, then best of 5. | The most games won wins. The tournament ends correctly. | Locked for F. | Not tested | |
| SCHW-04 | Custom challenges | L · P | Make your own bonus throws and points to win; save, rename, edit, delete; play one. | Your bonus throws score as set. The game ends at your points to win. **End-of-game sips are capped at 10 at any target.** | Locked for F. | Not tested | |
| SCHW-05 | Throw characters | L · P | Pick cows, ducks, frogs. Throw about 30 times with each. | Only the look changes. The positions look and score the same as with pigs. | Preview only for F. | Not tested | |
| SCHW-06 | Tables | L · P | Pick a Premium table. | The look changes. | Preview only for F. | Not tested | |
| SCHW-07 | Share and load challenges | SB+RC · P | Share and load on a second Premium phone. | Same challenge. | F can't load. | Blocked (SB+RC) | |
| 🔴 SCHW-08 | Premium lapse | L · P→F | Premium lapse with Risk mode and a challenge selected. | The next game is Classic. | – | Not tested | |

### 1.9 Speed (one phone and rooms, `rules-speed-1`)

- **Free:** the classic duel.
- **Premium:**
  - Hand limit (3–7) and starting cards (10–20 each).
  - Best of 3 or 5; Sudden Death (one game, 10 cards each); Team Relay (two teams, a duel each in turn, best of 3 or 5).
  - The whole match saved and shared as presets.
  - Card backs and tables.

| ID | Feature | Env · State | Steps | Expected | Free-user check | Status | Notes / bugs / screenshots |
|---|---|---|---|---|---|---|---|
| 🔴 SPD-00 | Classic regression, one phone and room | L, D · F | Play a classic duel on one phone, then in a room on 2 phones. | Simultaneous play works as before. Rematch works. | – | Not tested | |
| 🔴 SPD-01 | Locks | L · F | Tap Sudden Death, Team Relay, "Best of 3 or 5", and the locked "Hand limit and starting cards". | Lock check. Duel is selected. | Nothing changes. | Not tested | |
| SPD-02 | Hand limit and starting cards | L · P | Set a hand limit of 3, then 7, and 10, then 20 cards each. | The limits hold in play. | Locked for F. | Not tested | |
| SPD-03 | Best of 3 / 5 | L · P | Play best of 3. | The match ends after 2 wins. Rematch works. | Locked for F. | Not tested | |
| SPD-04 | Sudden Death | L · P | Play Sudden Death. | One game, 10 cards each. | Locked for F. | Not tested | |
| SPD-05 | Team Relay | D · P host | Room with 4 phones: Team Relay, best of 3. | The teams follow the pick order (v1 decision), with a duel each in turn. If a relay player leaves, the relay ends. | Locked for F. | Not tested | |
| SPD-06 | Matches: save, rename, edit, delete | L · P | The shelf cycle, then reload. | Changes persist. | Locked for F. | Not tested | |
| SPD-07 | Card backs and tables | L · P | Pick Premium looks. | The cards stay fully readable. | Preview only for F. | Not tested | |
| SPD-08 | Share and load a match | SB+RC · P | Share and load on a second Premium phone. | Same match. | F can't load. | Blocked (SB+RC) | |
| 🔴 SPD-09 | Premium lapse | L · P→F | Premium lapse; also press Rematch after it. | The next game and the rematch are the classic duel. | – | Not tested | |

### 1.10 Palace (one phone and rooms, `rules-1`)

- **Free:** Classic.
- **Premium:** special cards (2, 3, 7, 10); Chaos and Hardcore; a tournament of 3/5/7 games; rule sets; card backs and tables.
- **Excluded:** Custom Starting Setup.

| ID | Feature | Env · State | Steps | Expected | Free-user check | Status | Notes / bugs / screenshots |
|---|---|---|---|---|---|---|---|
| 🔴 PAL-00 | Classic regression | L, D · F | Play a full classic game: on one phone with the table phone, and in a room. | It plays as before. | – | Not tested | |
| 🔴 PAL-01 | Locks | L · F | Tap Chaos, Hardcore, "What the 2, 3, 7 and 10 do", "Tournament", and the Premium tiles in "Cards & table". | Lock check. | Nothing changes. | Not tested | |
| PAL-02 | Special cards | L · P | Set each of 2, 3, 7, 10 to start again, copy, lower, clear or nothing, and play. | Each card does what you set. "Lower": the next card must be that value or lower. | Locked for F. | Not tested | |
| PAL-03 | Chaos | L · P | Play Chaos. | An 8 skips the next player, and a Jack turns the direction. | Locked for F. | Not tested | |
| PAL-04 | Hardcore | L · P | Play Hardcore. | No risking it from the stock, and four of a kind don't clear the pile. | Locked for F. | Not tested | |
| PAL-05 | Tournament | L · P | Play 3 games. | The most wins takes it. Next game re-checks Premium. | Locked for F. | Not tested | |
| PAL-06 | Rule sets | L · P | The shelf cycle, then reload. | The tournament length is saved with it. | Locked for F. | Not tested | |
| 🔴 PAL-07 | Exclusion: no custom starting setup | L · P | Look through all the settings. | Dealing can't be changed. | – | Not tested | |
| PAL-08 | Card backs and tables | L · P | Pick Premium looks. | Readable. | Preview only for F. | Not tested | |
| PAL-09 | Share and load rule sets | SB+RC · P | Share and load. | Same rules. | F can't load. | Blocked (SB+RC) | |
| 🔴 PAL-10 | Premium lapse | L · P→F | Premium lapse between two tournament games. | The next game is classic. | – | Not tested | |

### 1.11 President (one phone and rooms, `rules-1`)

- **Free:** Classic.
- **Premium:** the card exchange (0–3 cards, or off); Chaos and Reverse; a tournament of 3/5/7 rounds with points by place; rule sets; card backs and tables.
- **Excluded:** Custom Ranking System.

| ID | Feature | Env · State | Steps | Expected | Free-user check | Status | Notes / bugs / screenshots |
|---|---|---|---|---|---|---|---|
| 🔴 PRES-00 | Classic regression | L, D · F | Play several rounds classic, on one phone and in a room. | Ranks and the classic exchange are as before. | – | Not tested | |
| 🔴 PRES-01 | Locks | L · F | Tap Chaos, Reverse, "How many cards change hands", "Tournament", and the Premium looks. | Lock check. | Nothing changes. | Not tested | |
| PRES-02 | Card exchange | L · P | Set 0 (off), 1, then 3 cards. | That many cards change hands, or none. | Locked for F. | Not tested | |
| PRES-03 | Chaos | L · P | Play Chaos and lay four of a kind. | A revolution: low beats high until the round ends. | Locked for F. | Not tested | |
| PRES-04 | Reverse | L · P | Play Reverse. | Low beats high from the start. | Locked for F. | Not tested | |
| PRES-05 | Tournament | L · P | Play 3 rounds. | Points by place; the most points wins. Once Premium ends, the next round carries no rules, and without them President plays on without points. | Locked for F. | Not tested | |
| PRES-06 | Rule sets | L · P | The shelf cycle, then reload. | Changes persist. | Locked for F. | Not tested | |
| 🔴 PRES-07 | Exclusion: no custom ranking | L · P | Look through all the settings. | The ranks are fixed. | – | Not tested | |
| PRES-08 | Card backs and tables | L · P | Pick Premium looks. | Readable. | Preview only for F. | Not tested | |
| PRES-09 | Share and load | SB+RC · P | Share and load. | Same rules. | F can't load. | Blocked (SB+RC) | |
| 🔴 PRES-10 | Premium lapse | L · P→F | Premium lapse mid-tournament. | The next round is classic. | – | Not tested | |

### 1.12 Arschloch (one phone and rooms, `rules-1`)

- **Free:** Classic (four Jacks).
- **Premium:**
  - The events editor, including four of a kind (hands out 0–3).
  - The losing condition: value 7–A, 3 or 4 of it.
  - Double Trouble and No Mercy.
  - A tournament of 3/5/7 games (fewest losses wins); rule sets; card backs and tables.

| ID | Feature | Env · State | Steps | Expected | Free-user check | Status | Notes / bugs / screenshots |
|---|---|---|---|---|---|---|---|
| 🔴 ARS-00 | Classic regression | L, D · F | Play classic games on one phone and in a room. | Four Jacks lose, as before. | – | Not tested | |
| 🔴 ARS-01 | Locks | L · F | Tap Double Trouble, No Mercy, "What makes the Asshole, what four of a kind hand out", "Tournament", and the looks. | Lock check. | Nothing changes. | Not tested | |
| ARS-02 | Losing condition | L · P | Set Queens, then 3 of a value, and play. | The new condition decides who loses. | Locked for F. | Not tested | |
| ARS-03 | Four of a kind | L · P | Set it to hand out 0, then 3, and trigger it. | Applied as set. | Locked for F. | Not tested | |
| 🔴 ARS-04 | Sip cap | L · P | With custom rules, build a big pile. | **A pile costs at most 10 sips.** | – | Not tested | |
| ARS-05 | Double Trouble | L · P | Play Double Trouble. | Two values make the Asshole. | Locked for F. | Not tested | |
| ARS-06 | No Mercy | L · P | Play No Mercy. | Every card must be said higher than the one before. | Locked for F. | Not tested | |
| ARS-07 | Tournament | L · P | Play 3 games. | Fewest losses wins. | Locked for F. | Not tested | |
| ARS-08 | Rule sets | L · P | The shelf cycle, then reload. | Changes persist. | Locked for F. | Not tested | |
| ARS-09 | Card backs and tables | L · P | Pick Premium looks. | Readable. | Preview only for F. | Not tested | |
| ARS-10 | Share and load | SB+RC · P | Share and load. | Same rules. | F can't load. | Blocked (SB+RC) | |
| 🔴 ARS-11 | Premium lapse | L · P→F | Premium lapse. | The next game is classic. | – | Not tested | |

### 1.13 Horse Race (one phone)

- **Free:** the classic race: 5–8 rows, a side card in every row, sips.
- **Premium:**
  - Race settings: 3–12 rows, fewer side cards.
  - Championship (3 or 5 races, always for points) and Mystery Race.
  - Betting: points instead of sips, and a highest stake of 1–10.
  - Presets of the whole race.
  - Race looks: horses, race cars or dogs; turf, circuit or dog-park tracks; three commentators.

| ID | Feature | Env · State | Steps | Expected | Free-user check | Status | Notes / bugs / screenshots |
|---|---|---|---|---|---|---|---|
| 🔴 HR-00 | Classic regression | L · F | Play a classic race with 6 rows, with bets. | A side card in every row, sips settled as before. The finish screen shows the winning Ace. | – | Not tested | |
| 🔴 HR-01 | Locks | L · F | Tap "3 to 12 rows, fewer side cards, saved races", Championship, Mystery Race, "Points instead of sips, a highest stake", and the Premium tiles in "Race looks". | Lock check. Free "Track length" offers 5–8 rows only. | Nothing changes. | Not tested | |
| HR-02 | Race settings | L · P | Set 3 rows, then 12. Set fewer side cards (0 up to the number of rows). | The track and side cards are as set. **A track over 8 rows is always played for points.** | Locked for F. | Not tested | |
| HR-03 | Championship | L · P | Play 3 races. | Played for points, with standings between races; the best total wins. | Locked for F. | Not tested | |
| 🔴 HR-04 | Mystery Race | L · P | Play several Mystery Races with sips. | Side cards can boost an Ace, send it back or stop it. **It never adds drinking:** compare with HR-00, where no Mystery race gives out more sips. | Locked for F. | Not tested | |
| 🔴 HR-05 | Betting rules | L · P | 1. Turn on points instead of sips. 2. Set a highest stake of 3. 3. Try to bet more. | Stakes are capped at 3. With points no sips show. **Stakes never go above the classic 10 sips.** | Locked for F. | Not tested | |
| HR-06 | Presets | L · P | Save the whole race (rows, side cards, mode, betting); rename, edit, delete; reload. | Changes persist. | Locked for F. | Not tested | |
| HR-07 | Race looks | L · P | Pick race cars, the circuit, a commentator, then dogs and the dog park. | The picked figure runs the track and stands on the finish screen. The commentator has its own moves and finish. | Preview only for F. | Not tested | |
| HR-08 | Mode labels on a phone | L · P | Phone width, German and English. | "Championship" and "Mystery Race" each sit on one row, unclipped. | – | Not tested | |
| HR-09 | Share and load a race | SB+RC · P | Share and load. | Same race. | F can't load. | Blocked (SB+RC) | |
| 🔴 HR-10 | Premium lapse | L · P→F | Premium lapse with 12 rows, Championship and points. | The next race is classic (5–8 rows, sips). | – | Not tested | |

### 1.14 Trash (one phone and rooms, `rules-trash-1`)

- **Free:** Classic.
- **Premium:**
  - Jack rules (wild, wild but fixed, dead) and Kings wild.
  - Speed and Chaos Trash.
  - Starting setup (4–10 slots).
  - A tournament of 3/5/7 matches; presets; card backs and tables.

| ID | Feature | Env · State | Steps | Expected | Free-user check | Status | Notes / bugs / screenshots |
|---|---|---|---|---|---|---|---|
| 🔴 TRA-00 | Classic regression | L, D · F | Play classic on one phone and in a room. | As before. | – | Not tested | |
| 🔴 TRA-01 | Locks | L · F | Tap Speed, Chaos, the locked Rules, "Start with fewer slots", "Tournament", and the looks. | Lock check. | Nothing changes. | Not tested | |
| TRA-02 | Jack and King rules | L · P | Try Jacks wild, wild but fixed, dead, and Kings wild. | Each behaves as described. | Locked for F. | Not tested | |
| TRA-03 | Speed Trash | L · P | Play Speed. | A round won costs two slots. | Locked for F. | Not tested | |
| TRA-04 | Chaos Trash | L · P | Play Chaos and throw away a Queen. | One of the other side's cards turns back down. | Locked for F. | Not tested | |
| TRA-05 | Starting setup | L · P | Set 4, then 10 slots. | Each player starts with that many. | Locked for F. | Not tested | |
| TRA-06 | Tournament | L · P, D | 3 matches, on one phone and in a room. | The most matches wins. The tournament lives in the shared state. | Locked for F. | Not tested | |
| TRA-07 | Presets | L · P | The shelf cycle, then reload. | Changes persist. | Locked for F. | Not tested | |
| TRA-08 | Card backs and tables | L · P | Pick Premium looks. | Readable. | Preview only for F. | Not tested | |
| TRA-09 | Share and load | SB+RC · P | Share and load. | Same rules. | F can't load. | Blocked (SB+RC) | |
| 🔴 TRA-10 | Premium lapse | L · P→F | Premium lapse. | The next match is classic. | – | Not tested | |

### 1.15 Who Drinks? (one phone)

- **Free:** the classic fates and wheel.
- **Premium:**
  - Your own fates, with categories.
  - Fate packs: Party, Funny, Dares, Couples, Brain Games.
  - Category filters; saved and shared decks.
  - Wheel designs (look, motion, sound).
  - Scoring without alcohol: points, or harmless tasks only.
- Everything is under the **Wheel & fates** button.

| ID | Feature | Env · State | Steps | Expected | Free-user check | Status | Notes / bugs / screenshots |
|---|---|---|---|---|---|---|---|
| 🔴 WD-00 | Classic regression | L · F | Spin the wheel 10 times. | The classic wheel and fates are unchanged. | – | Not tested | |
| 🔴 WD-01 | Locks | L · F | In Wheel & fates, tap Points, Harmless tasks, each Premium pack, "Write your own cards, with categories", "Turn categories on and off", "Save and share your decks", and the Premium wheels. | Lock check. | Nothing changes. | Not tested | |
| WD-02 | Fate packs | L · P | Turn each pack on and off, then spin. | Only the fates of the packs that are on appear. | Locked for F. | Not tested | |
| WD-03 | Your own fates | L · P | Add fates with categories; edit one, delete one. | They appear on the wheel. | Locked for F. | Not tested | |
| WD-04 | Category filters | L · P | Turn categories off. | Fates of those categories never appear. | Locked for F. | Not tested | |
| WD-05 | Saved decks | L · P | The shelf cycle, then reload. | Changes persist. | Locked for F. | Not tested | |
| 🔴 WD-06 | Without alcohol | L · P | Playing for Points, then Harmless tasks; spin 20 times each. | **No drinking fate appears.** Points add up per player. | Locked for F. | Not tested | |
| WD-07 | Wheels | L · P | Pick Neon, gold, candy, then spin. | The look, motion and sound change; the result stays fair. | Preview only for F. | Not tested | |
| WD-08 | Share and load a deck | SB+RC · P | Share and load. | Same deck. | F can't load. | Blocked (SB+RC) | |
| 🔴 WD-09 | Premium lapse | L · P→F | Premium lapse with packs, your own fates and points. | The classic fates come back, and Sips. | – | Not tested | |

### 1.16 Princess / King Treatment (one phone)

- **Free:** the basic game and the default verdicts (Bare Minimum / Treatment).
- **Premium:**
  - Packs: Dating, Relationships, Luxury, Funny, Toxic Traits, Couples.
  - Your own cards and categories; category filters; saved decks.
  - Your own verdicts (label, colour, icon).
  - Card designs and tables.
- **Note:** the "voting visuals" are the card designs and verdict colours; no characters were built (feature matrix).

| ID | Feature | Env · State | Steps | Expected | Free-user check | Status | Notes / bugs / screenshots |
|---|---|---|---|---|---|---|---|
| 🔴 PT-00 | Classic regression | L · F | Play through a deck. | The default verdicts work. | – | Not tested | |
| 🔴 PT-01 | Locks | L · F | Tap "Green Flag or Red Flag, 10/10 or Dealbreaker…", the Premium packs, your own cards, filters, decks and the Premium looks. | Lock check. | Nothing changes. | Not tested | |
| PT-02 | Card packs | L · P | Turn packs on and off and play. | Only those cards appear. | Locked for F. | Not tested | |
| PT-03 | Your own cards and categories | L · P | Add, edit and delete cards with categories. | They appear in play. | Locked for F. | Not tested | |
| PT-04 | Category filters | L · P | Turn categories off. | Those cards never appear. | Locked for F. | Not tested | |
| PT-05 | Your own verdicts | L · P | 1. Make a pair with labels, colours and icons. 2. Turn on "Play with these verdicts" and start. 3. Change the verdicts mid-game. | The pair shows in play and is fixed at the start. Off: "Bare Minimum or Treatment, as always." | Locked for F. | Not tested | |
| PT-06 | Saved decks | L · P | The shelf cycle, then reload. | Changes persist. | Locked for F. | Not tested | |
| PT-07 | Card designs and tables | L · P | Pick Neon, paper, gold. | Readable. | Preview only for F. | Not tested | |
| PT-08 | Share and load a deck | SB+RC · P | Share and load. | Same deck. | F can't load. | Blocked (SB+RC) | |
| 🔴 PT-09 | Premium lapse | L · P→F | Premium lapse with your own verdicts on. | The default verdicts and the classic cards come back. | – | Not tested | |

### 1.17 He's a 10/10, but… (one phone)

- **Free:** the basic game and the classic modes.
- **Premium:**
  - Packs: Dating, Relationships, Red Flags, Green Flags, Funny, Toxic Traits, Couples.
  - Your own cards and categories; category filters; saved decks.
  - Your own modes: up to 6, each with a name and its own wording.
  - Card designs and tables.

| ID | Feature | Env · State | Steps | Expected | Free-user check | Status | Notes / bugs / screenshots |
|---|---|---|---|---|---|---|---|
| 🔴 TEN-00 | Classic regression | L · F | Play with each classic mode under "Who's it about?". | As before. | – | Not tested | |
| 🔴 TEN-01 | Locks | L · F | Tap "Your wording, like "They're a 10, but…"", the Premium packs, your own cards, filters, decks and the looks. | Lock check. | Nothing changes. | Not tested | |
| TEN-02 | Your own modes | L · P | 1. Add a mode with a name and a lead ("They're a 10, but…"). 2. Add 6, then try a 7th. 3. Play one. 4. Delete one. | Cards start with your wording. A 7th mode is refused. | Locked for F. | Not tested | |
| TEN-03 | Card packs | L · P | Turn packs on and off. | Only those cards appear. | Locked for F. | Not tested | |
| TEN-04 | Your own cards and categories | L · P | Add, edit, delete. | They appear in play. | Locked for F. | Not tested | |
| TEN-05 | Category filters | L · P | Turn categories off. | Those cards never appear. | Locked for F. | Not tested | |
| TEN-06 | Saved decks | L · P | The shelf cycle, then reload. | Changes persist. | Locked for F. | Not tested | |
| TEN-07 | Card designs and tables | L · P | Pick Premium looks. | Readable. | Preview only for F. | Not tested | |
| TEN-08 | Share and load | SB+RC · P | Share and load. | Same deck. | F can't load. | Blocked (SB+RC) | |
| 🔴 TEN-09 | Premium lapse | L · P→F | Premium lapse with your own mode picked. | The classic modes and cards come back. | – | Not tested | |

### 1.18 Party (one phone, 3D)

- **Free:**
  - 2 built-in boards: Classic and House party.
  - Boards and drafts saved before this version (grandfathered; a fresh install has none).
  - The classic pawns (20 colours) and the classic rules.
  - Deleting your own boards and drafts.
- **Premium:**
  - Board packs: Beach bar and Ski hut, each with its own world.
  - The board editor: create, save, edit, share. Loading friends' boards.
  - The pawn collection: Gold, Disco and 10 figures, 12 pawns in all.
  - Game settings: short game; one, two or a small die; exact or reach finish; a 6 rolls again.
  - Worlds (Neon night, Sunset, Forest) and dice.
- **Excluded:** Tournament.

| ID | Feature | Env · State | Steps | Expected | Free-user check | Status | Notes / bugs / screenshots |
|---|---|---|---|---|---|---|---|
| 🔴 PTY-00 | Classic regression | L · F | 1. Play a full game on Classic, with 3 players. 2. Play House party. | Rolls, fields, bridges, tunnels and mini-games work as before. | – | Not tested | |
| 🔴 PTY-01 | Locks | L · F | 1. In "Board", tap Beach bar and Ski hut, and make a board. 2. Tap "Share or load a board". 3. In "World & dice", tap a Premium tile. 4. Tap "Game length, dice, finish and more". 5. In "Pawns", tap Gold, Disco and a figure. | Lock check on every one. Classic and House party stay free. | The editor can't be opened to make a board. | Not tested | |
| PTY-02 | Board packs | L · P | Play Beach bar and Ski hut. | Each has its own world, and the game completes. | Locked for F. | Not tested | |
| PTY-03 | Board editor | L · P | Make a board, save it, edit it, play it. Try an invalid board. | A valid board plays. An invalid one can't be saved, with a clear message. | Locked for F. | Not tested | |
| 🔴 PTY-04 | Deleting your own boards stays free | L · P→F | Make a board as P. Switch to F and delete it from its ⋯ menu. | Deleting works for F. | – | Not tested | |
| PTY-05 | Game settings | L · P | Try each: short game, two dice, the small die (shows 1–3), reach finish, a 6 rolls again. | Each applies. A short game starts a third of the way in, never on a bridge. | Locked for F. | Not tested | |
| PTY-06 | Pawn collection | L · P | Give players Gold, Disco and figures. | They show in 3D in play. | Locked for F. | Not tested | |
| 🔴 PTY-07 | More players than classic colours | L · F | Add 21 players (one more than the 20 classic pawns). | Every player still gets a pawn they can tell apart. Nobody is blocked. | – | Not tested | |
| PTY-08 | Worlds and dice | L · P | Pick Neon night, Sunset, Forest and Premium dice. | The world changes and the dice stay readable. | Preview only for F. | Not tested | |
| PTY-09 | Share a board / load by code | SB+RC · P | Share a board; load it on a second Premium phone and play it. | Same board. | **F can't load**, and the server refuses a free account (migration `20261202000000`). | Blocked (SB+RC) | |
| 🔴 PTY-10 | Exclusion: no tournament | L · P | Look through all the settings. | No tournament exists. | – | Not tested | |
| 🔴 PTY-11 | Premium lapse | L · P→F | Premium lapse with Beach bar, game settings and a figure pawn. | The next game uses a free board, classic rules and a classic pawn. Your boards are kept. | – | Not tested | |

### 1.19 Egyptian Rat Screw (one phone and rooms, `rules-ers-1`)

- **Free:** Classic.
- **Premium:** slap rules on/off plus up to 6 combinations of your own; Chaos and Survival (3 lives); a tournament; presets; card backs and tables.
- **Excluded:** Custom Deck Settings.

| ID | Feature | Env · State | Steps | Expected | Free-user check | Status | Notes / bugs / screenshots |
|---|---|---|---|---|---|---|---|
| 🔴 ERS-00 | Classic regression | L, D · F | Classic, on one phone and in a room, with simultaneous slaps. | As before. Simultaneous slaps are settled the same on every phone. | – | Not tested | |
| 🔴 ERS-01 | Locks | L · F | Tap Chaos, Survival, the locked "Slap rules", "Tournament", and the looks. | Lock check. | Nothing changes. | Not tested | |
| ERS-02 | Slap rules | L · P | Turn rules off; add combinations (a value, or two values on top of each other), up to 6; try a 7th. | Slaps follow your rules. A 7th is refused. | Locked for F. | Not tested | |
| ERS-03 | Chaos | L · P | Play Chaos. | A 7 turns the direction. | Locked for F. | Not tested | |
| ERS-04 | Survival | L · P | Play Survival. | A wrong slap costs one of 3 lives; the last player in wins. | Locked for F. | Not tested | |
| ERS-05 | Tournament | L · P | Play 3 games. | The most wins takes it. | Locked for F. | Not tested | |
| ERS-06 | Presets | L · P | The shelf cycle, then reload. | Changes persist. | Locked for F. | Not tested | |
| 🔴 ERS-07 | Exclusion: no deck settings | L · P | Look through all the settings. | The deck can't be changed. | – | Not tested | |
| ERS-08 | Card backs and tables | L · P | Pick Premium looks. | Readable. | Preview only for F. | Not tested | |
| ERS-09 | Share and load | SB+RC · P | Share and load. | Same rules. | F can't load. | Blocked (SB+RC) | |
| 🔴 ERS-10 | Premium lapse | L · P→F | Premium lapse. | The next game is classic. | – | Not tested | |

### 1.20 Color Clash (one phone and rooms, `rules-clash-1`)

- **Free:** full Classic.
- **Premium:**
  - Chaos and Reverse.
  - A deck builder over the existing card types and colours only.
  - "Dazwischen werfen".
  - A tournament; presets; tables.
- **Excluded:** a generic Custom Rules Editor.

| ID | Feature | Env · State | Steps | Expected | Free-user check | Status | Notes / bugs / screenshots |
|---|---|---|---|---|---|---|---|
| 🔴 CC-00 | Classic regression | L, D · F | Full classic game, on one phone and in a room. | As before. | – | Not tested | |
| 🔴 CC-01 | Locks | L · F | Tap Chaos, Reverse, "Dazwischen werfen", the locked Deck, "Tournament", and the Premium tables. | Lock check. | Nothing changes. | Not tested | |
| CC-02 | Chaos | L · P | Play Chaos. | +2 and +4 answer each other. | Locked for F. | Not tested | |
| CC-03 | Reverse | L · P | Play Reverse. | Play starts the other way, and the next number down goes on in any colour. | Locked for F. | Not tested | |
| CC-04 | Deck builder | L · P | Change the colours and counts; make a deck too small for the table. | Only existing card types are offered. A deck too small for the table plays the classic deck. | Locked for F. | Not tested | |
| CC-05 | Dazwischen werfen | D · P host | Room with 3 phones. Throw in an identical card (same colour and number, or the same action and colour) out of turn. Try a non-identical one. Two phones throw at once (#74). | The thrower takes over and play goes on from them in the normal direction. Action effects resolve. A non-identical card is refused. A simultaneous throw is settled the same on every phone. | Locked for F. | Not tested | |
| CC-06 | Tournament | L · P | Play 3 games. | The most wins takes it. | Locked for F. | Not tested | |
| CC-07 | Presets | L · P | The shelf cycle, then reload. | Changes persist. | Locked for F. | Not tested | |
| 🔴 CC-08 | Exclusion: no generic rules editor | L · P | Look through all the settings. | Only the listed options exist. | – | Not tested | |
| CC-09 | Tables | L · P | Pick a Premium table. | Readable. | Preview only for F. | Not tested | |
| CC-10 | Share and load | SB+RC · P | Share and load. | Same configuration. | F can't load. | Blocked (SB+RC) | |
| 🔴 CC-11 | Premium lapse | L · P→F | Premium lapse. | The next game is classic. | – | Not tested | |

### 1.21 Spellbound (one phone and rooms, `rules-spell-1`)

- **Free:** Classic.
- **Premium:**
  - Team mode: 4 or 6 players, partners across.
  - Match settings: rounds from 1 to all; cards each round rising, falling or always the same.
  - A tournament of 3/5/7 matches.
  - Dark Magic, Elemental and Medieval cards and tables.
- **Excluded:** rule sets, Chaos/No-Trump, presets.

| ID | Feature | Env · State | Steps | Expected | Free-user check | Status | Notes / bugs / screenshots |
|---|---|---|---|---|---|---|---|
| 🔴 SPB-00 | Classic regression | L, D · F | Classic match, on one phone and in a room. | Bids, tricks, Archmages, Fools and trumps are as before. | – | Not tested | |
| 🔴 SPB-01 | Locks | L · F | Tap "Rounds, and how many cards each round", "Two teams", "Tournament", and the Premium cards. | Lock check. | Nothing changes. | Not tested | |
| SPB-02 | Match settings | L · P | Set 3 rounds with cards falling, then always the same. | The deal follows your settings. | Locked for F. | Not tested | |
| SPB-03 | Team mode | D · P host | Room with 4 phones, then 6. | Partners sit across, and the team scores its bids and tricks together. Both partners see the team points. | Locked for F. | Not tested | |
| SPB-04 | Tournament | L · P | Play 3 matches. | The most matches wins. | Locked for F. | Not tested | |
| SPB-05 | Fantasy cards and tables | L · P | Pick each theme. | All faction symbols stay distinguishable. | Preview only for F. | Not tested | |
| 🔴 SPB-06 | Exclusions | L · P | Look through all the settings. | No rule sets, no Chaos/No-Trump, no presets or Save/Share shelf. | – | Not tested | |
| 🔴 SPB-07 | Premium lapse | L · P→F | Premium lapse. | The next match is classic. | – | Not tested | |

### 1.22 Number Flip (one phone)

- **Free:** Classic (with 2 or more, a tournament of 1–10 rounds) and 4 players; the 1–9 and 1–12 boxes; Normal and Hard.
- **Premium:**
  - Survival, Daily challenge, Time attack.
  - Challenges: save, rename, edit, delete, share, load by code, report.
  - Advanced settings: Time attack's limit. (The custom box was removed; a saved custom box plays on 1–9.)
  - 2 v 2 teams; box and dice designs.

| ID | Feature | Env · State | Steps | Expected | Free-user check | Status | Notes / bugs / screenshots |
|---|---|---|---|---|---|---|---|
| 🔴 NF-00 | Classic regression | L · F | 1. Classic with 2 players on the 1–9 box, Normal. 2. Then 1–12, Hard. 3. Then "4 players". | The rules are as before. Lowest score wins the round. Hard: only the total, or the two dice themselves. | – | Not tested | |
| 🔴 NF-01 | Locks | L · F | In the Mode dropdown, pick Survival, Daily challenge, Time attack, Challenges. Tap "2 v 2 teams", "Your challenges", and the Premium tiles in "Dice & box". | Lock check on each. 1–9, 1–12, Normal, Hard, Classic and 4 players stay free. | Nothing changes. | Not tested | |
| NF-02 | Classic tournament | L · F | Classic with 2, 3 and 5 players; set the rounds; play to the end. | Each round: 2 players 1/0 points, 3 players 2/1/0, more 3/2/1 and the rest 0; a tie shares the better place. The round's box scores show apart from the tournament points. Level on points: the lower total of all boxes is ahead. Play again, Change the mode, Back to games. | Free. | Not tested | |
| NF-03 | Survival | L · P | Play Survival. | 3 lives each; the highest score of a round loses one. | Locked for F. | Not tested | |
| NF-04 | Daily challenge | L · P | Play on two phones on the same day. | The same dice on both. "Beat the others, and your best." | Locked for F. | Not tested | |
| NF-05 | Time attack | L · P | Play, and change the time limit. | Whatever is still open when time runs out counts. | Locked for F. | Not tested | |
| NF-06 | Custom box removed | L · P | Open the setup with a custom box saved by an older version. | Only 1–9 and 1–12 show; the game plays on 1–9. | Same for F. | Not tested | |
| NF-07 | 2 v 2 teams | L · P | 4 players, teams on. | 1st and 3rd play against 2nd and 4th. The lower team total wins; team rankings show. | Locked for F. | Not tested | |
| NF-08 | Challenges | L · P | Make a row of dice, a box and a level; save, rename, edit, delete; play it. | Everyone plays the same rolls. | Locked for F. | Not tested | |
| NF-09 | Share, load and report a challenge | SB+RC · P | Share; load it on a second phone; report it there. | It loads. Reporting confirms and deletes it from that phone. | F can't load. | Blocked (SB+RC) | |
| NF-10 | Dice and box designs | L · P | Pick Premium box and dice designs. | The numbers on the flaps and the dice stay readable. | Preview only for F. | Not tested | |
| 🔴 NF-11 | Premium lapse | L · P→F | Premium lapse with Survival and teams. | The next game is Classic with a free box. | – | Not tested | |

### 1.23 Mega Tic Tac Toe (one phone)

- **Free:** Classic.
- **Premium:**
  - Blitz (5/10/20 s; when time is up a legal move is played), best of 3/5, Ultimate Challenge.
  - Board settings: win by a row, the most boards, or a row and else the most boards.
  - A tournament of 3/5/7; start positions (saved, shared).
  - Board designs: Neon, Wood, Minimal, Dark.
  - The only board size is 3×3 of 3×3 (#89).
- Everything is under the **Rules & board** button.

| ID | Feature | Env · State | Steps | Expected | Free-user check | Status | Notes / bugs / screenshots |
|---|---|---|---|---|---|---|---|
| 🔴 TTT-00 | Classic regression | L · F | Full classic game. | The sending rule and the fallback for a won or full board are as before. | – | Not tested | |
| 🔴 TTT-01 | Locks | L · F | In Rules & board, tap "Blitz, best of 3 or 5, Ultimate Challenge", "How a game is won", "Tournament", "Start positions", and the Premium designs. | Lock check. | Nothing changes. | Not tested | |
| TTT-02 | Blitz | L · P | 5 s per move; let the time run out. | A legal move is played. | Locked for F. | Not tested | |
| TTT-03 | Best of 3/5 | L · P | Play best of 3. | It ends after 2 wins. | Locked for F. | Not tested | |
| TTT-04 | Ultimate Challenge | L · P | Draw a small board. | It counts for both. | Locked for F. | Not tested | |
| TTT-05 | Board settings | L · P | Try each win condition. | Each decides as described. | Locked for F. | Not tested | |
| TTT-06 | Tournament | L · P | Play 3 games. | A point per win; the most points wins. | Locked for F. | Not tested | |
| TTT-07 | Start positions | L · P | Set marks; save, rename, edit, delete; play one. | The game starts from the position. | Locked for F. | Not tested | |
| TTT-08 | Board designs | L · P | Pick each design. | Minimal has its own marks. X and O stay distinguishable. | Preview only for F. | Not tested | |
| TTT-09 | Share and load a start position | SB+RC · P | Share and load. | Same position. | F can't load. | Blocked (SB+RC) | |
| 🔴 TTT-10 | Premium lapse | L · P→F | Premium lapse. | The next game is classic. | – | Not tested | |

### 1.24 Beat the Deck (one phone)

- **Free:** Classic.
- **Premium:**
  - Difficulty: 5/9/12 places; easy, normal, hard.
  - Survival (3 lives), Time attack (3 min), Perfect run.
  - Daily and weekly cards; challenges of your own (saved and shared).
  - Personal records; card backs and tables.
- Everything is under the **Modes & challenges** button.

| ID | Feature | Env · State | Steps | Expected | Free-user check | Status | Notes / bugs / screenshots |
|---|---|---|---|---|---|---|---|
| 🔴 BTD-00 | Classic regression | L · F | Play classic to a win or a loss. | The win and loss conditions are as before. | – | Not tested | |
| 🔴 BTD-01 | Locks | L · F | In Modes & challenges, tap Survival, Time attack, Perfect run, "5, 9 or 12 places, easy or hard", daily/weekly, challenges, records, and the looks. | Lock check. | Nothing changes. | Not tested | |
| BTD-02 | Difficulty | L · P | 5, then 12 places; easy (the same rank counts as right), hard (never the same place twice in a row). | As described. | Locked for F. | Not tested | |
| BTD-03 | Survival, Time attack, Perfect run | L · P | Play each. | 3 lives before a place is lost; the whole deck in 3 minutes; not one wrong guess. | Locked for F. | Not tested | |
| BTD-04 | Daily and weekly | L · P | Play on two phones. | The same cards for everyone, with classic rules. | Locked for F. | Not tested | |
| BTD-05 | Challenges | L · P | Make one (the order of the cards and the setup); save, rename, edit, delete; play it. | Everyone plays the same deck. | Locked for F. | Not tested | |
| BTD-06 | Personal records | L · P | Play several games. | Win rate, best result and streaks are right. A stat with no data shows as unavailable, not 0. | Locked for F. | Not tested | |
| BTD-07 | Card backs and tables | L · P | Pick Premium looks. | Readable. | Preview only for F. | Not tested | |
| BTD-08 | Share and load a challenge | SB+RC · P | Share and load. | Same deck. | F can't load. | Blocked (SB+RC) | |
| 🔴 BTD-09 | Premium lapse | L · P→F | Premium lapse. | The next game is classic. Records are kept. | – | Not tested | |

### 1.25 Accordion (one phone)

- **Free:** Classic.
- **Premium:**
  - Rule sets: only rank, only suit, up to 5 piles back.
  - Difficulty: 52/40/32 cards; 1–4 cards at the start; easy, normal, hard.
  - Undo and the move history; daily and weekly; challenges of your own; card backs and tables.

| ID | Feature | Env · State | Steps | Expected | Free-user check | Status | Notes / bugs / screenshots |
|---|---|---|---|---|---|---|---|
| 🔴 ACC-00 | Classic regression | L · F | Play classic with 52 cards. | Moves are legal as before. | – | Not tested | |
| 🔴 ACC-01 | Locks | L · F | In Modes & challenges, tap "Only rank, only suit, longer moves", "Deck size, start, easy or hard moves", daily, challenges, Undo and History. | Lock check. | No undo for F. | Not tested | |
| ACC-02 | Rule sets | L · P | Play each. | Only those moves are allowed. | Locked for F. | Not tested | |
| ACC-03 | Difficulty | L · P | 32 cards, 4 at the start, hard. | As set. | Locked for F. | Not tested | |
| ACC-04 | Undo and history | L · P | Make 5 moves, undo 3, open History. | The moves are taken back. The history lists every move. | Locked for F. | Not tested | |
| ACC-05 | Daily and weekly | L · P | Play on two phones. | The same deal. | Locked for F. | Not tested | |
| ACC-06 | Challenges | L · P | Make one; save, rename, edit, delete; play it. | The same deal. | Locked for F. | Not tested | |
| ACC-07 | Card backs and tables | L · P | Pick Premium looks. | Readable. | Preview only for F. | Not tested | |
| ACC-08 | Share and load | SB+RC · P | Share and load. | Same deal. | F can't load. | Blocked (SB+RC) | |
| 🔴 ACC-09 | Premium lapse | L · P→F | Premium lapse. | The next game is classic. | – | Not tested | |

### 1.26 4er / Vierer (one phone and rooms, 4 players, `rules-vierer-1`)

- **Free:** Classic (Damenrunde, Kreuz-König, Stiche, Bubenrunde).
- **Premium:**
  - Points of your own; Hardcore and Strategic.
  - Your own round sequence: any order, repeats, up to 12 rounds, a fresh deal each.
  - 2 v 2 teams; a tournament; presets (tournament length included); card backs and tables.

| ID | Feature | Env · State | Steps | Expected | Free-user check | Status | Notes / bugs / screenshots |
|---|---|---|---|---|---|---|---|
| 🔴 VIE-00 | Classic regression | L, D · F | A full classic game, on one phone and in a room. | The four rounds and their scoring are as before. | – | Not tested | |
| 🔴 VIE-01 | Locks | L · F | Tap Hardcore, Strategic, Points, "Which rounds, in which order, how often", "Two teams", "Tournament", and the looks. | Lock check. | Nothing changes. | Not tested | |
| VIE-02 | Points of your own | L · P | Change the values for Queens, the King of clubs, tricks and the Jacks round. | They are scored as set. | Locked for F. | Not tested | |
| VIE-03 | Hardcore | L · P | Play Hardcore. | All 13 tricks are played, and the last one costs +20, shown in the trick bubble on every phone. It is explained before the start, in play and in the rules. | Locked for F. | Not tested | |
| VIE-04 | Strategic | L · P | Play Strategic and pass in the Jacks round. | Each pass scores +5. | Locked for F. | Not tested | |
| VIE-05 | Round sequence | L · P | 1. 2× Damenrunde, 3× Kreuz-König, in your own order (up to 12). 2. Try a 13th. | Each round has a fresh deal and the points add up. Play shows the planned sequence and the rounds still to come. A 13th is refused. | Locked for F. | Not tested | |
| VIE-06 | 2 v 2 teams | L · P | Teams on. | Partners sit across; the team totals add up. | Locked for F. | Not tested | |
| VIE-07 | Tournament | L · P | Play 3 games. | Scores add up; the lowest total wins. | Locked for F. | Not tested | |
| VIE-08 | Presets | L · P | Save everything, including the sequence and the tournament; reload; load it. | The whole configuration comes back. | Locked for F. | Not tested | |
| VIE-09 | Card backs and tables | L · P | Pick Premium looks. | Readable. | Preview only for F. | Not tested | |
| VIE-10 | Share and load | SB+RC · P | Share and load. | Same configuration. | F can't load. | Blocked (SB+RC) | |
| 🔴 VIE-11 | Premium lapse | L · P→F | Premium lapse. | The next game is classic. | – | Not tested | |

### 1.27 Pub Quiz (room quiz and one-phone quiz, `rules-quiz-1`)

- **Free** (decided 2026-12-01):
  - Categories: General Knowledge, Geography, History, Sports, Music & Movies (shown as Film & TV and Music & stars).
  - Classic open questions only; Easy and Medium.
  - Room quiz and one-phone quiz, 10/20/30 questions, the buzzers.
- **Premium:**
  - Every other category (Science, Food & drink, Gaming, Art & fashion, Mythology, Reality TV, Decades).
  - Every other question type (True or false, Estimate, What came first, Two truths and a lie, Odd one out, Wordplay & logic, Badly explained, Connections).
  - Hard and Impossible.
  - Quiz packs (Couples, Party & Pop Culture); your own questions.
  - Advanced settings: count 5–50, points 1–3, penalty 0–2, seconds.
  - Sudden Death, Speed, Wager (stake 1–3, points only), Survival (3 lives).
  - Saved quizzes; quiz designs.

| ID | Feature | Env · State | Steps | Expected | Free-user check | Status | Notes / bugs / screenshots |
|---|---|---|---|---|---|---|---|
| 🔴 PQ-00 | Classic regression (free subset) | L, D · F | 1. A one-phone quiz with the free categories, Easy, 20 questions. 2. A room quiz with 3 buzzer phones. | It is a full, playable quiz. Buzzers, scoring and the end are as before. | – | Not tested | |
| 🔴 PQ-01 | Locks and free-subset text | L · F | 1. Check Categories, Question types, levels, Mode, "Question count, scoring, time", "Write your own questions", the packs, "Saved quizzes", and "Quiz designs". 2. Read the free setup's explanation. | Exactly the free subset is selectable; everything else shows the lock check. The setup says which categories, types and levels are free. | No Premium category or question type can be added. | Not tested | |
| PQ-02 | All categories and types, Hard and Impossible | L · P | Pick a Premium category, each special question type, and Hard and Impossible. | Questions of those categories, types and levels are asked and scored. | Locked for F. | Not tested | |
| PQ-03 | Quiz packs | L · P | Turn on Couples, then Party & Pop Culture. | Their questions appear. | Locked for F. | Not tested | |
| PQ-04 | Your own questions | L · P | 1. Write questions with an answer, a category and a level. 2. Edit one, delete one. 3. Play a room quiz. | They appear in the quiz and on the buzzer phones. | Locked for F. | Not tested | |
| PQ-05 | Advanced settings | L · P | 5, then 50 questions; points 3; penalty 2; set the seconds. | Applied. | Free: 10/20/30 only. | Not tested | |
| PQ-06 | Sudden Death | L, D · P | Play it. | Out at the first wrong answer. | Locked for F. | Not tested | |
| PQ-07 | Speed | L, D · P | Play it. | There is a clock on every question. | Locked for F. | Not tested | |
| 🔴 PQ-08 | Wager | D · P host | Room: buzz and stake. | The stake is 1–3 **points**, never drinks. Known #102: the stake is picked on the buzz. | Locked for F. | Not tested | |
| PQ-09 | Survival | L, D · P | Play it. | 3 lives. | Locked for F. | Not tested | |
| PQ-10 | Saved quizzes | L · P | Save the categories, types, levels, settings and your questions; rename, edit, delete; reload; load. | The whole quiz comes back. | Locked for F. | Not tested | |
| PQ-11 | Quiz designs | L, D · P | Pick Neon, retro, gold. | The quizmaster and buzzer screens change and stay readable. | Preview only for F. | Not tested | |
| 🔴 PQ-12 | Free host in a room | D · F host, P guest | A free host makes a quiz; a Premium guest joins. | Free categories only. The guest can't add Premium content. | – | Not tested | |
| PQ-13 | Share and load a quiz | SB+RC · P | Share and load. | Same quiz, with your own questions. | F can't load. | Blocked (SB+RC) | |
| 🔴 PQ-14 | Premium lapse | L · P→F | Premium lapse with a saved quiz that has Premium categories. | The quiz plays its free part and shows a notice. Nothing is deleted. | – | Not tested | |

---

## 2. Premium locks, labels and paywall behaviour

| ID | Feature | Env · State | Steps | Expected | Free-user check | Status | Notes / bugs / screenshots |
|---|---|---|---|---|---|---|---|
| 🔴 LOCK-01 | Lock appearance (spec §4.1) | L, N · F | Look at five locked controls in different games: a mode, an editor, a preset shelf, a cosmetic tile, a board. | Each is in place, slightly muted, readable, with a small closed lock and "Premium". The rest of the screen does not look disabled. | – | Not tested | |
| 🔴 LOCK-02 | No lock on anything free | L · F | Walk through all 27 setups and Settings. | No free feature or base game carries a lock. | – | Not tested | |
| 🔴 LOCK-03 | Tap opens the contextual paywall | L, N · F | Tap five different locks. | Each opens "prost! Premium" naming that exact feature, with its description. Never nothing. | – | Not tested | |
| LOCK-04 | Paywall contents | L, N · F | Open Settings → prost! Premium. | A benefits list (No ads, Premium modes per game, the collection), "Every game stays free to play.", and Terms of use and Privacy policy links that open. | – | Not tested | |
| LOCK-05 | Browser paywall | L · F | Open the paywall in a browser. | "Premium is bought in the prost! app for iPhone and Android, not in the browser." No buy buttons. | – | Not tested | |
| 🔴 LOCK-06 | Store app without products | N · F | Open the paywall in the store app. | "Not available yet. Premium is coming to the store soon." No invented prices. Restore is shown. | – | Not tested | |
| LOCK-07 | "Not now" and the back button | L, N · F | Close with "Not now". Then open it again and use Android back. | It closes and the screen behind is unchanged. | – | Not tested | |
| 🔴 LOCK-08 | Never interrupts a game | L, N · F | Play 3 games to the end, including Next game. | The paywall only appears after a tap on Premium content or the Premium row. | – | Not tested | |
| 🔴 LOCK-09 | Premium removes every lock | L · P | Switch to P and walk through all setups. | No lock decoration remains; every Premium control works. | – | Not tested | |
| 🔴 LOCK-10 | Edited local storage grants nothing | L · F | In the browser's dev tools, add `localStorage` keys such as `prost:premium=true` and `prost:entitlements=["premium"]`, then reload. | Still Free, with every lock in place. | – | Not tested | |
| 🔴 LOCK-11 | No DEV simulator in production | N · F (also `npm run build` + `npm run preview`) | Open the paywall in the store app and in the production web build. | There is no "DEV:" button. | – | Not tested | |
| 🔴 LOCK-12 | Free games offline | N · F | Turn on airplane mode and play three one-phone games. | Everything free works offline. Premium state doesn't block anything free. | – | Not tested | |
| LOCK-13 | Premium lapse keeps saved content | L · P→F | Save presets in three games as P, then switch to F. | The saved items stay listed (locked). They come back with P. Nothing is deleted. | – | Not tested | |
| 🔴 LOCK-14 | No bypass through a saved pick or old state | L · P→F | As P, pick Premium modes in five games and leave the setup. Switch to F, open each game and press start immediately. | Every game starts with its free rules. No Premium rule runs while the classic one is shown, and the reverse doesn't happen either. | – | Not tested | |

---

## 3. Shared presets and share codes

The shelf ("Rule sets", "Decks", "Your rides", "Saved quizzes", …) is the same in every game. Sharing needs the backend **and** the server to know about Premium: a migrated Supabase test project plus a real (sandbox) entitlement, or a test row you insert in `public.entitlements` in a **non-production** project.

| ID | Feature | Env · State | Steps | Expected | Free-user check | Status | Notes / bugs / screenshots |
|---|---|---|---|---|---|---|---|
| SHARE-01 | Save, New, rename, delete | L · P | 1. Save a preset in any game. 2. "New". 3. Rename (try 41 characters). 4. Delete. 5. Reload. | Names are cut to 40 characters, changes persist, and "Nothing saved yet…" shows when empty. | The shelf is locked for F. | Not tested | |
| SHARE-02 | Limit on this phone | L · P | Save or load presets until the limit. | "That's the most this phone keeps. Delete one to load another." | – | Not tested | |
| SHARE-03 | Share a preset | SB+RC · P | Share a preset. | "Shared", with a 6-letter code and "Friends load it with this code." | Hidden or locked for F. | Blocked (SB+RC) | |
| SHARE-04 | Double tap on Share | SB+RC · P | Tap Share twice quickly. | One code, one request. | – | Blocked (SB+RC) | |
| SHARE-05 | Share without a backend | L · P (build without `VITE_SUPABASE_*`) | Look at a saved preset. | No Share button. | – | Not tested | |
| SHARE-06 | Load by code | SB+RC · P | On a second Premium phone, "Load a code", then Load. | "Loaded". The preset plays identically. | F can't load (locked). | Blocked (SB+RC) | |
| SHARE-07 | Bad or unknown code | SB · P | Load `AAAAAA` and a 3-letter code. | "Not loaded", with no crash. | – | Blocked (SB) | |
| 🔴 SHARE-08 | Server refuses sharing without Premium | SB · F | With a free account (no entitlement row), force a share call from dev tools, or with the DEV simulator on. | The server refuses. No code is created. | – | Blocked (SB) | |
| SHARE-09 | Code for another game or an old version | SB+RC · P | Load a Palace code in President. | A clear "Not loaded"; it fails gracefully. | – | Blocked (SB+RC) | |
| SHARE-10 | Report a loaded preset | SB+RC · P | Load a friend's preset → Report as inappropriate. | "Reporting…", then "Reported. Thanks, we'll look at it. It's also deleted from this phone." | – | Blocked (SB+RC) | |
| SHARE-11 | Report fails | SB+RC · P | Report while offline. | "Not reported", the preset is kept, and the Report button stays, so it can be tried again. | – | Blocked (SB+RC) | |
| 🔴 SHARE-12 | Store-safe text | SB+RC · P, N | Share a preset whose name or cards use wording the store app hides; load it in the store app. | The store app shows its neutral wording, never the raw text. | – | Blocked (SB+RC) | |
| SHARE-13 | Delete my data removes codes | SB+RC · P | Share a preset → Settings → "Delete my data on the server" → a friend loads the code → you share it again. | The friend gets "Not loaded". Sharing again gives a new working code. Deleting on the phone alone does not delete the shared copy (privacy text). | – | Blocked (SB+RC) | |
| SHARE-14 | Party boards share and load | SB+RC · P | Party → "Share or load a board". | Same as SHARE-03/06 for boards (PTY-09). | F can't load. | Blocked (SB+RC) | |

---

## 4. Cosmetics and collections

**Where:**
- **Settings → Cards:** card backs and card reveals.
- **Settings → Dice, tables & worlds:** dice, tables, the Number Flip box, the Party worlds.
- **In-game buttons:** "Cards & table", "Dice & table", "Race looks", "Wheels", "Board designs", "Quiz designs", "Pigs & table", "World & dice".
- Each sheet says "Only the look changes, never the game."

| ID | Feature | Env · State | Steps | Expected | Free-user check | Status | Notes / bugs / screenshots |
|---|---|---|---|---|---|---|---|
| 🔴 COS-01 | Locked tiles preview, can't be picked | L · F | Open each collection sheet. | Premium tiles show their preview, muted, with the lock. Tapping opens the paywall. The one in use is marked and stays the classic one. | – | Not tested | |
| COS-02 | Card backs across card games | L · P | Pick a Premium back in Settings → Cards. Open Palace, Trash, Speed, Beat the Deck. | The back is used in every card game. | – | Not tested | |
| COS-03 | Card reveals | L · P | Pick spin, drop, zoom; play Kings Cup. | Reveals change; reduced motion is respected (A11Y-08). | – | Not tested | |
| COS-04 | Dice | L · P | Pick Premium dice; open Number Flip, Party, 5000, Mäxchen. | Used everywhere, with every face readable. | – | Not tested | |
| COS-05 | Tables | L · P | Pick a Premium table; open 5000, Mäxchen, Schweinerei, Kings Cup, Klatschen, Palace, President, Arschloch, Speed. | Used, and the cards and dice stay readable. | – | Not tested | |
| COS-06 | Number Flip box and Party worlds | L · P | Pick each. | Used in their games. | – | Not tested | |
| COS-07 | Game-specific looks | L · P | Wheels, card designs (talk games), board designs (Mega TTT), fantasy cards, race looks, quiz designs, throw characters. | Each applies in its game (cross-check the game rows). | – | Not tested | |
| 🔴 COS-08 | Lapse: selection falls back | L · P→F | Pick Premium looks in every category, then switch to F. | Every game shows the classic look. The Premium tiles are locked again, and come back with P. | – | Not tested | |
| 🔴 COS-09 | Looks never change the game | L · P | Play Schweinerei with frogs and Party with Neon night. | Throws, hit areas, rolls and results behave as with the classic look. | – | Not tested | |
| COS-10 | Selection kept after restart | N · P | Pick looks, kill the app and reopen it. | The picks are kept (offline too). | – | Not tested | |
| COS-11 | App icons, avatars, frames, sound packs (spec §5.3) | – | – | Not built: the matrix says "icons, avatars and sounds later". The existing App icon setting in the store app is free and unchanged. | – | Blocked (not built) | |

---

## 5. Global Premium Hub and social features

The Hub (spec §7–§8) opens from the dock's third app ("Hub"): Discover, My Profile, Friends, Game Nights, Collection & Studio. Friends, groups, the feed and leaderboards need the social migration `20261208000000_social.sql` on a test project (SB); without a backend the Friends area shows the phone's own friend list. **Not built:** Premium profile styling. iOS widgets and Quick Actions: built in code, first compiled by an EAS build (HUB-14).

| ID | Feature | Env · State | Steps | Expected | Free-user check | Status | Notes / bugs / screenshots |
|---|---|---|---|---|---|---|---|
| 🔴 HUB-01 | Hub opens, five areas | L, N · F and P | Home → the dock's "Hub" → each of the five tiles, then back. | Each area opens with its title and back goes to the Hub. Nothing says "coming soon"; no tile leads nowhere. | – | Not tested | |
| 🔴 HUB-02 | Playing together stays free | L, N · F | Hub → Friends: Play together, Invite friends; Settings → Friends opens the same area. | No lock on any of it. Playing together is never paywalled (spec §7.2). | – | Not tested | |
| HUB-03 | Discover | L, N · F | Hub → Discover: All games, Challenges, Progress, Premium modes and packs. | All games lists every game; Bus Driver's daily challenge is free; the other challenges and every game's Premium row show the lock. | Locked rows open the paywall for that feature. | Not tested | |
| 🔴 HUB-04 | Free/Premium Hub policy | L · F, then P (DEV) | Tap every locked Hub row as F; then simulate Premium and repeat. | F: muted but readable, lock badge, the tap opens the paywall with that feature's text. P: the rows open. | Nothing Premium is usable as F. | Not tested | |
| HUB-05 | Friend codes and requests | SB · F on two phones | Phone A: "Get my friend code" (needs a name). Phone B adds it; A accepts; remove; add again; block; unblock. | Each step shows on both phones after a refresh; a blocked person can't find or add you. | All free. | Blocked (SB) | |
| 🔴 HUB-06 | Leaderboards and head-to-head checked on the server | SB+RC · F and P | As F, open the leaderboard and a friend's head-to-head. As DEV-simulated P (no server row), then as real P. | F: locked. DEV P: "Your Premium isn't confirmed by the server yet…". Real P: the board. Nothing about drinking. | The server refuses a free user (42501). | Blocked (SB+RC) | |
| HUB-07 | Activity feed and privacy | SB · F on two phones | Finish a game on A; check B's feed. Turn off "Share my activity" and "Share my stats" on A; finish another. | B sees the first game, not the second; A's stats vanish from boards. | Free. | Blocked (SB) | |
| HUB-08 | Shared groups | SB · F, P | Make a group, share its code, join on another phone, leave (owner passes on), delete. Open group stats. | Groups are free; group stats are Premium (server-checked). Full group (30) says so. | Group stats locked for F. | Blocked (SB) | |
| HUB-09 | Long-term stats | L · F, then P (DEV) | Finish a few games on different days; open My Profile. | F: the locked row. P: nights, games tried, best night, weekday, 30-day trends, recent games, "since" date. Nothing about drinking. | Locked for F. | Not tested | |
| HUB-10 | Titles and badges | L · F | Finish your first game; open My Profile → Badges → Title. | The badge shows; the title can be worn and taken off; only unlocked titles are offered. | Free. | Not tested | |
| HUB-11 | Game Night planner | L · F, then P (DEV) | Game Nights: Play now (free). As P: new night, add/reorder games, duration, date, repeat, start, next game, end, duplicate, delete. | F: Play now works, the planner is locked. P: every step works and survives a reload. | Planner locked for F. | Not tested | |
| HUB-12 | Deep links `prost://hub/<area>` | N · F | From Notes or Safari, open `prost://hub/friends`, `prost://hub/game-nights`, `prost://hub/nope`, with the app closed and running. | The area opens (an unknown one opens the Hub). Nothing else opens from a link. | – | Not tested | |
| HUB-13 | Android shortcuts and widget | N (Android) · F | Long-press the app icon; add the "prost! Hub" widget; tap each entry, in English and German. | Each opens its Hub area. | – | Not tested | |
| HUB-14 | iOS widget and Quick Actions (spec §10) | N (iOS EAS build) · F | Follow `docs/NATIVE_RELEASE_CHECKS.md`, "iOS: build and device test": widget small and medium, the four Quick Actions, app killed and running, light/dark, English and German. | Each opens its Hub area; the age gate comes first on a fresh install. | – | Not tested | |
| HUB-15 | Premium profile styling | – | – | Spec §7.2 (2). | – | Blocked (not built) | |
| HUB-16 | Code lookup limit | SB · F | Enter 101 wrong friend or group codes within 24 hours (friend add and group join count together). | Up to 100: "No one with that code." / "No group with that code." The 101st: "That’s the limit for now. Try again tomorrow, or remove some first." The next day it works again. | Free. | Blocked (SB) | |
| 🔴 HUB-17 | Failed actions keep what you typed | SB · F | Add a friend with a wrong code; turn on flight mode and remove a friend, leave a group, block someone. | A clear message each time. The code stays in the field; the sheet stays open; nothing disappears from the list until the server confirms. | – | Blocked (SB) | |
| HUB-18 | Group join messages | SB · F | Join with a wrong group code; join a group with 30 members. | "No group with that code." / "That group is full (30 people)." | Free. | Blocked (SB) | |
| HUB-19 | Editing a running Game Night | L · P (DEV) | Start a planned night. Edit it: reorder, remove the game being played, then remove every game. | The running night follows the edit (the next game is the new order's). With no games left the night ends. | – | Not tested | |
| HUB-20 | Hub look at phone and tablet width | L, N · F | Every Hub screen at phone width and on a tablet (or a wide browser), in English and German, light and dark. | Nothing cut off or overlapping; locked rows muted with the lock badge; each opens the paywall for its own feature. | Locks as HUB-04. | Not tested | Automated screenshots were taken on 2026-12-08 (not a manual pass). |
| 🔴 HUB-21 | A shortcut, widget or link never skips the age gate | N · F, fresh install | On a fresh install, open `prost://hub/friends` (or an Android shortcut) before answering the age gate. | The age gate shows first; the Hub area opens only after it. | – | Not tested | |

---

## 6. Battle Pass and progression

Achievements and season XP are decided on the server from verified games (`20261210000000_verified_sessions.sql`). Testing them needs every migration on a test project (SB), and for the pass a test season: a `public.seasons` row with test dates, levels and rewards **and** a `private.season_rules` row (defaults are model A). **No real season or reward is configured**, so production shows "No season is running right now." Only games finished on a signed-in phone, online, count. A season lasts 8 weeks (56 days); reaching level 40 earlier (very active players, from 36 days at the earliest) is intended, and the season stays open until its end date. Room games count as one-phone games on each phone until room sessions are switched on after the real-device room test.

| ID | Feature | Env · State | Steps | Expected | Free-user check | Status | Notes / bugs / screenshots |
|---|---|---|---|---|---|---|---|
| 🔴 PASS-01 | No season, no backend | L, N · F | Hub → Discover → Season Pass, without a backend and with one but no season. | "isn't available in this version" / "No season is running right now", and How it works. Nothing hangs or crashes. | – | Not tested | |
| PASS-02 | Achievements free, never about drinking | SB · F | Finish a few games on a signed-in phone; Hub → Discover → Achievements. | 26 achievements; progress from the server's counts (games, games tried, nights, categories, long games, weeks); "First round" unlocks after the first full game. Offline or without a backend the note says achievements are checked online. No achievement mentions drinking. | Free. | Blocked (SB) | |
| PASS-03 | Both tracks progress for everyone | SB · F | With a test season: finish a short game in under its minimum length, then a full game. Open the pass. | The rushed game adds nothing; the full one adds its XP (e.g. Trash 100 after 12 minutes); levels fill; free rewards can be claimed. | Premium rewards show the lock. | Blocked (SB) | |
| 🔴 PASS-04 | Retroactive Premium claim | SB+RC · F→P | Reach two levels as F, then buy Premium (or add the entitlement row), open the pass. | Both levels' Premium rewards can be claimed at once. | – | Blocked (SB+RC) | |
| 🔴 PASS-05 | Claims idempotent, no XP farming | SB · F | Claim twice (double tap, two phones). Finish the same short game 8 times on one game day; then keep playing past 1,000 XP that day and past 1,800 that week. | One claim. From the 7th finish of the same game, half XP. The pass stops at 1,000 for the game day (reset 10:00 UTC) and 1,800 for the week. The same game never counts twice. | – | Blocked (SB) | |
| PASS-06 | Season pass purchase unlocks only that season | RC | – | Spec §3.1, §15. | – | Blocked (RC) | |
| PASS-07 | Store: packs, standalone Quiz Packs, no double charge | RC | – | Spec §5.6. No products configured. | – | Blocked (RC) | |
| PASS-08 | Individually bought item unlocks only that item | RC | – | Spec §4.2, §15. | – | Blocked (RC) | |
| PASS-09 | Store page | L, N · F, P | Hub → Discover → Store. | Shows Premium and No Ads as active or not, looks unlocked, and "See what's on offer" opens the paywall. No price appears outside the store's list. | – | Not tested | |
| PASS-10 | Claimed rewards stay owned, never in a backup | SB · F | Claim a reward, restart the app; make a backup and restore it on a second phone. | The look stays unlocked after the restart; the second phone does not own it. | – | Blocked (SB) | |
| 🔴 PASS-11 | Finishes sent again, games in quick succession | SB · F | In a test season: start a game online, turn on flight mode before its end screen, then go online and finish two games quickly one after the other. Reopen the pass. | Every game counts exactly once; the finish made offline is sent when the pass loads again, with the server's time (so a game that sat open long counts no more than its full length). A game started offline never counts. | – | Blocked (SB) | |
| PASS-12 | "Claim all" when one claim fails | SB+RC · P→F | Reach levels with free and Premium rewards; let Premium lapse (or remove the row), then "Claim all". | The free rewards are claimed, the error names the problem, and the list shows the true state. | – | Blocked (SB+RC) | |
| 🔴 PASS-13 | Premium alone owns no season reward | SB+RC · P | With Premium and no XP in the test season, open Collection & Studio and the pass. | No season reward is owned or selectable; the premium track shows levels to reach, nothing claimable. Regular Premium looks stay unlocked. | – | Blocked (SB+RC) | |
| 🔴 PASS-14 | Buying Premium late gives only reached levels | SB+RC · F→P | Reach level 3 as F; buy Premium; try to claim premium rewards of levels 1–3 and 4. | 1–3 claimable at once; 4 is not until reached. | – | Blocked (SB+RC) | |
| 🔴 PASS-15 | Achievements can't be unlocked on the phone | SB · F | Edit local storage (or use an old build's stats) to claim 100 games; reopen Achievements. | Nothing unlocks that the server did not decide; no XP appears in the pass. | – | Blocked (SB) | |
| PASS-16 | Strong achievements need a linked account | SB · F | Open Achievements: Full house, Hall of fame, Social butterfly. | Each says it needs an Apple or Google account link and stays locked (linking is not built). | – | Blocked (SB) | |
| PASS-18 | Season length and early finish | SB · F | Create the test season with `ends_at = starts_at + 56 days`. Open the pass on day 1. Then, on a test project only, add ledger rows (service role) so the player reaches level 40 in their week 6. | "Week 1 of 8" on day 1. After level 40 in week 6 the pass still shows the season running until its end date, every reward stays claimable, nothing says the season ended. "How it works" says a season runs for 8 weeks. | – | Blocked (SB) | |
| PASS-17 | After the season | SB+RC · P | Let the test season end; open the pass; claim a reached free and a reached premium reward. | The free one can still be claimed; the premium one is refused ("season over"); games add no XP; achievements still unlock and wait in the bank. | – | Blocked (SB+RC) | |

---

## 7. Host Mode and multiplayer Premium behaviour

**What exists:**
- In room games the **host's** Premium sets the room's rules, and free guests play them.
- A phone without a game's capability makes the room play classic.

**Not built:** Advanced Host Mode (spec §9). The Game Night Planner is built (HUB-11).

The full real-device protocol is `PREMIUM_ROOM_TEST_PLAN.md`, scenarios A1–A19 for all 13 room games. Run that plan; the rows below are the summary gates.

| ID | Feature | Env · State | Steps | Expected | Free-user check | Status | Notes / bugs / screenshots |
|---|---|---|---|---|---|---|---|
| 🔴 ROOM-01 | Premium host, free guest | D · P host, F guest | For each room game, the host sets Premium rules and starts. | The guest plays by them, sees them read-only, and its own controls stay locked. | The free guest can't edit the rules. | Not tested | |
| 🔴 ROOM-02 | Free host, Premium guest | D · F host, P guest | Swap the roles. | The host's (free) rules apply, so the game is classic. The guest can't push rules. | – | Not tested | |
| 🔴 ROOM-03 | Older app in the room | D (+ a `b148c7d` build) | A6–A8 of the room test plan. | The lobby names who needs an update and the game is classic. Known: a late join into a 5000 team game crashes on the old phone only (outside the supported range). | – | Not tested | |
| 🔴 ROOM-04 | Premium ends mid-session | D · P→F host | A16. | The next game, round, race or rematch is classic, and the controls show as locked. Premium is never shown as active during a classic game. | – | Not tested | |
| 🔴 ROOM-05 | Reconnect, lock, network switch | D | A10–A12. | Same seat; the state catches up; no lost state. | – | Not tested | |
| 🔴 ROOM-06 | Host leaves, guest removed | D | A13–A14. | "The host closed the room." / "The host removed you from the room." Nobody is stuck. | – | Not tested | |
| 🔴 ROOM-07 | Turn order and simultaneous actions | D | A17. | The same on every phone. | – | Not tested | |
| 🔴 ROOM-08 | Scores and completion | D | A18. | Totals are identical on every phone. | – | Not tested | |
| ROOM-09 | Mixed German and English phones | D | One game with both languages. | Rules lines and notices are translated, and the state is identical. | – | Not tested | |
| ROOM-10 | iOS and Android in one room, on the store app | N (2+ phones) | Repeat ROOM-01 in the store app. | As ROOM-01. | – | Not tested | |
| ROOM-11 | Advanced Host Mode | – | – | Spec §7.4 and §9. | – | Blocked (not built) | |
| ROOM-12 | Game Night run with free guests | D · P host, F guests | Start a planned night (HUB-11), play its games in a room. | Free guests join and play every game of the night; only the host's phone holds the plan. | Guests need nothing. | Not tested | |

---

## 8. Cloud Sync and account identity

What exists:
- Cloud Sync (free, off by default): "Keep my backup up to date" in Settings → New phone? (needs `20261208000100_backup_sync.sql`);
- the free backup code;
- "Delete my data on the server";
- the anonymous Supabase user id that purchases are tied to (`PREMIUM_BILLING_SETUP.md`, "Identity lifecycle").

| ID | Feature | Env · State | Steps | Expected | Free-user check | Status | Notes / bugs / screenshots |
|---|---|---|---|---|---|---|---|
| SYNC-01 | Backup code and restore still work | N (or L with backend) · F | Settings → "Make a backup code" → on a second phone "Bring in a backup". | Players, boards, settings and stats arrive. | Free, with no lock. | Not tested | |
| 🔴 SYNC-02 | A backup never carries Premium | N/L · P → second phone F | Back up on the Premium phone; bring it in on a free phone. | The second phone is still Free, with every lock in place. Presets arrive but stay locked. | – | Not tested | |
| 🔴 SYNC-03 | A backup never carries the login | N/L | Back up, then bring it in on a second phone. | The second phone keeps its own anonymous id (it can't act as the first). Check in a test project that the two user ids differ. | – | Not tested | |
| SYNC-04 | Anonymous id made on first use | SB · F | Fresh install → open the paywall. | One anonymous user appears in the test project. No e-mail or name is asked for. | – | Blocked (SB) | |
| SYNC-05 | Purchase tied to the id | SB+RC · P | Buy in sandbox. | RevenueCat's app user id equals the Supabase id; `public.entitlements` has a `premium` row for it. | – | Blocked (SB+RC) | |
| SYNC-06 | New phone or reinstall: Restore moves the purchase | SB+RC | Reinstall (new id) → Restore. | Premium is back. The TRANSFER moves the rows from the old id to the new one. | – | Blocked (SB+RC) | |
| SYNC-07 | Delete my data keeps purchases | SB+RC · P | Settings → "Delete my data on the server". | Backups, shares and reports are gone. Premium stays. | – | Blocked (SB+RC) | |
| SYNC-08 | Rate limit doesn't hurt normal use | SB+RC · F→P | Open the paywall 7 times in 10 minutes, then buy. | Premium reaches the server (the share works right after). No 429 shows anywhere. | – | Blocked (SB+RC) | |
| SYNC-09 | Cloud Sync keeps the backup up to date | SB · F | Make a backup code, turn on "Keep my backup up to date", change your name, send the app to the background, wait 10 minutes and repeat; bring the code in on a second phone. | The second phone gets the newer name with the same code. The hint shows the last update time. | Free. | Blocked (SB) | |
| SYNC-10 | Cloud Sync after a restore or delete | SB · F | On the second phone (restored), look at the switch; on the first, "Delete my data on the server". | Second phone: "This phone has no backup on the server. Make a backup code first." First: the switch is off. Nothing fails silently. | – | Blocked (SB) | |
| 🔴 SYNC-11 | A restore keeps the new phone's own Hub state | N/L · F | Phone A: join the Hub (friend code), open the Season Pass, turn on Cloud Sync, make a backup code. Phone B: bring the backup in. | Phone B keeps its own friend code (or none), its own season state and its own Cloud Sync switch; nothing from A's account appears. Players, boards and settings arrive. | – | Not tested | |
| 🔴 SYNC-12 | "Delete my data" also clears the phone's Hub state | SB · F | With friends, a season joined and Cloud Sync on: Settings → "Delete my data on the server". | Cloud Sync is off; Friends asks to "Get my friend code" again; the pass joins afresh; claimed season looks are gone. | – | Blocked (SB) | |
| SYNC-13 | Updates less than a minute apart | SB · F | Make a backup code and turn "Keep my backup up to date" on straight away; turn it off and on again within a minute. | No error is shown (the server accepts one update a minute and the app waits at least 10 minutes between background updates). A later change arrives with the next update. | – | Blocked (SB) | |
| SYNC-14 | iOS: upload when the app goes to the background | N (iPhone) + SB · F | With Cloud Sync on, change something and lock the phone right away. Check the backup on a second phone. | **Known limit:** iOS may stop the upload. If it did, the next time the app opens it sends the change. Note which happened. | – | Blocked (SB) | |
| SYNC-15 | A friend code does not follow a backup (known limit) | SB · F | Restore A's backup on phone B. | B does not get A's friend code, friends or groups. This is documented; check that nothing claims otherwise. | – | Blocked (SB) | |

---

## 9. Purchase, restore, expiry, refund and subscription management

**All rows here except BILL-19 and BILL-20 need RevenueCat plus App Store sandbox testers and Google Play license testers (RC).** Run every row on **both** platforms. Write the platform in Notes.

| ID | Feature | Env · State | Steps | Expected | Free-user check | Status | Notes / bugs / screenshots |
|---|---|---|---|---|---|---|---|
| 🔴 BILL-01 | Products from the store | RC · F | Open the paywall. | Products with the store's localized price and period ("per month", …). The renewal text shows. | – | Blocked (RC) | |
| 🔴 BILL-02 | Buy | RC · F | Buy the subscription. | "Premium is on. Enjoy!" Every lock is gone, without a restart. | – | Blocked (RC) | |
| 🔴 BILL-03 | Cancel in the store sheet | RC · F | Start buying, then cancel. | "Purchase cancelled. Nothing was charged." Still Free. | – | Blocked (RC) | |
| 🔴 BILL-04 | Pending purchase | RC · F | Play: a slow test card (pending). | "Your purchase is waiting for the store…" Still Free; Premium turns on once it is approved. | – | Blocked (RC) | |
| 🔴 BILL-05 | Failure | RC · F | Buy in airplane mode. | "The purchase didn't go through…" Still Free. | – | Blocked (RC) | |
| 🔴 BILL-06 | Restore with a purchase | RC · P | Reinstall → Restore purchases. | "Purchases restored." Premium is on. | – | Blocked (RC) | |
| BILL-07 | Restore with nothing | RC · F | A tester who never bought → Restore. | "No purchases found for this store account…" | – | Blocked (RC) | |
| BILL-08 | Restore fails | RC · F | Restore in airplane mode. | "Restoring didn't work…" | – | Blocked (RC) | |
| 🔴 BILL-09 | Restore on a second phone | RC+SB · P | Same store account, second phone → Restore. | Premium on the second phone (TRANSFER). | – | Blocked (SB+RC) | |
| 🔴 BILL-10 | Expiry | RC · P→F | Let the sandbox subscription expire (it renews quickly in sandbox). | At the next game boundary everything is classic and locked. Saved content is kept, and permanently owned items stay (none exist yet). | – | Blocked (RC) | |
| BILL-11 | Grace period and billing retry | RC · P | Play: a failing renewal card. | Premium continues during the store's grace period, then ends. Write down what you see. | – | Blocked (RC) | |
| 🔴 BILL-12 | Refund or revoke | RC+SB · P | Refund in Play Console (license tester), or revoke in RevenueCat. | Premium ends after the webhook. The server row is gone. | – | Blocked (SB+RC) | |
| BILL-13 | Manage subscription shown only for subscribers | RC · P and F | Open the paywall as P, then as F. | P: "Manage subscription" shows and opens the App Store / Google Play subscription page. F: no button. | – | Blocked (RC) | |
| BILL-14 | Close the paywall during a purchase | RC · F | Tap Buy, close the sheet, finish in the store sheet, reopen the paywall. | Buy and Restore are enabled again, and the result applies. | – | Blocked (RC) | |
| 🔴 BILL-15 | No Ads with Premium | RC · P (store app) | Use menus and finish 3 games. | No banner and no interstitial. Ads never appear during play for anyone. | Free: ads as before, consent and ATT first. | Blocked (RC) | |
| BILL-16 | Standalone No Ads (if configured) | RC · no_ads only | Buy the No Ads product. | Ads are gone, but every Premium lock stays (spec §15). | – | Blocked (RC) | |
| 🔴 BILL-17 | Offline after buying | RC · P | Kill the app, turn on airplane mode, reopen. | Still Premium, from the store SDK's cache. | – | Blocked (RC) | |
| BILL-18 | Paywall legal text | RC · F | Read the paywall with products. | Price, period, renewal text, and Terms and Privacy links (check against App Store guideline 3.1.2). | – | Blocked (RC) | |
| BILL-19 | Store app with no billing configured | N · F | Open the paywall; tap Restore. | "Not available yet…" Restore answers with a clear message and nothing hangs. | – | Not tested | |
| 🔴 BILL-20 | No purchase token in logs | N · F | Watch the device log (Xcode / `adb logcat`) while opening the paywall and restoring. | No purchase tokens and no personal data are logged. | – | Not tested | |

---

## 10. Accessibility and mobile UI

| ID | Feature | Env · State | Steps | Expected | Free-user check | Status | Notes / bugs / screenshots |
|---|---|---|---|---|---|---|---|
| 🔴 A11Y-01 | Screen reader on locks | N · F | VoiceOver (iPhone) and TalkBack (Android) on five locked controls. | Read as "<name>. Premium feature, locked. Tap to learn more." Activating opens the paywall. | – | Not tested | |
| A11Y-02 | Radiogroups (modes, looks) | N · F | VoiceOver and TalkBack over a mode row with locked choices (room test plan A19). | Announced as a radio group. A locked choice is one of the choices, "not checked", plus the lock text. | – | Not tested | |
| A11Y-03 | Keyboard in a browser | L · F | With Tab, arrows, Home, End, Space and Enter on a mode row. | Arrows move focus and skip disabled choices. Space or Enter picks, or opens the paywall on a locked choice. Arrows don't pick (#125). | – | Not tested | |
| A11Y-04 | Preset list | N · P | Screen reader on a shelf. | Read as a list; the picked preset is "pressed"; the buttons are labelled "Edit/Rename/Share/Delete <name>". | – | Not tested | |
| A11Y-05 | Touch targets | N · F | Tap each lock with a thumb, on a small phone. | The whole control is the target, not just the lock icon. No mis-taps. | – | Not tested | |
| A11Y-06 | Legibility of locked items | N · F | In bright light, read five locked titles and descriptions. | Readable, never washed out. The lock isn't shown by colour alone (icon plus text). | – | Not tested | |
| A11Y-07 | Phone widths and German | N · F, P | On a small phone (about 360 pt) in German, open every setup and the paywall. | No clipped or overlapping text and no horizontal scroll. Mode rows wrap cleanly. | – | Not tested | |
| A11Y-08 | Reduced motion | N · P | Turn on the system "Reduce motion"; use reveals, race looks and wheels. | Animations are reduced or skipped as for the rest of the app. | – | Not tested | |
| A11Y-09 | Safe areas and back | N · F | iPhone with a notch, and Android with gesture navigation: open the paywall and each collection sheet; use back. | Nothing is under the notch or the home bar; back closes the sheet first. | – | Not tested | |
| A11Y-10 | Store-safe wording | N · F, P | Read the Premium texts in the store app (paywall, locks, mode texts, packs). | No wording the store app removes elsewhere (tobacco, shots, exing) appears. | – | Not tested | |
| A11Y-11 | Light and dark appearance | N · F | Switch the system appearance. | Locks, badges and the paywall are legible in both. | – | Not tested | |
| A11Y-12 | Status messages announced | N · F | With a screen reader, trigger a paywall status (e.g. "Not available yet" or a restore result). | The message is announced (`role="status"`). | – | Not tested | |

---

## 11. Approved features that can't be tested yet

### Missing backend or billing (owner approval needed)

| Needs | What is blocked | Rows |
|---|---|---|
| **Supabase Premium migrations on a test project** (`20261201`, `20261202`, `20261203`) and deployed Edge Functions | Sharing and loading presets, boards and quizzes in every game; reports; the server-side Premium check on sharing; "Delete my data" removing codes; the anonymous id and entitlement rows; the rate limit | every share/load row in section 1 (25: every game except Hose Runter and Spellbound, which have no presets), SHARE-03, 04, 06–14, SYNC-04–08 |
| **RevenueCat, App Store sandbox testers, Play license testers** | Buying, cancel, pending, failure, restore (also on a second phone), expiry, grace period, refund, Manage subscription, No Ads removal, standalone No Ads, offline cache, paywall legal text | BILL-01–18, and every row above that also needs the server to know about Premium |

Until then, Premium on a test phone comes only from the DEV simulator (L and D). The server never sees it.

### Approved but not built (Phases 4–6)

These are not missing setup: the code does not exist yet.
- **Advanced Host Mode** (room protocol; must pass the real-device room test).
- **Premium profile styling.**
- **iOS widgets and Quick Actions**: built in code, not yet compiled or run (HUB-14).
- **Cosmetics:** app icons, avatars, frames and sound packs; achievement rewards (no content).

Rows: COS-11, HUB-14, HUB-15, ROOM-11.

---

## 12. Findings while preparing this plan (resolved 2026-12-03)

These were discrepancies between the specification, the docs and the code. The owner decided each one on 2026-12-03, and all three are resolved:
- **D1:** a free starting-lives setting (1–10) was built; tests HOSE-02–04.
- **D2:** the matrix and the code comment now say 20 classic pawns (free) and 12 Premium pawns. No pawn changed.
- **D3:** a free Bus Driver Daily challenge was built; tests BUS-08–11.

The table keeps the original findings for the record:

| # | Finding | Where | Effect | Suggested action (needs your OK) |
|---|---|---|---|---|
| D1 | §6.2 says Hose Runter's "existing ability to adjust starting lives remains free". The app has never had that setting: every player starts with 5 (`START_LIVES = 5`, unchanged since before Premium). The matrix lists "starting lives" under Free. | `src/games/hose-runter/logic.ts`, `PREMIUM_FEATURE_MATRIX.md` row 2 | Nothing is locked, but the spec describes a setting that doesn't exist. | Either accept "fixed at 5" and correct the matrix wording, or approve adding a free starting-lives setting. |
| D2 | The matrix and a code comment say Party has "10 classic pawns". The code has **20** classic pawns, plus 12 Premium ones. The release notes correctly say 20. | `PREMIUM_FEATURE_MATRIX.md` row 18; comment in `src/games/party/premium.ts` | Docs only; the free boundary in the code is "every classic pawn". | Correct the matrix and the comment to 20. |
| D3 | §6.1 says Bus Driver's "Daily Challenge remains free". There is no such mode (already noted in the matrix). | `PREMIUM_FEATURE_MATRIX.md` row 1 | Nothing to test. | None, unless you want a free daily ride built. |

Known open issues that affect what you'll see (`PREMIUM_OPEN_ISSUES.md`):
- **I6 / #65:** a game's help sheet describes the classic game, while the lobby shows the custom rules.
- **#51:** an invalid Kings Cup deck can still be closed.
- **#102:** the Wager stake is picked on the buzz.
- **#125:** arrow keys move focus only.
- **#126:** a shared copy stays until "Delete my data".
- **#70:** the real-device room test is not run.
