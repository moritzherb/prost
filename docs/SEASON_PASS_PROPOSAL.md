# Season Pass: proposed configuration (for review)

> **Superseded in part (2026-12-09):** XP, levels, caps and rewards follow approved model A in `docs/SEASON_ECONOMY_PROPOSAL.md`. The flat `xp_game` / `xp_per_game` path described below is removed by `20261210000000_verified_sessions.sql` (not applied yet); a season now also needs a `private.season_rules` row. The rest is kept for reference.
>
> **Status: PROPOSAL ONLY. Nothing here is configured, activated or approved.**
> No season row exists in any database. Every number below except the 8-week length (approved in the product brief, §5.5) is a **proposal** for the owner to accept, change or reject. Prices are not part of this document.

## What is already fixed

These come from the approved brief (§5.5) or from the code as built. They are not proposals.

| Topic | Fixed by | Value |
|---|---|---|
| Season length | Brief §5.5 (approved) | **8 weeks** |
| Tracks | Brief §5.5 | Free track (everyone) and Premium track (active Premium **or** that season's `season_pass:<id>`) |
| Retroactive Premium | Brief §5.5, built in `season_claim` | XP counts before buying. Premium-track rewards of levels already reached can be claimed as soon as Premium or the season pass is active. |
| XP source | Brief §5.5, built in `xp_game` | One event per finished game. Never weighted by drinking. |
| Repeat protection | `xp_events` primary key | The same game-finished event counts once |
| Daily cap | `xp_game` (60 events per 24 h), serialized by `20261209000000_hub_hardening.sql` | At most 60 games' XP a day |
| XP per game | `seasons.xp_per_game` | One flat value per season (1–1000). The schema has no per-game weighting. |
| Levels | `seasons.levels` | 1–200 levels; each has a cumulative XP threshold and an optional `free` and `premium` reward `{"item": "<look id>"}` |
| Who writes a season | RLS, grants | Only the service role (dashboard or SQL). The app cannot create or change one. |

## Proposal

### P1. Dates

| | Proposal |
|---|---|
| First season start | **Owner decision.** Proposed rule: start on a Monday 00:00 UTC, no earlier than two weeks after the store release, so the season does not start before billing (C4) and the real-device tests (C1, C5) are done. |
| End | start + 56 days (8 weeks, approved) |
| Gap between seasons | Proposed: none; the next season starts when the previous one ends. Two overlapping rows must be avoided: `season_current` then shows only the one with the latest start. |
| Id / name | Proposed: `s1-<year>` / "Season 1" |

### P2. XP

| | Proposal | Reason |
|---|---|---|
| XP per finished game | **100** | Round, easy to explain ("every game is worth 100 XP"). Flat, because the schema has one value per season and the brief only allows *modest* weighting; weighting by length or complexity would need a schema and client change. |
| Daily cap | keep **60 games** (already built) | High enough that nobody hits it in a real game night, low enough to stop scripted farming of a single account. |

### P3. Levels and progression

**30 levels.** The XP from level *k−1* to level *k* rises by 10 per level: `300 + 10 × (k − 1)`. Cumulative threshold for level *k*: `300k + 5k(k − 1)`.

| Level | 1 | 2 | 3 | 5 | 10 | 15 | 20 | 25 | 30 |
|---|---|---|---|---|---|---|---|---|---|
| Cumulative XP | 300 | 610 | 930 | 1,600 | 3,450 | 5,550 | 7,900 | 10,500 | 13,350 |
| Games (at 100 XP) | 3 | 7 | 10 | 16 | 35 | 56 | 79 | 105 | 134 |

What that means over 8 weeks (assumed play patterns, not measured data):

| Player | Games a week | Games in 8 weeks | Level reached |
|---|---|---|---|
| Occasional (one short night a fortnight) | ~5 | ~40 | 11 |
| Regular (one night a week) | ~10 | ~80 | 20 |
| Heavy (two nights a week) | ~17 | ~134 | 30 (complete) |

The first three levels come within the first game night, so a new player sees a reward early.

Full list of cumulative thresholds (levels 1–30):
300, 610, 930, 1260, 1600, 1950, 2310, 2680, 3060, 3450, 3850, 4260, 4680, 5110, 5550, 6000, 6460, 6930, 7410, 7900, 8400, 8910, 9430, 9960, 10500, 11050, 11610, 12180, 12760, 13350.

### P4. Rewards and distribution

| Track | Proposal | Count |
|---|---|---|
| Free | a reward on every 3rd level (3, 6, …, 30) | 10 |
| Premium | a reward on every level | 30 |
| Level 30 | the season's headline look on both tracks (free: a simpler variant) | — |

A lighter variant if 40 new looks per season is too much design work: **free on levels 5, 10, 15, 20, 25, 30 (6)** and **premium on every 2nd level (15)**, 21 looks in all.

Reward types: only looks for the Collection (card backs, tables, dice, boxes, wheels, quiz and talk-card designs, race figures, Tic Tac Toe boards, Party worlds), plus titles and badges as the brief allows. Never anything about drinking, never game rules or modes.

### P5. Season end

| | Built today | Proposal |
|---|---|---|
| Claiming after the end | Not possible: once `ends_at` passes, `season_current` returns nothing and `season_claim` refuses. | Keep, and say so on the pass screen in the last week ("Claim your rewards before the season ends"). A claim grace period would need a server change. |
| Claimed rewards | Stay in the Collection (`season_rewards` returns claims from every season). | Keep. **Never delete a season row**: deleting it cascades its claims away (documented risk). Let it end instead. |
| XP not yet sent when the season ends | Lost (the phone sends XP for the running season only). | Accept; at most a few games, only for phones that were offline at the very end. |

## Decision the owner must make first (product boundary)

**Premium already includes every Collection look.** `grants()` gives Premium every `item:<id>` that is not in `SOLD_SEPARATELY`, and that list is empty. Every existing look is marked `requires: 'premium'`. So, as built:

- a **free** player gains real looks from the free track, and from the Premium track after buying a season pass;
- a **Premium** subscriber gains **nothing new** from either track, because Premium already unlocks every look.

Options (each is a product decision, not something the audit changes):

1. **Season-only looks:** add the season's new looks to `SOLD_SEPARATELY`, so only claiming them (or buying them) unlocks them, Premium included. Premium subscribers then earn them through the Premium track.
2. **Keep as is:** the pass is aimed at free players and season-pass buyers; Premium subscribers already have everything.
3. Rewards that Premium does not cover by definition (for example season titles and badges only).

Option 1 matches the brief best ("Seasonal cosmetic collections" are listed as individual purchases in §5.6) but changes what Premium includes, so it needs explicit approval.

## How the proposal would be written (after approval only)

One row in `public.seasons`, written with the service role. Example shape only; the `item` values are placeholders for looks that do not exist yet:

```sql
-- NOT TO BE RUN without approval. Placeholder look ids.
insert into public.seasons (id, name, starts_at, ends_at, xp_per_game, levels) values (
  's1-<year>', 'Season 1', '<monday> 00:00+00', '<monday + 56 days> 00:00+00', 100,
  '[{"xp": 300, "free": null, "premium": {"item": "<look-1>"}},
    {"xp": 610, "free": null, "premium": {"item": "<look-2>"}},
    {"xp": 930, "free": {"item": "<free-look-1>"}, "premium": {"item": "<look-3>"}}]'::jsonb
);
```

Before that: the migrations must be applied (release readiness C2), the new looks must exist in `src/premium/cosmetics.ts` and in a released app version, and the decision above must be made.
