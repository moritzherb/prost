# Phase 3, batch 3.4: word and party games on one phone

Branch `claude/phase3-games`, on top of batch 3.3. Rules from the Phase 3 backlog and the approved decisions in `docs/PHASE3_PLAN.md` section 8 (Q3, Q4, Q7).

## What was built

| ID | Game | Folder | Players | Status |
| --- | --- | --- | --- | --- |
| P3-D | 20 Words or Less / 20 Wörter oder weniger | `src/games/twenty-words/` | 2 (picked from the crew) | Implemented, awaiting simulator/device verification |
| P3-G | Reverse Charades / Umgekehrte Scharade | `src/games/reverse-charades/` | 6 to 10, two teams | Implemented, awaiting simulator/device verification |
| P3-C | Pizza Box / Pizzakarton | `src/games/pizza-box/` | 2 to 10 | Implemented, awaiting simulator/device verification |

All three are free (no Premium gate), played on one phone, lazy-loaded as their own chunks, and appended to the end of the registry so every older game keeps its place.

## Rules as implemented

### 20 Words or Less (Q4)

- Two players. The hint giver types seven secret answers; they are guessed in that order.
- Each hint is one word. A hint can't repeat an earlier hint of the round and can't be the answer itself; the screen says why a hint is refused.
- After each hint the hint giver taps Right (on to the next answer) or Wrong (another hint).
- 20 hints for all seven. A wrong guess after the 20th hint loses the round ("Over 20").
- Two rounds per match with the roles swapped. Fewer hints as the hint giver wins; the same number is a draw; a lost round loses to a finished one; both lost is a draw.

### Reverse Charades (Q7)

- Six to ten players in two teams (each needs at least two). The crew is split alternately in crew order; tapping a player moves them to the other team.
- Before the game the phone goes round and every player adds words without the others looking. Duplicates are dropped.
- A turn is 30 seconds. One player of the team guesses and never sees the screen; the rest act the word out together. Guessed adds a point and shows the next word. No skip button (no skipping, pointing or spelling).
- Teams alternate, and within a team the guesser rotates every turn.
- First team to 11 points wins, at once, even in the middle of a turn.

### Pizza Box (Q3)

- The lid is a fixed square. A player swipes the coin up from below the lid and lets go; the speed of the last moment of the swipe sends it sliding, slowing evenly, until it stops.
- The coin's centre stops inside a circle: do that rule, then Next.
- It stops on an empty part of the lid: a circle of the one fixed size goes there and the player writes a rule in it (up to 140 characters).
- It misses the lid or slides off: that player misses their next turn.
- The game ends when no new circle fits anywhere on the lid.

## Interpretation notes (where the approved rules leave a case open)

- 20 Words: the round's result belongs to the hint giver (the pair plays as a team for that round). A hint is checked against the answer by equal text only (case, spacing and punctuation ignored), not by word stems.
- Reverse Charades: when the bowl runs out, the group can add more words and play on, or end the game there; the team with more points wins, and equal points is a draw. A word not guessed when time runs out goes back into the bowl.
- Pizza Box: a coin that stops close to the edge gets its circle pushed in so the whole circle is on the lid.
- Pizza Box: a coin that stops on an empty spot too close to another circle gets its circle moved to the nearest place within one radius where it fits. Only when there is no such place does nothing happen and the next player goes. Without this, the browser run showed games that never filled the box (169 "too close" landings for 11 circles in about 350 flicks). With it, a simulation of 40 games with random landings filled the box in a median of 56 flicks (90th percentile 93, longest 122).
- Pizza Box: "full" is checked on a grid of 0.01 lid widths. The approved rule says nothing about the coin hitting an existing circle's rim; the centre decides.

## Server catalog

Migration `supabase/migrations/20261215000000_phase3_word_party_games.sql` adds `twenty-words` (180/480 s), `reverse-charades` and `pizza-box` (300/720 s) to `private.games`, all medium length with `win = 'none'` because they are played on one phone. It is checked in PGlite by `supabase/tests/verifiedSessions.test.ts` against `GAME_PROFILES`. not applied to production (on staging since 2026-12-21). It needs `20261210000000`, `20261211000000`, `20261212000000`, `20261213000000` and `20261214000000` applied first; rollback is a `delete` of the three ids. `docs/SEASON_ECONOMY_PROPOSAL.md` only gained three table rows; no economy number changed.

## German names

20 Wörter oder weniger, Umgekehrte Scharade and Pizzakarton, as listed in the Phase 3 backlog. The Reverse Charades button is "Guessed" / "Erraten" (the existing "Got it" key translates to "Alles klar", which reads wrong here).

## Artwork

Each has a drawn icon in the flat style (`src/components/GameArt.tsx`): a speech bubble with three lines for 20 Words or Less, a figure acting with arms up for Reverse Charades, the lid with two circles and the coin for Pizza Box. See `docs/GAME_ARTWORK_TASKS.md`.

## Checks run

| Check | Result |
| --- | --- |
| `npx tsc -b` | Passed |
| `cd mobile && npx tsc --noEmit -p .` | Passed |
| `npx vitest run` | 165 files, 1,225 tests passed (20 Words 6, Reverse Charades 6, Pizza Box 9; i18n, registry, setup-screen render, art coverage, catalog and proposal tests cover all three) |
| `npm run test:mobile` | 7 files, 21 tests passed |
| `npm run build` | Passed |
| `npm run build:app` | Passed |
| Browser play-through (Chromium 390 × 780, reduced motion, six in the crew) | EN Free, EN Premium, DE Free, DE Premium. 20 Words: picking two, the refused two-word and answer hints, one round won in 7 hints, one round lost over 20, end screen with the winner. Reverse Charades: moving a player, word entry for six players, a turn run out by the real 30-second timer, a turn that empties the bowl, adding words, Team A winning at 11 mid-turn. Pizza Box: scripted flicks to a full box (92 to 261 flicks), with rules written, rules done, coins off the box. No sideways scrolling, no page or console errors. |

The Pizza Box browser runs needed two fixes to the test script (the duel picker pre-selects two players; scripted flicks are imprecise when several browsers run at once) and one fix to the game (the nearby-spot rule above). After the fix all four variants reached the end screen; one earlier run in the same session needed 928 flicks without filling the box, which is why the rule was changed.

No simulator or device testing was done.

## Bundle

| | Before (3.3 head) | After |
| --- | --- | --- |
| Main script | 634.05 kB (gzip 197.45) | 644.27 kB (gzip 200.42) |
| Store app page `mobile/web/index.html` | 3,862.77 kB | 3,903.84 kB |

The game screens are separate chunks (20 Words 7.0 kB, Reverse Charades 8.1 kB, Pizza Box 5.5 kB). Most of the main-script growth is the German text, which lives in the main script with all other translations.

## Known limitations

- The coin flick was tested with a mouse in Chromium only. How it feels with a finger on a phone (speed, accuracy, the lid size on small screens) needs device testing.
- The Reverse Charades timer runs on the phone's clock; a locked screen or a backgrounded app during a turn is not handled specially.
- The word lists and rules players type stay on the phone for that game only; they are not saved between games.
- The new icons were checked in Chromium only, not reviewed by a designer.
