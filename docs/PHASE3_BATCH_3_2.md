# Phase 3, batch 3.2: dice and coin games

Approved on 2026-12-15 ("Approval to implement Phase 3.2"). Branch `claude/phase3-games`, on top of 36922b8.
All five are Free. No Premium gate was added, changed or removed.

## What was built

| ID | Game | Folder | Players | Status |
| --- | --- | --- | --- | --- |
| P3-A | Pigs dice mode | `src/games/schweinerei/` (`dice.ts`) | 2+ | Implemented, awaiting simulator/device verification |
| P3-S | Double Trouble | `src/games/double-trouble/` | 2 to 10 | Implemented, awaiting simulator/device verification |
| P3-N | Sevens Out | `src/games/sevens-out/` | 2 to 5 | Implemented, awaiting simulator/device verification |
| P3-B | Ready Steady Go | `src/games/ready-steady-go/` | 3+ | Implemented, awaiting simulator/device verification |
| P3-J | Luck of the Irish | `src/games/luck-of-the-irish/` | 2+ | Implemented, awaiting simulator/device verification |

Shared pieces:

- `src/lib/pushLuck.ts`: the bank-or-roll core Sevens Out and Pigs dice mode share. Banked scores, the turn subtotal, banking, losing the turn, the win at the target. Each game keeps its own roll rule.
- `src/components/BankDice.tsx` (+ `BankDice.css`): the table for those two games (banked scores, who is on with the turn subtotal, the dice, Roll and Bank, the hand-over) and their end screen. Also `OnTurn`, the "who's on" line the other three games use.

The four new games are appended to the registry after Cross Out, so every older game keeps its id and place (`src/games/lazy.test.tsx`). Each loads on demand with its own CSS chunk. Their player counts are enforced by the shell through `minPlayers` and `maxPlayers`.

## Rules as implemented

### Pigs dice mode

- A "Play with" choice on the Pigs setup: the pigs (as before) or dice. With dice, one or two dice. The pig-only options (risk mode, challenges, looks) are hidden in dice mode.
- Roll as often as you like; each roll adds the dice's sum to the turn subtotal. Bank to add the subtotal to your banked score.
- A 1 (with two dice, a 1 on either die) loses the turn's unbanked points and ends the turn. Banked points are never touched.
- Since 2026-12-25 (owner): 5, 10, 15 or 20 rounds as with the pigs, the most banked points win, level players win together. Before: first to 50 banked points. The screen shows the turn subtotal and the banked score apart ("This turn: 8 · Banked: 23").

### Sevens Out

- Two dice. Each roll adds the dice's sum; a double adds twice its sum.
- A total of 7 adds nothing, banks the points collected before it, and ends the turn.
- A player may bank before a 7. First to 500 banked points wins.

### Double Trouble

- A 6 × 6 board, rows and columns numbered 1 to 6.
- On a turn the die is rolled twice: first the row, then the column (two taps, the row is highlighted in between).
- Empty square: the player writes a rule (up to 140 characters; an empty rule can't be saved) and the turn passes.
- Square with a rule: the rule is shown; "Next" passes the turn once it's done.
- The game ends when all 36 squares have a rule. "Start over" in the bar asks before wiping the board.

### Ready Steady Go

- 3 or more players roll one die in turn. The first 6 of the round chooses the drink, the second buys it, the third drinks it. The same player can get several roles.
- After the third 6 the round is shown with its three roles; "Next round" clears them. "End game" shows how often everyone chose, bought and drank. There is no winner.

### Luck of the Irish

- Setup: who starts, and the penalty (typed by the group, store-safe default "A sip"; that section never folds, since the group agrees on it before the start).
- The round's starter flips for the round: heads, one flip each; tails, two.
- Each player taps "Flip the coin"; the coin stays in the air until they call heads or tails, and only then lands. The result is random and drawn when the call is made.
- A right call: safe. No right call within the round's flips: the coin goes in the middle.
- All or nothing (unchanged from Q9): after their coin goes in the middle, the player may take one more flip. Right: safe. Wrong: they lose the round outright. Or they leave the coin in the middle.
- "Next round" starts the next round with the unlucky player as starter; "End game" shows rounds lost per player.

## Interpretation notes (where the approved rules leave a case open)

- Luck of the Irish, when everyone has flipped:
  - anyone who lost all or nothing takes the penalty (several can);
  - otherwise exactly one coin in the middle loses;
  - several coins in the middle play on among themselves with the same number of flips (a play-off), until one is left;
  - nobody in the middle in the main round: nobody loses that round;
  - in a play-off where everyone calls right, the same players go again.
  No other penalty mechanics were added.
- Luck of the Irish, several unlucky players: the first of them, going round from the old starter, starts the next round.
- Double Trouble: the player who writes a rule doesn't also do it on that turn; the rule waits for whoever lands on it next.
- Ready Steady Go: every roll passes the die, a 6 included.
- Sevens Out and Pigs dice mode: whoever reaches the target by banking wins at once; the others don't get a last turn.

## Server catalog

Verified XP needs each game in the server catalog (`private.games`). The follow-up approval allowed the migration to be written and tested locally, not applied.

- Migration: `supabase/migrations/20261213000000_phase3_dice_games.sql` (the four games, windows from `GAME_PROFILES`, `win = 'none'`, `on conflict (id) do nothing`). No economy number changes.
- Tested: `supabase/tests/verifiedSessions.test.ts` runs every migration in order in a local in-memory Postgres (PGlite) and checks that the catalog equals `GAME_PROFILES` exactly. The temporary `pendingCatalog` flag is gone.
- Status: not applied to production, on staging since 2026-12-21.
- Until it is applied, the server answers `unknown game` for the four games and they earn no verified XP. Pigs dice mode is still `schweinerei`, so it counts like Pigs either way.

Applying it (only after explicit approval): it needs `20261210000000_verified_sessions.sql` (creates `private.games`), `20261211000000_new_games.sql` and `20261212000000_cross_out.sql` applied first, in that order. It is idempotent, takes no locks beyond a row insert, and needs no app release: the app already sends these ids. Rollback is `delete from private.games where id in ('sevens-out','double-trouble','ready-steady-go','luck-of-the-irish')`, safe while no verified session references them.

## German names (approved)

| English | German used |
| --- | --- |
| Sevens Out | Sieben raus |
| Double Trouble | Double Trouble (already the German name of the President variant) |
| Ready Steady Go | Auf die Plätze |
| Luck of the Irish | Irisches Glück |

## Checks run

- Gate: `npx tsc -b`, `mobile` typecheck, Vitest 160 files / 1,182 tests, mobile tests 7 files / 21 tests, `npm run build`, `npm run build:app`: all pass.
- New unit tests: `pushLuck.test.ts`, `schweinerei/dice.test.ts`, and a `logic.test.ts` for each new game (dice results, turn resets, banking, the target, player rotation, invalid input, restarting).
- Browser (Chromium, 390 × 780, reduced motion): each game played from its detail page to its end screen and back to the games, in English and German, as a Free and as a Premium tester (4 runs, 0 page or console errors). Pigs dice mode with two dice to 50; Sevens Out to 500; Double Trouble to 36 rules (empty rule refused, Keep playing keeps the board); Ready Steady Go 2 rounds; Luck of the Irish 3 rounds with both all-or-nothing choices and calls made only while the coin is up.

## Bundle

| | 3.1 (36922b8) | 3.2 | Change |
| --- | --- | --- | --- |
| Web start-up script | 622.83 kB (gzip 193.72) | 632.07 kB (gzip 196.82) | +9.2 kB (German text and the four registry entries) |
| Store single file (`mobile/web/index.html`) | 3,796.55 kB | 3,839.98 kB | +43.4 kB |

Each new screen is its own chunk (1.4 to 6.2 kB) with its own CSS file; the Pigs chunk grew to 25.6 kB.

## Known limitations

- Like every game in the app, setups and running boards are forgotten when the game is left or the app opens again (`forgetSetups`): a half-filled Double Trouble board does not survive closing the app, and Pigs starts with the pigs again next time.
- Double Trouble rules are plain text typed on the phone; nothing filters them (the store wording filter covers the app's own text only).
- No game art yet for the four new games (the library shows the emoji fallback).
- Tested in Chromium at phone size only; not on a simulator or a physical device.
