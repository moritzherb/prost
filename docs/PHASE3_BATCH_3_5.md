# Phase 3, batch 3.5: card games with private hands

Branch `claude/phase3-games`, on top of batch 3.4. Rules from the Phase 3 backlog and the approved decisions in `docs/PHASE3_PLAN.md` section 8 (Q6, Q10, Q14, Q15).

## What was built

| ID | Game | Folder | Players | Status |
| --- | --- | --- | --- | --- |
| P3-M | King's Corner / Königsecke | `src/games/kings-corner/` | 2 to 4 | Implemented, awaiting simulator/device verification |
| P3-O | Elevens / Elfer | `src/games/elevens/` | 2 to 5 | Implemented, awaiting simulator/device verification |
| P3-P | 21 | `src/games/twenty-one/` | 3 to 7 | Implemented, awaiting simulator/device verification |
| P3-F | Gin | `src/games/gin/` | 2 to 6 | Implemented, awaiting simulator/device verification |

All four are free (no Premium gate), lazy-loaded as their own chunks and appended to the end of the registry. Per Q10 they are room games only: every player joins the same room on their own phone and there is no pass-the-phone mode.

## Private hands

The four games share a new hook, `src/net/hosted.ts` (`useHosted`). It generalises what Hose Runter already did:

- The host's phone holds the whole game (deck, every hand) and saves it locally (`kc:hosted`, `el:hosted`, `bj:hosted`, `gin:hosted`, registered in `GAME_STORES`).
- Guests never receive that state. The host sends each phone its own view (`viewFor(state, playerId)`), addressed to that phone only. A view holds the player's own hand and public information: piles on the table, the top of the discard pile, and how many cards each other player holds.
- Guests send actions (`draw`, `play`, `hit` and so on) to the host. The host checks each one against the rules and the sender's seat before applying it, then answers with the new view. An unanswered action is sent again every 2.5 seconds until the host confirms it; the buttons wait meanwhile.
- 21 only reveals all hands once a round is over (that is the showdown). Gin reveals the winner's melds at the end.

Each logic file has a privacy test: the view for one seat contains none of the other seats' cards. The browser run also read every message that went over the room connection and checked that no view carried a `hands`, `deck` or `stock` array (see Checks).

Shared pieces in `src/games/hands/`: `Lobby` (host picks who plays from the room, everyone else watches), `Connecting`, `Seats`, `HandRow` (a hand that fits the screen width at any size) and card helpers in `seats.ts`.

## Rules as implemented

### King's Corner

- One 52-card deck, seven cards each. Four cards face up on the four sides of the deck; the four corners start empty.
- At the start of a turn the player draws one card (if the deck has any).
- A card goes on a pile whose top is one rank higher and the other colour (Ace lowest). An empty side takes any card; an empty corner takes only a King.
- A whole pile can be moved onto another pile when its bottom card fits on that pile's top card. The emptied space can then be filled.
- The player ends the turn with a button. The first player to empty their hand wins.

### Elevens (Q14)

- Four cards each, four face up in the middle. On a turn the player plays one card.
- Number cards and Aces (Ace = 1) take middle cards that add up to 11 together with the played card.
- A Queen takes exactly one Queen, a King exactly one King. A Jack takes the whole middle.
- A card that takes nothing stays in the middle.
- When every hand is empty, four new cards each, if the deck still has enough for everyone. Otherwise the game ends; cards left in the middle go to nobody. Most cards taken wins; a tie shares the win.

### 21 (Q15)

- Two cards each, seen only on the player's own phone. Number cards count their value, J/Q/K count 10, an Ace counts 11 unless that takes the hand over 21, then 1.
- In turn, each player takes another card, stays, or folds. Over 21 is bust.
- The dealer plays last and takes cards at 16 or less, stopping at 17 or more.
- Closest to 21 without going over wins the round; every player tied at the best total gets a round win. If everyone else folded or went bust, the dealer wins unless the dealer is bust too.
- First to five round wins takes the game; more than one player reaching five in the same round all win.

### Gin (Q6)

- One 52-card deck, no jokers, seven cards each, 2 to 6 players.
- A turn: draw from the stock or take the top of the discard pile, then discard one card.
- Melds: 3 or 4 cards of one rank, or 3 or more cards in sequence in one suit. Ace is high or low, never both (no K-A-2). A card counts in one meld only. Seven in one run counts.
- Gin is called with the discard: the seven cards left must all be in melds. The game checks this; the Gin button only appears for a discard that leaves a winning hand.
- When the stock runs out, the discard pile except its top card is shuffled into a new stock (Q6).

## Interpretation notes (where the approved rules leave a case open)

- 21: the dealer seat moves one seat on every round, so everybody deals in turn. The approved rule says "the dealer plays"; it does not say who deals.
- 21: the dealer's cards follow the fixed house rule (another card at 16 or less, none from 17), so the dealer's phone has no buttons for its own hand. The dealer still sees their cards and can win the round.
- 21: a player at exactly 21 is not stayed automatically; they still tap Stay. The approved rules don't mention it, so nothing was added.
- Elevens: a Jack played on an empty middle is kept on its own (it "took" nothing else). A card that could take something may still be laid down; the rules don't force a capture.
- Elevens: when the deck can't give every player four more cards, the game ends there (Q14: no shorter hands).
- King's Corner: the side cards and Kings stay where they are; there is no rule for clearing a finished corner. Once the deck is empty, turns can go round without anyone able to play; the game has no stalemate rule, and none was invented. Players can leave the game with the exit button.
- Gin: drawing from an empty stock with fewer than two cards in the discard pile is refused (there is nothing to shuffle); the player takes the top discard instead. With 6 players and an unlucky run this can stall; this was not seen in testing.

## Finding: older room games share every hand with every phone

While building the hook, an existing exposure showed up. These room games keep their whole game state in `useShared`, which sends that state to every phone in the room:

| Game | What every phone receives |
| --- | --- |
| President | every player's hand |
| Arschloch | every player's hand |
| Color Clash | every player's hand and the draw pile in order |
| Vierer | every player's hand |
| Rat Screw | each player's face-down pile in order |

The screens only draw the player's own cards, so nothing is visible in normal play, but anyone who reads the network traffic or the browser's storage can see the other hands. This conflicts with the Phase 3 requirement that hidden card information never sits in shared room state. Palace and Hose Runter already send per-player views and are fine.

It is not fixed in this batch: moving each game to `useHosted` changes its room protocol, and old and new app versions in the same room would not understand each other. It is listed as P3-PRIV in `docs/REQUIREMENTS.md` (Partially implemented) and planned as a separate batch after 3.6, one game per commit, each with a two-phone browser run.

## Server catalog

Migration `supabase/migrations/20261216000000_phase3_hand_games.sql` adds `kings-corner` (300/720 s), `elevens` (240/600 s), `twenty-one` (300/720 s) and `gin` (240/600 s) to `private.games`, all medium length with `win = 'room'` (a room game with a winner, one player per phone). It is checked in PGlite by `supabase/tests/verifiedSessions.test.ts` against `GAME_PROFILES`. not applied to production (on staging since 2026-12-21). It needs `20261210000000` to `20261215000000` applied first; rollback is a `delete` of the four ids. `docs/SEASON_ECONOMY_PROPOSAL.md` only gained four table rows; no economy number changed.

## German names

Königsecke, Elfer, 21 and Gin, as listed in the Phase 3 backlog.

## Artwork

Each has a drawn icon in the flat style (`src/components/GameArt.tsx`): a crown for King's Corner, a card with an 11 for Elevens, two fanned cards for 21, a cocktail glass with an olive for Gin. See `docs/GAME_ARTWORK_TASKS.md`.

## Checks run

| Check | Result |
| --- | --- |
| `npx tsc -b` | Passed |
| `cd mobile && npx tsc --noEmit -p .` | Passed |
| `npx vitest run` | 170 files, 1,257 tests passed (21: 8, Elevens: 8, King's Corner: 6, Gin: 7, the room hook: 3; i18n, registry, store keys, art coverage, catalog and proposal tests cover all four) |
| `npm run test:mobile` | 7 files, 21 tests passed |
| `npm run build` | Passed |
| `npm run build:app` | Passed |
| Browser room run (Chromium 390 × 844 with touch, three browser contexts as three phones, an in-memory MQTT broker, `VITE_RELAY_SERVERS` pointed at it) | English and German. Host opens a room, two guests join, host picks the game and deals. Every phone shows its own hand (2 cards in 21, 4 in Elevens, 7 or 8 in King's Corner and Gin). Scripted taps on all three phones: 21 played to the champion's end screen (33 and 34 moves), Elevens to its end screen (48 moves), King's Corner to a winner (31 and 34 moves). Gin played 203 (EN) and 81 (DE) moves with random discards without anyone reaching Gin, which is expected for random play; drawing, discarding and the stock reshuffle all ran. 101 to 632 view messages per game were inspected: none carried the full state. No page errors. |

The browser run found three wording problems, fixed before the commit: "Ana win the game" for a single winner, "You wins" on the winner's own phone, and "Du hat ... gespielt" in the German Elevens note. The waiting screens for 21 and Elevens now use the same emoji as the game card.

No simulator or device testing was done. The run used the MQTT relay; the Supabase Realtime transport was not used.

## Bundle

| | Before (3.4 head) | After |
| --- | --- | --- |
| Main script | 644.27 kB (gzip 200.42) | 658.44 kB (gzip 204.56) |
| Store app page `mobile/web/index.html` | 3,903.84 kB | 3,948.88 kB |

The game screens are separate chunks (King's Corner 3.5 kB, Elevens 3.5 kB, 21 4.0 kB, Gin 3.9 kB, each with under 1 kB of CSS). Most of the main-script growth is the German text and the rule lists, which live in the main script with all other translations and game cards.

## Known limitations

- Card taps were tested with a mouse and touch emulation in Chromium only. Hands of eight cards on a 320-pixel-wide phone get small (about 36 pixels per card); this needs a look on a real small phone.
- If the host leaves, the game pauses for everyone until the host is back (the host's phone holds the game). This is the same as Hose Runter and Palace.
- The win bonus for room games is reported the same way as for President: the end screen records the finished game; which player won is not yet sent to the server. The catalog's `win = 'room'` is ready for when that is added.
- The new icons were checked in Chromium only, not reviewed by a designer.
