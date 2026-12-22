# Real-device room test plan (open issue #70)

All 24 room games, Spit as Speed's second mode, and the Premium rules that work in rooms. The 25 games without a room and the one-phone versions of the other six are tested with `docs/DEVICE_TEST_REQUIREMENTS.md`, D7.

**Status: NOT RUN. This test is a release blocker.** Nothing in this file has been tested on real devices yet. The room logic has unit tests (`src/net/*.test.ts`, each game's `premium.test.ts`), and the lobbies have been checked in a desktop browser. Neither replaces this test: real phones lock, switch networks, go to the background and run different app versions. Record each run in the results tables at the end, iPhone and Android separately. Don't mark a game as passed without a real-device run.

## How rooms work (what the test checks)

- **One host and several guests.** Phones never connect to each other directly: every message goes through the relay servers (`src/net/relay.ts`), which are the Supabase Realtime project or, in builds without it, public MQTT servers. The host's phone owns the game. Guests send moves, and the host sends the new state back. Guests ask for the state again every 5 s (`RESYNC_MS`), after a reconnect and when the app returns from the background.
- **The host alone picks the rules**, using the host's Premium. The rules travel inside the game's messages. Every phone checks them again on arrival (`clean…` / `checked…`). The host refuses a guest state that changes or drops the rules (`acceptsGuest`).
- **Capabilities.** When a phone joins, it reports what it can do (`caps`: `rules-1` for Fuck the Dealer, Palace, President and Arschloch; `ROOM_CAPS` for the other games). If any phone lacks the game's capability, the room plays the classic rules. The lobby then names who needs to update (`OldPhones`). A classic game carries no `rules` key, so the older app plays it as before.
- **Messages are sealed and hands are private.** Every message is encrypted for one phone (`sealed-1`), and each phone gets only what its player may see (`docs/ROOM_SECURITY.md`). A phone that cannot seal is not seated, except in 5000 and Cross Out, which have nothing to hide.
- **One verified session per room.** When a game starts, the host opens one session on the server and every phone takes a seat in it (`session-1`). Each phone reports its own finish, and the winner by the seat code that the server gave that phone. An app without this, or a phone that could not take a seat, counts its game as a one-phone game.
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
| More guests | current build | President, 21, Spellbound and Spoons need 3 to 5 phones, 4er and Kemp's exactly 4, `crew-6` 6 |
| D ("old app") | build from `main` at `b148c7d` (before Premium; it sends no `caps`). An unreleased internal build, **outside the supported range** (see "Compatibility boundary"); it stands in for a future phone that lacks a capability. | – |

- **Use real phones, iOS and Android mixed.** Run every game twice: once with an iPhone as the host and an Android phone among the guests, once the other way round. The two runs have their own result columns. A browser on a computer doesn't count.
- **Use a staging build.** Its room links and QR codes open the app (`prost://join/...`) and never the public website. Join by code, by link and by QR code; some Android camera apps don't open such a link, then use the code. Run each scenario once in the native app shell. Optionally also run it in a phone browser.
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
| A6 | **Old app** (5000 and Cross Out only; every other game names D and does not seat it, S5). D joins the lobby while A has custom rules. | The lobby names D as needing an update. Start plays the classic rules, with no crash and no wrong scores. D plays normally. |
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

## S. Private hands and joining: once per platform as host

| # | Scenario | Expected |
|---|---|---|
| S1 | Join by QR code and by link, then compare the safety code on two phones | The same code on both |
| S2 | Join by typing the code | Works. The safety code is the same |
| S3 | Lock the room, then try to join with another phone | The phone is told that the room is locked. Phones already inside can come back |
| S4 | A guest looks at every screen of a card game while another player's turn runs | Never another player's hand, the deck or a face-down card |
| S5 | D (an app that cannot seal) joins, the host picks a card game | The host sees that D needs the newest prost. D gets no cards, the others play |
| S6 | The host reloads or kills the app and comes back | Guests reconnect to the same host. After the host's data was deleted they do not, and have to join again |

## R. Room sessions and rewards

Needs the staging build, and for R4 migration `20270108000000_session_seat_codes.sql` on staging (not applied yet, needs its own approval). Look at the server with read-only SQL: `private.game_sessions`, `private.session_seats`, `private.plays`.

| # | Scenario | Expected |
|---|---|---|
| R1 | Two phones play one whole Speed game | One session marked as a room with two seats. Each phone gets its own Dice, collected once |
| R2 | New players on both phones | Both get `first-game` and `room-first` |
| R3 | Play again, and next game | One new session per game, none while the end screen is open |
| R4 | A game with one winner | Both phones name the same winner. The seats hold codes, no account ids travel between phones |
| R5 | A phone reloads or loses the connection during the game | It keeps its seat, no second session |
| R6 | A phone joins after the game has started | It plays or watches as the game allows and counts as a one-phone game. The room's session is unchanged |
| R7 | A phone with an older app in 5000 or Cross Out | It counts its own game as before. The others share one session |
| R8 | One phone offline at the start | It counts its own game once it is online, or the note says that the game did not count |
| R9 | The host leaves in the middle | No Dice for a game that was not finished, in 5000 too. No session stays open for the next game |
| R10 | Three phones whose accounts are at least seven days old with five counted games each; one wins | `win-1` for the winner only. With two phones there is no win, that is the server's rule |
| R11 | Six established accounts in one room | `crew-6` for all of them |
| R12 | Challenges on in staging for this test only, a room challenge of the period: play one room alone if the app allows it, then one with a second phone | Nothing counted while only one phone has finished. Then 1 on both, 15 or 50 Dice each, once. Needs migration `20270109000000_room_challenge_participants.sql`. Challenges off again afterwards, and checked |

## B. Per game

"Winner" says whether the phones name a winner to the server (R4).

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
| Pants Down (`hose-runter`) | 2 to 8, also with a table phone | none | none (no Premium rules); the long-term statistics are Premium | Lives, turn order, completion. The table phone shows only the open cards. Winner: yes. |
| Bus Driver | 2+ | none | roads, ride length, custom rides | Nobody but the host's phone knows the deck, unturned pyramid cards or the ride's face-down cards; only the driver sees the cards of the ride. A tie for the driver goes to the tiebreaker on every phone. The ride goes on after a reload. Winner: none. |
| Cross Out | 2+ | none | none | Drawing with one finger feels right on each phone. Two phones ring the number at the same moment: one of them wins on every phone. A tap never counts, a wrong ring makes that phone wait. Winner: yes, not in a tie. |
| Elevens | 2 to 5 | none | none | Making 11 by picking middle cards, Queen takes one Queen, King one King, Jack everything. New hands after four cards. Cards left at the end go to nobody. Winner: yes, not in a tie. |
| Geography Bee | 2+ | none | none | Pinch, drag and pins on a small phone. While pins go in, nobody sees another pin or the place. World map and the cities of one country. Points are the same on every phone. Winner: none. |
| Gin | 2 to 6 | none | none | Draw from the deck and from the pile, a run over the Ace high and low but never K, A, 2; seven in one run; "Gin" only with a complete hand after discarding. The pile becomes the new deck and its top card stays. Winner: yes. |
| Kemp's | exactly 4 | none | none | Partners sit opposite each other on every phone. Four phones swap at once and no card is there twice or gone. New cards only when all four have nothing to swap. Kemp's, Steal, a wrong call does nothing. First team to four. Winner: none (teams). |
| King's Corner | 2 to 4 | none | none | Moving a whole pile, only a King opens a corner, any card on an empty side. All piles fit on a small phone. Winner: yes. |
| Quiz Board | quizmaster + buzzer phones | none | none | The first buzz pauses the clue on every phone. Two phones buzz at the same moment: one wins on every phone. No phone but the quizmaster's shows the answer or the unread rest of the clue. Points down after a wrong answer. Winner: yes, not in a tie. |
| Six Stack | exactly 2 | none | none | Both swap with the middle at the same moment and no card is there twice or gone. Each phone shows only its own pile. **Play it to the end:** no browser run has reached the end screen yet. Winner: yes. |
| Spoons | 5 to 10 | none | none | Passing cards round five phones, one of them slow. Everybody grabs at the same moment: exactly one is left without a spoon, the same one on every phone. Letters, then Elimination. A phone that locks itself does not stop the round for good. Winner: yes. |
| 21 | 3 to 7 | none | none | Aces as 11 and 1, bust, fold, ties; the dealer draws up to 16 by the rule. Only you see your cards until the end of the round. First to five rounds. Winner: yes, not in a tie. |
| Spit (mode of Speed) | 2 | `rules-spit-1` | none, it is free | Both turn a card on 3-2-1 and again when nobody can play. Two phones play on the same pile at the same moment. The first out of cards wins. A phone without Spit gets Speed instead, and the host is told. Winner: yes. |

Winner in the games further up: named in Palace, Trash, Egyptian Rat Screw, Color Clash, Spellbound (not with teams), 4er (not with teams), Pub Quiz (one player, not a team), Speed (not in a relay) and 5000 (not with teams). Not named in Fuck the Dealer, President and Arschloch.

New with room sessions, look at it closely: Color Clash, Egyptian Rat Screw and Spellbound now count as finished at all, and 5000 counts only when a player has reached the target. Before, each turn's end counted there.

## C. Exit criteria

- A1 to A18 pass for every room game with an iPhone as the host and with an Android phone as the host. A19 and S1 to S6 pass once per platform. A6 to A8 also pass with the old app (D) in 5000 and Cross Out.
- R1 to R11 pass once with an iPhone and once with an Android phone as the host, and R1 for every room game.
- No crash, no desynced state, no rules applied that the lobby didn't show, and no Premium shown as active while the classic rules are played.
- Any failure is logged in `PREMIUM_OPEN_ISSUES.md`. The release stays blocked until it is fixed or the owner accepts it in writing.

## Results

One line per game. "Host iPhone" and "Host Android" are two runs. Write `pass`, or the failed scenario and its issue, with the date and build. An empty cell has not been run.

| Game | Host iPhone | Host Android | Guests iPhone | Guests Android |
|---|---|---|---|---|
| Bus Driver | | | | |
| Pants Down | | | | |
| Fuck the Dealer | | | | |
| 5000 | | | | |
| 5000 with teams | | | | |
| Speed | | | | |
| Speed, Team Relay | | | | |
| Spit | | | | |
| Palace | | | | |
| President | | | | |
| Arschloch | | | | |
| Trash | | | | |
| Egyptian Rat Screw | | | | |
| Color Clash | | | | |
| Spellbound | | | | |
| 4er | | | | |
| Pub Quiz | | | | |
| Quiz Board | | | | |
| Geography Bee | | | | |
| Cross Out | | | | |
| King's Corner | | | | |
| Elevens | | | | |
| 21 | | | | |
| Gin | | | | |
| Six Stack | | | | |
| Spoons | | | | |
| Kemp's | | | | |

| Scenarios that run once per platform | iPhone | Android |
|---|---|---|
| A19 Screen reader | | |
| S1 to S6 | | |
| R1 to R11 | | |

| Date | Tester | Phones, systems, builds | What was run | Failures |
|---|---|---|---|---|
| | | | | not run yet |
