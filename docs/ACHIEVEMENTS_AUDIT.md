# Achievements audit (Phase 2, requirement Q)

## Why nothing progresses

The app does not decide achievements. A game start calls `session_open`, the end screen calls
`session_finish`, and the Hub asks `achievements_mine`. All three are database functions from
`supabase/migrations/20261210000000_verified_sessions.sql`, and the server works out every unlock
from the verified plays it recorded (`private.plays`, `private.evaluate_achievements`).

A read-only check of the production project on 2026-12-15 found that none of the eleven migrations
in `supabase/migrations/` has been applied there. The `public` schema holds only `boards` and
`backups`; the `private` schema, the session functions and `achievements_mine` do not exist, and the
migration history is empty. Every call therefore fails:

- `startGame` gets an error from `session_open` and keeps no session;
- `finishGame` has no session to report, so no play is recorded;
- the Achievements page gets an error from `achievements_mine`, keeps showing 0 of every goal and
  the note "Achievements are checked online, from games finished while connected."

The client code paths were checked as well: `Play.tsx` opens a session when a game starts, the
shared end screen (`Finished.tsx`) and the solitaire end (`SoloEnd.tsx`) report the end, open-ended
games report when they are left, and undelivered reports are kept on the phone (up to 20) and sent
on the next start. No client bug was found that would stop progress once the server functions
exist. Progress is never counted on the phone, as the requirement asks.

## What fixes it (needs approval)

Apply the migrations in `supabase/migrations/` to production, in file order. This is a production
database change, which the project rules reserve for the owner. Before it runs:

1. Back up the production database (the `boards` and `backups` tables hold user data).
2. Compare the two existing tables with `20261103000000_init.sql`, which creates them, since the
   migration history is empty and they were probably created by hand.
3. Apply, then sign in on a test phone, finish one game and open Achievements.

Not done in this PR.

## Staged milestones: Finish 500 and 1,000 games (needs approval)

"Finish 250 games" exists (`games-250`, legendary, 500 XP, also needs 17 game days). The two new
stages need a server unlock rule, or the page would show progress that can never unlock. Proposed
migration, not applied and not added to `supabase/migrations/`:

```sql
insert into private.achievements (id, rarity, xp, tier) values
  ('games-500', 'legendary', 500, 'solo'),
  ('games-1000', 'legendary', 500, 'solo');
-- in private.evaluate_achievements, next to games-250:
--   case when games >= 500 and days >= 34 then 'games-500' end,
--   case when games >= 1000 and days >= 67 then 'games-1000' end,
```

The day minimums keep the existing 15-games-a-day cap meaningful (250 games over 17 days). Earlier
stages stay unlocked because unlocks are only ever inserted, so a new stage cannot reset progress.

Open questions for the owner, since XP and rarity are economy values:

- XP per new stage (proposal: 500 each, same as `games-250`).
- Titles and names (proposal: "Five hundred" / "Lifer II", "Thousand" / "Immortal"). Superseded: the owner approved Regular / Regular Player and Veteran / Veteran (final owner decisions, `docs/PHASE5_ECONOMY.md`).
- Whether the stages should also apply to other counters (games tried, game nights, weeks).

Once approved, the client side is three lines in `src/progress/achievements.ts` plus the German
strings, and a test that 499 games show "499 of 500" and 500 unlocks only with the server's id.
