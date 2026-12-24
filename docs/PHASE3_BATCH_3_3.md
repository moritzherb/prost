# Phase 3, batch 3.3: open-card games on one phone

Built under the "Complete implementation directive" (continuous work through Phase 3 to 6). Branch `claude/phase3-games`.
Both games are Free. No Premium gate was added, changed or removed.

## What was built

| ID | Game | Folder | Players | Status |
| --- | --- | --- | --- | --- |
| P3-L | War / Krieg | `src/games/war/` | 2 (picked from the crew) | Implemented, awaiting simulator/device verification |
| P3-E | Pairs / Paare (the game was called Memory in the backlog; the name is not used) | `src/games/pairs/` | Solo, or 2 picked from the crew | Implemented, awaiting simulator/device verification |

Shared piece: `src/components/PickTwo.tsx`, the "Who plays?" chips for a duel picked from a longer crew, the same chips Trash uses. War and Pairs use it.

Both games are appended to the registry after Luck of the Irish (`src/games/lazy.test.tsx` extended, not weakened). Each loads on demand with its own CSS chunk (War 4 kB of script, Pairs 8.8 kB).

## Rules as implemented

### War (Q12)

- The phone lies between the two players. The bottom half is the first picked player's, the top half is turned to face the second.
- 26 cards each, face down. Each player taps their own pile to flip their top card. Ace is high, 2 is low.
- The higher card takes both cards. They go to the winner's won cards, which are shuffled and become the new pile when the pile runs out ("recycle winnings").
- A tie is war: each player puts three cards face down and one face up (one tap does all four). The higher face-up card takes every card in the battle. Another tie is another war.
- A player who can't lay down a whole war (fewer than four cards when it starts) loses at once (Q12).
- Whoever holds all 52 cards wins.
- "Flip for both" flips once for each player who hasn't flipped yet (Q12). It does not autoplay.
- The bar's "start over" asks first, then deals again.

### Pairs (Q5)

- Setup: Players (Solo or Two players), Cards (one deck or two decks), and what a match is (a pair or four of a kind). A line above the start button says the chosen variant in words, with the card count.
- Pair: two cards of the same rank, whatever their suit (7 of hearts and 7 of clubs). Until 2026-12-23 the colour had to match too; the owner changed it because two equal numbers read as a pair.
- Four of a kind: four cards of the same rank, any suit (Q5).
- Two decks: 104 cards; the board scrolls (Q5).
- Two players: the most pairs (or sets) wins; equal is a draw.
- Solo: counts turns and time. The best result per variant is kept on this phone (`prost:pairs:best:<decks>-<match>`); fewer turns is better, then the faster time. No XP change.
- With fewer than two people in the crew, Two players is disabled and Solo is used.

## Interpretation notes (where the approved rules leave a case open)

- Pairs: a player who finds a set goes again. The backlog text does not say; this is the usual rule of the game. A miss passes the turn.
- Pairs, four of a kind: the turn ends as soon as a turned card can't belong to the same set (a different rank), instead of making the player turn over all four.
- War: won cards are shuffled when they become the pile again. Without a shuffle a game of War can loop forever.
- War: if both players are short of cards for a war at the same moment (possible only after several wars in a row), the one with more cards wins; equal is a draw.
- War and Pairs pick the two players from the crew like Trash does; with exactly two in the crew there is nothing to pick.

## Server catalog

Migration `supabase/migrations/20261214000000_phase3_open_card_games.sql` adds `war` and `pairs` to `private.games` (medium length, `win = 'none'` because both are played on one phone). It is checked in PGlite by `supabase/tests/verifiedSessions.test.ts` against `GAME_PROFILES`. not applied to production (on staging since 2026-12-21). It needs `20261213000000_phase3_dice_games.sql` and the earlier catalog migrations applied first; rollback is a `delete` of the two ids.

## German names

War is "Krieg", Pairs is "Paare" (approved in Q5/Q20).

## Artwork

Both have a drawn icon in the app's flat style (`src/components/GameArt.tsx`): crossed swords for War, two cards with the same heart for Pairs. The four 3.2 games got theirs in this batch too; see `docs/GAME_ARTWORK_TASKS.md`.

## Checks run

| Check | Result |
| --- | --- |
| `npx tsc -b` | Passed |
| `cd mobile && npx tsc --noEmit -p .` | Passed |
| `npx vitest run` | 162 files, 1,204 tests passed (War 10, Pairs 11, art coverage 1 new; i18n, registry, setup-screen render, catalog and proposal tests cover both) |
| `npm run test:mobile` | 7 files, 21 tests passed |
| `npm run build` | Passed |
| `npm run build:app` | Passed |
| Browser play-through (Chromium 390 × 780, reduced motion) | 4 runs, 0 issues: EN Free (Pairs duel, one deck, pairs), DE Free (Solo, one deck, four of a kind), EN Premium (Solo, two decks, pairs), DE Premium (duel, two decks, four of a kind). Each run: War with four in the crew (picking two, a deliberate pick of none, own-pile flips, Flip for both to the end, a war seen, end screen and Back to games); Pairs from setup to end screen with a deliberate miss, the Solo best result kept, and a quit in the middle. No sideways scrolling. |

No simulator or device testing was done.

## Bundle

| | Before (3.2 head) | After |
| --- | --- | --- |
| Main script | 632.07 kB (gzip 196.82) | 634.05 kB (gzip 197.45) |
| Store app page `mobile/web/index.html` | 3,839.98 kB | 3,862.77 kB |

The main script grows by the two registry entries and their German text. The game screens are separate chunks.

## Known limitations

- Pairs: the card faces are in the page while face down (as in the other card games). On one phone this doesn't matter; it would for a room game.
- War with two decks or jokers is not offered (not in the approved rules).
- The new icons were checked in Chromium only, not reviewed by a designer.
