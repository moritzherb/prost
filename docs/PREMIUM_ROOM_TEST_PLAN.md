# prost! Premium: real-device room test plan (open issue #70)

**Status: NOT RUN. This test is a release blocker.** Nothing in this file has been tested on real devices yet. The room logic has unit tests (`src/net/*.test.ts`, each game's `premium.test.ts`), and the lobbies have been checked in a desktop browser. Neither replaces this test: real phones lock, switch networks, go to the background and run different app versions. Record each run in the results table at the end. Don't mark a game as passed without a real-device run.

## How rooms work (what the test checks)

- **One host and several guests.** Phones never connect to each other directly: every message goes through the relay servers (`src/net/relay.ts`), which are the Supabase Realtime project or, in builds without it, public MQTT servers. The host's phone owns the game. Guests send moves, and the host sends the new state back. Guests ask for the state again every 5 s (`RESYNC_MS`), after a reconnect and when the app returns from the background.
- **The host alone picks the rules**, using the host's Premium. The rules travel inside the shared game state. Every phone checks them again on arrival (`clean…` / `checked…`). The host refuses a guest state that changes or drops the rules (`acceptsGuest`).
- **Capabilities.** When a phone joins, it reports what it can do (`caps`: `rules-1` for Fuck the Dealer, Palace, President and Arschloch; `ROOM_CAPS` for the other games). If any phone lacks the game's capability, the room plays the classic rules. The lobby then names who needs to update (`OldPhones`). A classic game carries no `rules` key, so the older app plays it as before.
- **No host change.** When the host leaves (✕), every guest that is connected at that moment sees "The host closed the room." and the room ends. A guest that is locked or reconnecting at that moment misses the goodbye: it keeps retrying and, after 10 minutes with the app open, shows that the connection to the host was lost. There is no handover to another phone. If the host only locks the phone, guests keep retrying. A guest whose app is open gives up after 10 minutes (`GUEST_GIVE_UP_MS`).
- **Premium is checked at each action boundary:** lobby start, next game, next round, rematch, next race. If Premium has ended, the next game is classic and the controls show as locked. Premium must never show as active while the classic rules are played.

## Compatibility boundary

- **Supported room clients:** the first store release and later. Every one of them reports all current capabilities (`rules-1` and every `ROOM_CAPS` entry): they shipped together, and no released version lacks one.
- **Not supported:** builds from before this branch, such as `main` at `b148c7d`. They were never released, and nobody outside internal testing has one.
  - They join rooms and play classic games, because the fallback treats them as phones without the capability.
  - A late join into a 5000 **team** game crashes on that old phone's own screen: it expects one score per seat. The host and the other phones are unaffected, because the host refuses the old phone's moves.
  - This is not a release risk, and nothing in the current code can change an old build.
- **Future versions:** a change to a game's shared state must come with a new capability (for example `rules-5000-2`). Then today's release falls back to the classic game in rooms with the new state, instead of receiving a shape it doesn't know.

## Setup

| Device | Build | Premium |
|---|---|---|
| A (host) | current build (this branch, store or internal-test build) | yes |
| B (guest) | current build | no (free) |
| C (guest, for 3+ player games) | current build | yes, or free for a second free player |
| D ("old app") | build from `main` at `b148c7d` (before Premium; it sends no `caps`). An unreleased internal build, **outside the supported range** (see "Compatibility boundary"); it stands in for a future phone that lacks a capability. | – |

- **Use real phones, iOS and Android mixed** (for example A = iPhone, B = Android). A browser on a computer doesn't count. Run each scenario once in the native app shell. Optionally also run it in a phone browser.
- **Premium on a test phone.** Live billing is not set up (it needs the owner's approval). There are two ways to get Premium until then:
  - A development build with the DEV entitlement simulator (Paywall → DEV).
  - A RevenueCat sandbox purchase, once the owner has approved and configured sandbox billing.

  Repeat the Premium scenarios on the store build with sandbox purchases before release.
- **Networks.**
  - Same Wi-Fi.
  - Different networks (A on Wi-Fi, B on mobile data). The path is the same (the relay servers), but latency and drops differ.
  - Once, switch a guest from Wi-Fi to mobile data during a game.
- **Language.** Run one game with German and English phones in the same room.

## A. Scenarios: run these for every room game

| # | Scenario | Expected |
|---|---|---|
| A1 | Host creates a room; guests join by code and by QR | All phones show the same members. The host sees each guest's name. |
| A2 | **Free and Premium in one room.** A (Premium) hosts. B (free) joins. | A can set custom rules and modes. B sees them during play (read-only; in most lobbies too, see part B for exceptions) and plays by them. B's own Premium controls stay locked. |
| A3 | Swap: B (free) hosts, A (Premium) joins | The host's Premium decides. B's lobby shows the Premium controls locked, and the game is classic. A can't push custom rules into the room. |
| A4 | **Custom rules and modes.** A picks non-default settings, a Premium mode and a tournament or series where the game has one. Then start. | Every phone shows the same rules (rules line and mode, or what part B lists for the game). Scoring and the end of the game follow the custom rules on every phone. |
| A5 | Preset: A loads a saved and a shared preset, then starts | Same as A4. The tournament length comes with the preset, if it was saved with one. |
| A6 | **Old app.** D joins the lobby while A has custom rules. | The lobby names D as needing an update. Start plays the classic rules, with no crash and no wrong scores. D plays normally. |
| A7 | D leaves the lobby | Custom rules can be started again. |
| A8 | D joins **during** a custom game (late join) | D can't break the game for the others: in shared-state games the host refuses D's moves and sends its state back. The others play on. The next game is classic while D is in the room. Known, outside the supported range: in a 5000 **team** game D's own app crashes on its screen (it expects a score per seat); the host and the others are unaffected. Record it, don't file it as a bug. |
| A9 | Guest leaves (✕) during a game, then joins again with the code | The host's lobby drops the guest. On rejoin, the guest gets a seat (or watches) as the game allows, with no duplicate player and no crash. |
| A10 | **Reconnect.** A guest locks the phone for 30 s, then for 3 min, then unlocks. | The guest is back in the same seat. The state catches up within about 5 s. Any move made just before locking is either in or clearly not in. |
| A11 | Guest switches from Wi-Fi to mobile data mid-game | Same as A10. |
| A12 | The host locks the phone for 1 min | Guests show "reconnecting" and continue when the host is back. No game state is lost. |
| A13 | **The host leaves (✕)** mid-game, and on the end screen. Repeat once with one guest's phone locked at that moment. | Every connected guest sees "The host closed the room." The locked guest, once unlocked, keeps retrying and shows the lost connection after 10 minutes with the app open (expected, not a bug). Nobody is stuck for good. A new room can be made. (A host change is not supported. Record anything else as a bug.) |
| A14 | The host removes a guest | That guest sees "The host removed you from the room." The game continues for the others where the game allows. |
| A15 | Kill the app and reopen it (host, then a guest) | Note what happens: the app rejoins the room, or shows the room as closed. No crash, and no game silently running on wrong rules. |
| A16 | **Premium ends mid-session** (DEV toggle off, or a sandbox subscription expires) between two games | The next game, round, race or rematch is classic, and the lobby controls show as locked. The finished game's scores stay. Premium is never shown as active during a classic game. |
| A17 | **Turn order** | The same player is highlighted on all phones. A move out of turn is refused. When two phones tap at the same moment (Speed, Rat Screw slaps, Color Clash throw-in, Pub Quiz buzzers), the game settles it the same way on every phone. |
| A18 | **Scores and completion** | Final scores, rankings and tournament or series totals are the same on every phone. Next game, Rematch and Back to lobby work for everyone. |
| A19 | **Screen reader** (VoiceOver on iPhone, TalkBack on Android), once in a lobby with Premium options locked | Each mode or option group is announced as a radio group. A locked choice is announced as one of its choices, "not checked", with "Premium feature, locked". With a keyboard attached, the arrow keys move focus between choices (they don't pick one; Space or Enter picks, and on a locked choice opens the paywall). Disabled choices are skipped. |

## B. Per game

| Game | Phones | Capability | Premium to set | Also check |
|---|---|---|---|---|
| Fuck the Dealer | host + deck phone | `rules-1` | rules editor, card order, Reverse Dealer, Survival, rewards | A free deck phone plays the Premium host's rules (#49). A saved game continued after a restart keeps its rules (#50). The dealer's pot is capped at 10. |
| Palace | 2–5 | `rules-1` | special cards (2, 3, 7, 10), Chaos/Hardcore, tournament | Next game re-checks Premium. If the host leaves on the end screen, that game isn't counted (#60). |
| President | 3–6 | `rules-1` | exchange count/off, Chaos/Reverse, tournament rounds | Once Premium ends, the next round carries no rules. Without the rules, President plays on without points. |
| Arschloch | 2–8 | `rules-1` | events, losing condition, Double Trouble/No Mercy, tournament | The cap of 10 sips with custom rules. |
| Trash | 2 | `rules-trash-1` | Jack rules and values, Speed/Chaos, starting slots, tournament | The tournament lives in the shared state. |
| Egyptian Rat Screw | 2–8 | `rules-ers-1` | slap rules, Chaos/Survival, tournament | Simultaneous slaps. Survival lives. The last player in wins. |
| Color Clash | 2–10 | `rules-clash-1` | Chaos/Reverse, deck builder, Dazwischen werfen, tournament | Two phones throw in at the same moment (#74). A deck too small for the table plays the classic deck. |
| Spellbound | 3–6 | `rules-spell-1` | Team Mode, rounds, tournament | Both partners show the team points. |
| 4er | 4 | `rules-vierer-1` | Hardcore/Strategic, round order, Team 2v2, tournament | The Hardcore last trick shows +20 on every phone. A Strategic pass scores +5. |
| Pub Quiz | quizmaster + buzzer phones | `rules-quiz-1` | Premium categories, types and levels, questions of your own, Sudden Death/Speed/Wager/Survival | Questions of your own appear on the buzzer phones. With D in the room, the quiz is the classic one, built from the free picks. Free categories only on a free host. |
| Speed | 2 (Relay: 3+) | `rules-speed-1` | hand limit, starting cards, Best of 3/5, Sudden Death, Team Relay | Relay teams follow the pick order (v1 decision). If a relay player leaves, the relay ends. Rematch re-checks Premium. |
| 5000 | 2+ | `rules-5000-1` | target, entry, penalties, rule-set presets, teams | Guests see no rules in the lobby (only "Waiting for … to start"); the host's lead text names the target. In play every phone shows the target ("Exactly {n}", "{left} to go", the score bars) and the team chips. Team mode: shared score, turns alternate, target fixed at 5,000; the winner's teammates get the win, not the boo. With D in the room, the game is classic. |
| Hose Runter | 2–8 | – | none (no Premium rules) | Classic regression only: lives, turn order, completion. |

Horse Race and the other one-phone games are not room games. They are not part of this test.

## C. Exit criteria

- A1–A19 pass for every room game (A19 once per platform) with current + current. A6–A8 also pass with the old app (D).
- No crash, no desynced state, no rules applied that the lobby didn't show, and no Premium shown as active while the classic rules are played.
- Any failure is logged in `PREMIUM_OPEN_ISSUES.md`. The release stays blocked until it is fixed or the owner accepts it in writing.

## Results (fill in on each run)

| Date | Tester | Devices / OS / builds | Games | Scenarios passed | Failures (issue #) |
|---|---|---|---|---|---|
| – | – | – | – | – | not run yet |
