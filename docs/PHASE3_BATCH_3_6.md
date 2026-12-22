# Phase 3, batch 3.6: real-time games

Branch `claude/phase3-games`, on top of batch 3.5. Rules from the Phase 3 backlog and the approved decisions in `docs/PHASE3_PLAN.md` section 8 (Q10, Q11, Q16, Q17, Q18).

## What was built

| ID | Game | Where | Players | Status |
| --- | --- | --- | --- | --- |
| P3-Q | Spit, a mode of Speed (Q16) | `src/games/speed/` | 2 | Implemented, awaiting simulator/device verification |
| P3-T | Six Stack / Sechserstapel (was James Bond, Q18) | `src/games/six-stack/` | 2 | Implemented, awaiting simulator/device verification |
| P3-K | Spoons / Löffel (Q11) | `src/games/spoons/` | 5 to 10 | Implemented, awaiting simulator/device verification |
| P3-R | Kemp's (Q17) | `src/games/kemps/` | 4 | Implemented, awaiting simulator/device verification |

All four are free. Spit is not a separate game: it is a "Variant" choice (Speed or Spit) in Speed's room setup, and it plays under Speed's card, chunk and catalog entry. Six Stack, Spoons and Kemp's are new room games, lazy-loaded as their own chunks and appended to the end of the registry. Per Q10 they are room games only, each player on their own phone, and they use the private-view hook from 3.5 (`src/net/hosted.ts`): the host's phone holds the deck and every hand, and each phone receives only its own view. Their saved states are `six:hosted`, `spn:hosted` and `kemps:hosted`, registered in `GAME_STORES`.

The shared lobby (`src/games/hands/Table.tsx`, `Lobby`) gained an optional slot for game options, used by Spoons for its letters or elimination choice. Nothing else in the shared table changed.

## Rules as implemented

### Spit (Q16)

- Two players, one 52-card deck each. Each player has four cards face up (their hand) and the rest of their deck as a face-down pile.
- Everyone plays at once onto the two middle piles, one rank up or down (Ace on King or 2), exactly as in Speed.
- A played card is replaced from the player's own pile automatically; there is no draw button and no hand limit choice.
- When neither player can play (and at the start, on 3-2-1), each player turns their own top pile card onto a middle pile: player one onto the left, player two onto the right. The stuck screen says "Spit!".
- One game, no series. The first player with no cards left (hand and pile) wins.
- Premium Speed options (hand limit, series, relay) do not apply to Spit, and the Premium rules panel is hidden while Spit is chosen. Spit is free.
- Phones on an older app version cannot play Spit. Spit has its own room capability (`rules-spit-1` in `ROOM_CAPS`); if either player's app doesn't have it, the setup shows the existing "update the app" note and deals classic Speed instead.

### Six Stack (Q18)

- Two players, one 52-card deck. Four cards go in the middle face down; the other 48 are split into six piles of four for each player.
- Each player picks up one pile at a time; only that pile's cards are shown (Q18: one pile visible at a time). A player can put the pile down and pick up another at any time.
- When both players tap Ready, all four middle cards turn face up.
- Both players swap at the same time: one card from the pile in hand for one card from the middle.
- A pile of four of a kind is done: it is shown face up with its rank, and the player moves on to the next open pile automatically.
- The first player with all six piles done wins. The win is detected by the game; no slap or call button is needed.

### Spoons (Q11)

- 5 to 10 players, one 52-card deck, four cards each. There is one spoon fewer than players still in the game.
- All players pass at the same time. The dealer takes the top card of the deck; everyone else takes the oldest card passed to them. A player then passes one of their five cards to the next player still in. Cards passed by the player before the dealer go on a discard pile, which is shuffled into a new deck when the deck runs out.
- A player with four of a kind may take the first spoon (a tap on the spoon row). After that, anyone may take a spoon. The host's phone decides the order of taps (Q11).
- The player left without a spoon gets a letter: S, P, O, O, N, S (in German L, Ö, F, F, E, L, also six letters). The sixth letter loses the game.
- Elimination, chosen at setup: the player without a spoon is out instead, and the last player in wins.
- The host deals the next round; the dealer moves to the next player still in.

### Kemp's (Q17)

- Four players in two teams; players sitting opposite each other (seats 1 and 3 against 2 and 4) are partners. Each team agrees on a real secret signal at the table; the app does not do the signal.
- Four cards each, four face up in the middle.
- Free for all: everyone swaps a card from their hand with a middle card at any time.
- When nobody wants to swap, every player taps Pass. Once all four have passed, the middle is cleared and four new cards come in (the cleared cards are shuffled back in when the deck runs low). Any swap clears the passes.
- Kemp's: a player taps Kemp's when they believe their partner holds four of a kind. If the partner does, the team scores a point.
- Steal: a player taps Steal on an opponent they believe holds four of a kind. If that opponent does, the stealing team scores the point.
- A wrong Kemp's or Steal does nothing apart from a line on the table naming the call. No penalty was approved, so none was added.
- After a point the four of a kind is shown to everyone, the host deals again and the dealer moves on. The first team to four points wins.

## Interpretation notes and open cases

- Spit: a stuck player whose pile is empty turns nothing over; only the other player flips. If neither player has a pile left, Speed's own rule applies (the middle piles are shuffled into new stacks). The approved rule doesn't cover these cases.
- Spit: "stuck" is detected by the game, as in Speed, so nobody calls "Spit" by hand.
- Six Stack: the original rule text says "two centre cards face-up" in the backlog and "you're both going to take two cards from the middle and flip them over" in your earlier description; both players flipping two each means all four are face up, which is what was built.
- Six Stack: when no middle card helps either player, play can stall. Nothing in the rules adds new cards, and none was invented. Players can switch piles to change what they offer.
- Spoons: taking the first spoon needs four of a kind; the game checks the hand. This is the approved mechanism, not a penalty: a tap without four of a kind simply does nothing.
- Kemp's (Q17 asked for unresolved cases to be written down):
  - Wrong calls cost nothing, so a team could tap Kemp's or Steal over and over. In a real game this is policed by the table. The app shows every wrong call to everyone but does not limit or punish it. If you want a limit (for example a short cooldown after a wrong call), that is a rule decision.
  - The turn-based variant from the original description is not built: its rules are not described beyond the name.
  - Both a Kemp's call and a Steal can be right at the same moment (a partner and an opponent both hold four of a kind). The host applies whichever call reaches it first.
  - The physical signal can't be checked by the app; the game trusts the players.

## Room-game privacy

The three new games send each phone only its own hand and public information. Each logic file has a privacy test, and the browser run read every message on the room connection (see Checks).

Speed, including Spit, is not private. Speed keeps its whole match in one state that the host sends to both phones (`Speed.tsx`, message type `state`), so both hands and the pile order travel to the other phone even though the screen shows only your own cards. This was already true before this batch, and Spit inherits it. It is added to P3-PRIV in `docs/REQUIREMENTS.md` next to the five games found in 3.5. Moving Speed to per-player views is possible but has a cost: Speed shows a guest's move before the host confirms it (so taps feel instant), and that needs the guest to know the middle and its own hand only, which a per-player view can still give, but the merge logic has to be rewritten. It is planned with the other privacy fixes in the next batch.

## Server catalog

Migration `supabase/migrations/20261217000000_phase3_live_games.sql` adds `six-stack` (short, 120/300 s), `spoons` (medium, 300/720 s) and `kemps` (medium, 300/720 s) to `private.games`, all with `win = 'room'`. Spit counts as Speed, which is already in the catalog. The windows come from `GAME_PROFILES` and are marked as estimates there (no timed games yet). It is checked in PGlite by `supabase/tests/verifiedSessions.test.ts`. not applied to production (on staging since 2026-12-21). It needs `20261210000000` to `20261216000000` applied first; rollback is a `delete` of the three ids. `docs/SEASON_ECONOMY_PROPOSAL.md` only gained three table rows; no economy number changed.

Kemp's has a winning team, not a single winner. The end screen records the finished game like the other room games; winner reporting to the server is not built for any room game yet, so this makes no difference today.

## German names

Sechserstapel, Löffel and Kemp's (unchanged). The Spoons letters become L-Ö-F-F-E-L in German, which also has six letters, so the rule is the same in both languages.

## Artwork

Drawn icons in the flat style (`src/components/GameArt.tsx`): six small cards in two rows for Six Stack, a spoon for Spoons, a winking face for Kemp's. Spit uses Speed's icon. See `docs/GAME_ARTWORK_TASKS.md`.

## Checks run

| Check | Result |
| --- | --- |
| `npx tsc -b` | Passed |
| `cd mobile && npx tsc --noEmit -p .` | Passed |
| `npx vitest run` | 173 files, 1,286 tests passed (Speed with Spit: 23, of which 6 for Spit; Six Stack: 8; Spoons: 8; Kemp's: 7; i18n, registry, store keys, art coverage, catalog and proposal tests cover the new games) |
| `npm run test:mobile` | 7 files, 21 tests passed |
| `npm run build` | Passed |
| `npm run build:app` | Passed |
| Browser room runs | See below |

Browser room runs: Chromium 390 × 844 with touch, one browser context per phone, an in-memory MQTT broker with `VITE_RELAY_SERVERS` pointed at it, scripted taps on every phone.

| Game | Phones | English | German |
| --- | --- | --- | --- |
| Spit | 2 | Variant opened, Spit chosen, dealt; 430 card taps; ended on the winner screen | 438 card taps in 220 rounds without a winner yet (random play; stuck flips ran) |
| Six Stack | 2 | Ready on both, 115 swaps and 258 pile switches; no one finished (see below) | 81 swaps and 117 pile switches; ended on the winner screen ("Du gewinnst", "Ana gewinnt") |
| Spoons | 5 | Elimination: 213 passes, 10 spoon grabs, 3 "next round"; ended with a winner | Letters (L-Ö-F-F-E-L): 1,004 passes, 40 grabs, 10 rounds; nobody had six letters yet when the run stopped |
| Kemp's | 4 | 40 swaps, 157 passes, one deliberately wrong Steal, 6 Kemp's calls; ended at 4 points | First run stalled (see below); after the fix 28 swaps, 157 passes, one wrong Steal, 6 Kemp's calls; ended at 4 points |

No message from a host to a phone carried a `hands`, `deck`, `queues`, `piles` or `discard` array in any of the Six Stack, Spoons or Kemp's runs (between 598 and 5,078 view messages per run). No page errors.

Six Stack did not reach its end screen in the browser: the scripted players swap toward the most common rank and switch piles at random, and with no memory of what is in each pile that doesn't converge. Winning is covered by the logic tests. A person playing remembers their piles; this needs a real two-player test.

The first scripted runs found nothing wrong in the games but two faults in the test script itself (it read suit symbols as part of the rank, and it always passed the incoming card in Spoons); both were fixed in the script and the runs repeated.

The German run found two problems in Kemp's, fixed in the follow-up commit:

- The button for "nobody wants to swap" used the shared key `Pass`, which is "Schieben" in German (Hose Runter's word). It now has its own text, "Nothing to swap" / "Nichts zu tauschen", which also fixes the stalled scripted run (the script looked for "Passen").
- The call line put "Du" where a name goes ("Ben wollte Du beklauen"). Calls by you or on you now have their own sentences ("Du wolltest Ana beklauen", "Ben wollte dich beklauen").

Kemp's also got the duplicate-tap protection you approved: tapping the same Kemp's or Steal call again, with nothing changed since, is ignored. It is not a penalty or a cooldown; any swap or a new middle makes the call possible again.

### Finding: German words that collide between games

All German text is one dictionary, so an English word used by two games gets one German word. These keys have two different translations in different files, and the later file wins:

| English | German (file) |
| --- | --- |
| Pass | Schieben (pantsDown), Passen (president): President shows "Schieben" |
| Glasses | Gläser (newgames), Brille (party) |
| Clean table | Aufgeräumter Tisch (app), Tisch leeren (newgames) |
| Lime | Lime (app), Limette (party) |
| Start over | Nochmal von vorn (busDriver), Neu anfangen (megaTtt) |
| Nothing | Nichts dabei (fiveThousand), Nichts (palace, vierer) |
| Staring contest | Anstarren (klatschen), Starr-Duell (party) |
| Clear | Leeren (numberFlip), Abräumen (palace) |
| Watching | Schaust zu (ratScrew), Zuschauen (spellbound) |
| Sing the chorus of a song the group picks. | two wordings (newgames, whoDrinks) |

These are older than this batch. Fixing them means giving each game its own English key where the meaning differs, and choosing the right German for each. That touches several games' screens and is left for a separate i18n pass; it is listed here so it isn't lost.

No simulator or device testing was done. The runs used the MQTT relay; the Supabase Realtime transport was not used.

## Bundle

| | Before (3.5 head) | After |
| --- | --- | --- |
| Main script | 658.44 kB (gzip 204.56) | 669.08 kB (gzip 207.64) |
| Store app page `mobile/web/index.html` | 3,948.88 kB | 3,984.29 kB |

New chunks: Six Stack 4.1 kB, Spoons 4.8 kB, Kemp's 4.4 kB (each under 1 kB of CSS). Speed's chunk is 20.9 kB with Spit. The main-script growth is the German text and the rule lists.

## Known limitations

- Spoons and Kemp's are speed games: every tap from a guest goes to the host and back before it counts. On a slow connection the host's own taps win close races. This is how Q11 was approved ("the host phone decides the order"), but it should be tried on real phones over a real network.
- Six Stack and Kemp's swaps from a guest also wait for the host (no instant local move as in Speed).
- With ten Spoons players the seat row wraps to two lines on a 390-pixel screen; it was not checked on a 320-pixel phone.
- The new icons were checked in Chromium only, not reviewed by a designer.
