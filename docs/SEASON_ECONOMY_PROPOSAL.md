# Season Pass economy and achievements: proposal for review

> **Status: PROPOSAL. Nothing here is implemented in the live app, configured or activated.**
> The live Season Pass still gives a flat `xp_per_game` per finished game (`20261208000200_progress.sql`), and no season row exists anywhere. The only approved values are the **8-week length**, and the decisions in "Approved decisions" below. Every other number is a proposal for the owner to approve, change or reject.
>
> The tables in "Computed tables" are generated from `src/progress/proposal/` and checked by `src/progress/proposal/proposal.test.ts`, so they always match the formulas. To regenerate them after a change, run `UPDATE_PROPOSAL=1 npx vitest run src/progress/proposal`.

This document supersedes the XP and level sections of `SEASON_PASS_PROPOSAL.md`, which proposed a flat 100 XP per game and 30 levels.

## 1. What exists today (audit)

| Area | What is built | Gap against the brief |
|---|---|---|
| XP | `xp_game(p_event)`: one flat `xp_per_game` per event. The phone sends `game:<its own timestamp>` when an end screen shows (`components/Finished.tsx` → `progress/season.ts`). | The server learns **nothing** about the game: no game id, no length, no winner, no players. The event id comes from the phone's clock, so any script can send 60 made-up events a day. |
| Daily cap | 60 events per rolling 24 h, serialized per user (`20261209000000_hub_hardening.sql`). | It counts events, not XP, and the window rolls; there is no fixed game day. |
| Levels | `seasons.levels`: 1–200 levels, each with a cumulative XP threshold and an optional free and premium reward. | Any curve can be stored; none is chosen. |
| Rewards | `season_claim` checks the level is reached and, for the Premium track, `private.has_entitlement(premium or season_pass:<id>)` on the server. Claims have a primary key `(owner, season, level, track)`, so a claim counts once, even when sent twice at once. Late upgrades work: XP earned before buying counts. After `ends_at` nothing can be claimed. | Rewards are `{"item": "<look id>"}`, which the app adds as `item:<id>`. **Premium already includes every `item:`** (`premium/entitlements.ts`, `grants()`), so season looks are not exclusive. |
| Achievements | 9, free, computed on the phone from its own stats (`progress/achievements.ts`): games finished, games tried, nights, biggest crew. No XP. | All are farmable on the phone. "Full house" counts the **crew list on one phone**: eight typed names unlock it. Nothing is server-side. |
| Room identity | A room member is a random `clientId` per install (`net/profile.ts`), sent by the phone itself. Rooms run over Supabase Realtime broadcast or public MQTT; the database never sees who played. | No server-side proof that a real, distinct account took part in a game. |
| Accounts | Every phone signs in anonymously to Supabase on first cloud use; the social profile (friend code) is optional. | One person can make many anonymous accounts (one per browser or install). |

**Conclusion:** none of the requirements on dynamic XP, anti-farming or verified multiplayer can be met by the current XP path. They need one new server-side building block, **verified game sessions** (part 4). Everything else in this proposal sits on top of it.

## 2. Approved decisions (kept)

- A season lasts exactly **8 weeks**.
- Two tracks on the same XP: the **Free track** for everyone, and an **additional Premium track**. Premium users get the same Free track, not a better one.
- Premium rewards need a server-verified Premium (or that season's pass), are claimable for levels already reached after upgrading, and never come from the phone's own state.
- **Season rewards are exclusive to their season** and separate from the regular Collection. Premium does not unlock them by itself; they must be earned on the track.

## 3. The XP economy (all three models share this design)

### 3.1 XP of one game

```
xp = round( base[length] × time × (1 + bonus) × factor )
```

- **base**: the game's length class (short, medium, long, open-ended), from the registry's `minutes`; estimates are marked "(est.)" in the game table.
- **time**: from the **server's** clock (session start to finish), never the phone's.
  - Below the game's `floor`: **0** (skipped or rushed).
  - From `floor` to `full`: 50 % rising to 100 %.
  - From `full` on: 100 %. Staying longer adds nothing, so leaving a game open earns nothing.
  - Each game has its own `floor` and `full`; there is no single minimum for every game.
- **completion**: only a normal end counts (the game's own end event, see "Normal end" in the game table). A game left or abandoned earns 0. Open-ended party decks (Who Drinks?, Princess/King Treatment, He's a 10/10, but…) have no end. They need at least 15 cards read plus the minimum time.
- **bonus**: a **win** adds a share (15–30 % by model). It counts only in room games (one phone per player), against at least two other verified accounts, and only when the winner matches the reports of most phones in the room.
  - One-phone games get no win bonus: the phone is passed around, so a win cannot be tied to the account holding it.
  - A solved solitaire gets the same small bonus.
  - Losing still earns the full base: nobody is put off playing by a low chance to win.
- **factor**:
  - From the 6th or 7th finish of **the same game** on one game day, a game earns half. Real nights mix games; a script repeats one.
  - Model B adds a catch-up bonus for the week's first 4 games.

### 3.2 Anti-farming

| Attack | Stopped by |
|---|---|
| Open a game and end it at once | `floor` per game: 0 XP |
| Rush through, tap-skip cards | `floor` plus the game's own end condition (e.g. 15 cards for open-ended decks) |
| Leave a game open for hours | the time factor stops at `full` |
| Send the same finish twice, replay an old one | the XP ledger has one row per session id; a session can be finished once, and only while it is open (at most 6 hours) |
| Invent sessions | a session id comes only from the server's `session_start`; the server records the start time |
| Change the phone's clock or time zone | only server time is used; the game day is fixed in UTC |
| Several sessions at once | one open session per account: starting a new one abandons the old (0 XP) |
| Repeat one short game all night | the repeat factor, then the daily cap |
| Switch phones or reinstall | caps and the ledger belong to the account, not the phone. A new account starts at zero and gets nothing from a farmer's old one. |
| Fake crew members, extra accounts in a room | only distinct, established, verified accounts count (part 4); crew entries never do |
| Play idle in real time with a script | possible within the cap. The cap bounds it: the season still takes the "fastest season" days in the table, the same as a real heavy player. |

**What the phone still reports**, because the server cannot see a game: that the end was reached, how many cards or rounds were played, a solitaire being solved, and who won. The server limits what such a claim is worth:
- only after a real stretch of server time;
- a win only when most players' phones report the same result;
- solved solitaires only a small bonus.

A modified app can still lie about **its own** one-phone game ending. The most it gains is the same XP per hour as honest play, under the same cap. This is the remaining limit; it cannot be closed without running the games on a server.

### 3.3 Daily cap

- **Two limits, kept apart:**
  1. **Gameplay XP** has a hard daily cap (700–1,200 XP by model, about 7–11 normal games). It is enforced in the database under a per-user lock.
  2. **Achievement XP** is not capped away. It goes into a **bank**, and at most a fixed amount (300–500 XP) moves from the bank into the season per game day. Nothing is lost: a Legendary achievement keeps its full worth, but spreads over a few days.
- **Why not one shared cap:**
  - With one cap, a day with a Legendary unlock would cost the player that day's game XP, or the achievement would be worth little.
  - With no cap at all, unlocking many achievements in one evening would skip part of the season.
- **Game day:** from **10:00 UTC to 10:00 UTC**, by the server's clock.
  - It is one fixed instant for everyone, so daylight saving and time zones change nothing, and the phone's clock is never asked.
  - In Europe that is 11:00 or 12:00 local time, so an evening game night that runs past midnight stays one game day.
  - *Trade-off:* for players in the Americas the reset falls in the night or early morning; there is no time that suits every time zone.
- **Bank leftovers:** achievement XP still in the bank at a season's end goes into the next season's first game days. It was earned by the account, not by the season.

### 3.4 Season and achievements together

- Achievement XP is **once per account, ever**, so a new account's first season gets the most. Later seasons get only new unlocks (new achievements can be added each season so late players still have something to earn).
- The simulations below keep achievements at **under a quarter** of a season's XP for every player type. Games stay the main source.
- **A late-season player** still benefits: banked achievement XP keeps flowing on every game day, up to the release limit.
- **A farmer** (simulated as "fastest season") is limited by the daily cap and the release limit, not by skill or time. With games alone they need at least 10 game days at the cap in every model (and more than a week even if the achievement release were maxed out every day as well), so a season can never be bought with one evening of grinding.

## 4. Verified sessions and real participants (server proposal)

Needed for everything above. The tables are only a proposal: `supabase/proposals/season_sessions.sql`, tested in PGlite by `supabase/tests/seasonSessions.test.ts` (19 tests, with model A's numbers as test data). None of it is in `supabase/migrations`, and no season values are stored anywhere.

The tests cover: XP once per session (repeat reports, two identical reports at once), rushed and abandoned games, the partial time factor, the repeat rule, the daily cap, reports from phones without a seat, late joiners, duplicate seats, a crew typed into one phone, fresh accounts, split votes, a winner who is not a real participant, achievements paid once, the achievement release, phones kept away from the tables, the 10:00 UTC game day through daylight saving, and an expired season. PGlite has a single connection, so "at the same time" there means one call after another: it proves the unique keys and idempotency, not the advisory locks under real parallel load. That needs a test on a Supabase branch.

1. **`session_start(game)`** opens a session for the signed-in account and returns its id. The server stores `started_at` (server time). An earlier open session of the same account is abandoned.
2. **Room games:**
   - The host's phone opens a room session and passes its id through the room (in the game state).
   - Every phone calls `session_join(id)` before the game starts; the server records the account and `joined_at`.
   - A crew entry typed into one phone has no account, so it never joins.
3. **`session_finish(id, report)`** closes it. The report holds the end reached, cards or rounds played, and for rooms the winner. The server checks:
   - the game's `floor`;
   - a session can be finished once;
   - for rooms, the reports of the room's phones.
   It then computes the XP itself, writes one ledger row per session (`unique (owner, source)`), applies the cap, and re-evaluates the achievements.
   - **Room win:** paid once (`win:<session>`) when more than half of the room's eligible accounts report the same winner. The count is against everyone eligible in the lobby, not only the reports so far, so the first two reports can't decide it; the winner and every counted report must be real participants (below), and the lobby needs at least 3 of them.
4. **A real participant** in a room session must be all of these:
   - a distinct signed-in account, counted once even with several seats;
   - in the lobby before the start, and reporting the same finish;
   - **at least 7 days old with at least 5 earlier verified games**.

   The last rule stops a burst of fresh anonymous accounts made for one game. It uses only data the app already has: no e-mail, phone number or other personal data.
5. **Achievements** are evaluated on the server from the session ledger. Each is a row in `achievement_unlocks` with a primary key `(owner, achievement)`, so it pays out **once per account**, even under concurrent requests or retries.

**Known limit:** anonymous accounts are cheap to make. The age and history rule makes a farm of 8 fake accounts cost weeks of verified play on each of them; it does not make it impossible. Stronger options are optional sign-in (Apple / Google) for multiplayer achievements, or Supabase Auth's per-IP limit on new anonymous users (release readiness H9). Both are owner decisions.

## 5. Exclusive season rewards

- **Ownership:** a new entitlement namespace, `season_item:<season>:<reward>`, which `grants()` never covers with Premium. The server's `season_claims` (already unique per level and track) stays the proof; `season_rewards` returns them.
- **Collection:** a separate "Season" shelf in Collection & Studio, grouped by season. Season looks use the existing categories (card backs, tables, dice, …) so the games can use them, but they never appear in the regular shop or Premium list.
- **Expired seasons:** a reward can only be claimed while its season runs (already enforced). Claimed ones stay owned. **Never delete a season row**: claims would cascade away.
- **Assets for the recommended model A** (34 a season), proposed as:
  - **Free, 10:** 7 common and 2 rare. 4 of the commons can be a **season title** or **badge**, which needs no artwork. The other 3 commons are colourways of existing designs (a card back, a table, dice). The 2 rares are new designs: a card back and a Tic Tac Toe board.
  - **Free, legendary (level 40):** an animated card back in the season's theme.
  - **Premium, 24:**
    - 11 common: 4 titles or badges, 7 colourways;
    - 8 rare: new designs across card backs, tables, wheels, quiz designs and race figures;
    - 5 legendary: a themed set, namely a card back, a table and a Party world, all animated, plus a race figure and an animated Number Flip box.

  No artwork exists yet. Each season needs these assets before its row is written.

## 6. Recommendation

**Model A (Balanced), 40 levels.**

- **A regular player** (10 games a week, two nights) finishes the season in its last week with achievements, and stays just short without them. That matches "play consistently over eight weeks".
- **An occasional player** (5 a week) reaches more than half the track, including several free rewards.
- **A heavy player** (20 a week) finishes after about five weeks, and at 40 a week the daily cap still holds them to two weeks or more.
- **Trade-off:** 40 games a week (four nights of ten, roughly 15 hours) finishes in two to three weeks. That is still eight or more game days of real play. If that is too fast, add a weekly cap (for example 4,000 XP) rather than lowering the daily cap, which would cut normal long nights short.
- **Nobody** can finish on games alone in under 10 game days; even with the full achievement release on each of them, it takes more than a week.
- **The reward spacing** (a free reward every 4 levels, a premium one on most even levels) means a reward at least every second level for Premium players and every four for free players. The final Legendary takes the whole season for a regular player.
- **Model B** is the right choice only if most players play once a week or less. Its heavy players finish in 2–4 weeks, and its daily cap (700) already stops a 10-game night.
- **Model C** suits a hardcore audience. Its regular players end around two thirds of the track, and with 39 assets a season it costs the most to make.

## 7. Computed tables

<!-- generated:start -->
### Comparison

|  | A: Balanced | B: Casual-friendly | C: Challenging |
|---|---|---|---|
| Levels | 40 | 30 | 50 |
| Total XP | 9,900 | 7,560 | 15,350 |
| Last level needs | 345 | 339 | 454 |
| Short / medium / long game | 60 / 100 / 150 | 70 / 100 / 130 | 50 / 100 / 170 |
| Win bonus | +25 % | +15 % | +30 % |
| Daily cap | 1,000 | 700 | 1,200 |
| Fastest season | 10 days | 11 days | 13 days |
| Rewards free / premium | 10 / 24 | 10 / 18 | 10 / 29 |
| 5 games a week, with achievements | level 25 of 40 | level 28 of 30 | level 25 of 50 |
| 10 games a week, with achievements | done in week 8 | done in week 5 | level 39 of 50 |
| 20 games a week, with achievements | done in week 5 | done in week 4 | done in week 7 |
| 40 games a week, with achievements | done in week 2 | done in week 2 | done in week 3 |

Simulation assumptions (not measured data): 25 % short, 50 % medium, 25 % long games; 35 % of games in a room, 70 % of those with a winner, won 25 % of the time; every game played to its full length; games spread evenly over the week's game nights (5 a week: 1 night, 10: 2, 20: 3, 40: 4). The achievements a player unlocks follow from the same play (see `statsAfter`). A new account in its first season; later seasons get less achievement XP, because each achievement pays out once per account.

### Model A: Balanced

| Setting | Value |
|---|---|
| Levels | 40 |
| XP to the next level | 150 + 5 × (level − 1): 150 for level 1 … 345 for level 40 |
| Total XP for the season | **9,900** |
| Full XP of a game | short 60 · medium 100 · long 150 · open-ended 80 |
| Completion | only a normal end at the game's minimum length or more earns XP (time factor below) |
| Win bonus | +25 % for a verified room win against at least 2 verified players; +25 % for a solved solitaire |
| Catch-up | none |
| Repeats | from the 7th finish of the same game on one game day: × 0.5 |
| Daily cap (games) | 1,000 XP per game day (≈ 10 normal games) |
| Achievement XP | common 75 · rare 200 · legendary 500; at most 400 a game day reaches the season, the rest waits |
| Expected XP of a normal game | 104.1 |
| Fastest possible season (cap every day) | 10 game days |
| Free track | 10 rewards: 7 common, 2 rare (levels 16, 28), 1 legendary (level 40) |
| Premium track | 24 rewards: 11 common, 8 rare (levels 5, 8, 15, 16, 25, 28, 32, 36), 5 legendary (levels 10, 20, 30, 35, 40) |
| Season assets needed | 34 |

**Worked examples**

| Game | Base | Time factor | Bonus | Other factor | XP |
|---|---|---|---|---|---|
| Short: Speed, room, 4 min, won against 3 verified players | 60 | 1.00 | +25 % | – | **75** |
| Short: Speed, rushed (1 min) | 60 | 0.00 | – | – | **0** |
| Medium: Mäxchen, one phone, 15 min | 100 | 1.00 | – | – | **100** |
| Medium: Mäxchen, one phone, 7 min (cut short but finished) | 100 | 0.75 | – | – | **75** |
| Long: Spellbound, room, 45 min, lost | 150 | 1.00 | – | – | **150** |
| Long: Spellbound, room, 45 min, won | 150 | 1.00 | +25 % | – | **188** |
| Long: Spellbound, left after 30 min | 150 | 0.00 | – | – | **0** |
| Medium: 7th Trash of the same game day | 100 | 1.00 | – | × 0.5 | **50** |

**Eight weeks** (level reached at the end; "done" is the week the last level is reached)

| Player | Without achievements | With achievements | Achievement XP in the season | Share of XP from achievements |
|---|---|---|---|---|
| 5 games a week | level 20 (42 %) | level 25 (56 %) | 1,350 | 24 % |
| 10 games a week | level 35 (84 %) | level 40 (102 %), done in week 8 | 1,750 | 17 % |
| 20 games a week | level 40 (151 %), done in week 6 | level 40 (182 %), done in week 5 | 3,050 | 17 % |
| 40 games a week | level 40 (323 %), done in week 3 | level 40 (366 %), done in week 2 | 4,250 | 12 % |

**Week by week** (level with achievements, level without in brackets)

| Player | W1 | W2 | W3 | W4 | W5 | W6 | W7 | W8 |
|---|---|---|---|---|---|---|---|---|
| 5 games a week | 4 (3) | 9 (6) | 11 (9) | 16 (11) | 19 (14) | 22 (16) | 24 (18) | 25 (20) |
| 10 games a week | 9 (6) | 15 (11) | 21 (16) | 25 (20) | 30 (24) | 34 (28) | 37 (32) | 40 (35) |
| 20 games a week | 15 (10) | 24 (19) | 31 (26) | 39 (32) | 40 (38) | 40 (40) | 40 (40) | 40 (40) |
| 40 games a week | 26 (20) | 40 (34) | 40 (40) | 40 (40) | 40 (40) | 40 (40) | 40 (40) | 40 (40) |

<details><summary>Every level of model A</summary>

| Level | XP for this level | Cumulative XP | Increase |
|---|---|---|---|
| 1 | 150 | 150 | – |
| 2 | 155 | 305 | +5 |
| 3 | 160 | 465 | +5 |
| 4 | 165 | 630 | +5 |
| 5 | 170 | 800 | +5 |
| 6 | 175 | 975 | +5 |
| 7 | 180 | 1,155 | +5 |
| 8 | 185 | 1,340 | +5 |
| 9 | 190 | 1,530 | +5 |
| 10 | 195 | 1,725 | +5 |
| 11 | 200 | 1,925 | +5 |
| 12 | 205 | 2,130 | +5 |
| 13 | 210 | 2,340 | +5 |
| 14 | 215 | 2,555 | +5 |
| 15 | 220 | 2,775 | +5 |
| 16 | 225 | 3,000 | +5 |
| 17 | 230 | 3,230 | +5 |
| 18 | 235 | 3,465 | +5 |
| 19 | 240 | 3,705 | +5 |
| 20 | 245 | 3,950 | +5 |
| 21 | 250 | 4,200 | +5 |
| 22 | 255 | 4,455 | +5 |
| 23 | 260 | 4,715 | +5 |
| 24 | 265 | 4,980 | +5 |
| 25 | 270 | 5,250 | +5 |
| 26 | 275 | 5,525 | +5 |
| 27 | 280 | 5,805 | +5 |
| 28 | 285 | 6,090 | +5 |
| 29 | 290 | 6,380 | +5 |
| 30 | 295 | 6,675 | +5 |
| 31 | 300 | 6,975 | +5 |
| 32 | 305 | 7,280 | +5 |
| 33 | 310 | 7,590 | +5 |
| 34 | 315 | 7,905 | +5 |
| 35 | 320 | 8,225 | +5 |
| 36 | 325 | 8,550 | +5 |
| 37 | 330 | 8,880 | +5 |
| 38 | 335 | 9,215 | +5 |
| 39 | 340 | 9,555 | +5 |
| 40 | 345 | 9,900 | +5 |

</details>

### Model B: Casual-friendly

| Setting | Value |
|---|---|
| Levels | 30 |
| XP to the next level | 165 + 6 × (level − 1): 165 for level 1 … 339 for level 30 |
| Total XP for the season | **7,560** |
| Full XP of a game | short 70 · medium 100 · long 130 · open-ended 90 |
| Completion | only a normal end at the game's minimum length or more earns XP (time factor below) |
| Win bonus | +15 % for a verified room win against at least 2 verified players; +15 % for a solved solitaire |
| Catch-up | the week's first 4 games × 1.5 |
| Repeats | from the 7th finish of the same game on one game day: × 0.5 |
| Daily cap (games) | 700 XP per game day (≈ 7 normal games) |
| Achievement XP | common 75 · rare 200 · legendary 500; at most 300 a game day reaches the season, the rest waits |
| Expected XP of a normal game | 100.9 |
| Fastest possible season (cap every day) | 11 game days |
| Free track | 10 rewards: 7 common, 2 rare (levels 12, 21), 1 legendary (level 30) |
| Premium track | 18 rewards: 8 common, 6 rare (levels 5, 8, 14, 15, 22, 26), 4 legendary (levels 10, 20, 25, 30) |
| Season assets needed | 28 |

**Worked examples**

| Game | Base | Time factor | Bonus | Other factor | XP |
|---|---|---|---|---|---|
| Short: Speed, room, 4 min, won against 3 verified players | 70 | 1.00 | +15 % | – | **81** |
| Short: Speed, rushed (1 min) | 70 | 0.00 | – | – | **0** |
| Medium: Mäxchen, one phone, 15 min | 100 | 1.00 | – | – | **100** |
| Medium: Mäxchen, one phone, 7 min (cut short but finished) | 100 | 0.75 | – | – | **75** |
| Long: Spellbound, room, 45 min, lost | 130 | 1.00 | – | – | **130** |
| Long: Spellbound, room, 45 min, won | 130 | 1.00 | +15 % | – | **150** |
| Long: Spellbound, left after 30 min | 130 | 0.00 | – | – | **0** |
| Medium: 7th Trash of the same game day | 100 | 1.00 | – | × 0.5 | **50** |

**Eight weeks** (level reached at the end; "done" is the week the last level is reached)

| Player | Without achievements | With achievements | Achievement XP in the season | Share of XP from achievements |
|---|---|---|---|---|
| 5 games a week | level 23 (74 %) | level 28 (92 %) | 1,350 | 19 % |
| 10 games a week | level 30 (127 %), done in week 7 | level 30 (151 %), done in week 5 | 1,750 | 15 % |
| 20 games a week | level 30 (202 %), done in week 4 | level 30 (243 %), done in week 4 | 3,050 | 17 % |
| 40 games a week | level 30 (296 %), done in week 3 | level 30 (353 %), done in week 2 | 4,250 | 16 % |

**Week by week** (level with achievements, level without in brackets)

| Player | W1 | W2 | W3 | W4 | W5 | W6 | W7 | W8 |
|---|---|---|---|---|---|---|---|---|
| 5 games a week | 5 (4) | 10 (7) | 13 (10) | 17 (13) | 20 (16) | 23 (19) | 26 (21) | 28 (23) |
| 10 games a week | 9 (6) | 15 (12) | 21 (16) | 25 (21) | 30 (25) | 30 (29) | 30 (30) | 30 (30) |
| 20 games a week | 13 (9) | 22 (17) | 29 (24) | 30 (30) | 30 (30) | 30 (30) | 30 (30) | 30 (30) |
| 40 games a week | 18 (13) | 30 (23) | 30 (30) | 30 (30) | 30 (30) | 30 (30) | 30 (30) | 30 (30) |

<details><summary>Every level of model B</summary>

| Level | XP for this level | Cumulative XP | Increase |
|---|---|---|---|
| 1 | 165 | 165 | – |
| 2 | 171 | 336 | +6 |
| 3 | 177 | 513 | +6 |
| 4 | 183 | 696 | +6 |
| 5 | 189 | 885 | +6 |
| 6 | 195 | 1,080 | +6 |
| 7 | 201 | 1,281 | +6 |
| 8 | 207 | 1,488 | +6 |
| 9 | 213 | 1,701 | +6 |
| 10 | 219 | 1,920 | +6 |
| 11 | 225 | 2,145 | +6 |
| 12 | 231 | 2,376 | +6 |
| 13 | 237 | 2,613 | +6 |
| 14 | 243 | 2,856 | +6 |
| 15 | 249 | 3,105 | +6 |
| 16 | 255 | 3,360 | +6 |
| 17 | 261 | 3,621 | +6 |
| 18 | 267 | 3,888 | +6 |
| 19 | 273 | 4,161 | +6 |
| 20 | 279 | 4,440 | +6 |
| 21 | 285 | 4,725 | +6 |
| 22 | 291 | 5,016 | +6 |
| 23 | 297 | 5,313 | +6 |
| 24 | 303 | 5,616 | +6 |
| 25 | 309 | 5,925 | +6 |
| 26 | 315 | 6,240 | +6 |
| 27 | 321 | 6,561 | +6 |
| 28 | 327 | 6,888 | +6 |
| 29 | 333 | 7,221 | +6 |
| 30 | 339 | 7,560 | +6 |

</details>

### Model C: Challenging

| Setting | Value |
|---|---|
| Levels | 50 |
| XP to the next level | 160 + 6 × (level − 1): 160 for level 1 … 454 for level 50 |
| Total XP for the season | **15,350** |
| Full XP of a game | short 50 · medium 100 · long 170 · open-ended 70 |
| Completion | only a normal end at the game's minimum length or more earns XP (time factor below) |
| Win bonus | +30 % for a verified room win against at least 2 verified players; +30 % for a solved solitaire |
| Catch-up | none |
| Repeats | from the 6th finish of the same game on one game day: × 0.5 |
| Daily cap (games) | 1,200 XP per game day (≈ 11 normal games) |
| Achievement XP | common 100 · rare 250 · legendary 650; at most 500 a game day reaches the season, the rest waits |
| Expected XP of a normal game | 106.9 |
| Fastest possible season (cap every day) | 13 game days |
| Free track | 10 rewards: 7 common, 2 rare (levels 20, 35), 1 legendary (level 50) |
| Premium track | 29 rewards: 14 common, 9 rare (levels 6, 15, 16, 24, 25, 28, 35, 36, 44), 6 legendary (levels 10, 20, 30, 40, 45, 50) |
| Season assets needed | 39 |

**Worked examples**

| Game | Base | Time factor | Bonus | Other factor | XP |
|---|---|---|---|---|---|
| Short: Speed, room, 4 min, won against 3 verified players | 50 | 1.00 | +30 % | – | **65** |
| Short: Speed, rushed (1 min) | 50 | 0.00 | – | – | **0** |
| Medium: Mäxchen, one phone, 15 min | 100 | 1.00 | – | – | **100** |
| Medium: Mäxchen, one phone, 7 min (cut short but finished) | 100 | 0.75 | – | – | **75** |
| Long: Spellbound, room, 45 min, lost | 170 | 1.00 | – | – | **170** |
| Long: Spellbound, room, 45 min, won | 170 | 1.00 | +30 % | – | **221** |
| Long: Spellbound, left after 30 min | 170 | 0.00 | – | – | **0** |
| Medium: 7th Trash of the same game day | 100 | 1.00 | – | × 0.5 | **50** |

**Eight weeks** (level reached at the end; "done" is the week the last level is reached)

| Player | Without achievements | With achievements | Achievement XP in the season | Share of XP from achievements |
|---|---|---|---|---|
| 5 games a week | level 19 (28 %) | level 25 (39 %) | 1,750 | 29 % |
| 10 games a week | level 33 (56 %) | level 39 (70 %) | 2,250 | 21 % |
| 20 games a week | level 50 (100 %), done in week 8 | level 50 (126 %), done in week 7 | 3,900 | 20 % |
| 40 games a week | level 50 (223 %), done in week 4 | level 50 (258 %), done in week 3 | 5,450 | 14 % |

**Week by week** (level with achievements, level without in brackets)

| Player | W1 | W2 | W3 | W4 | W5 | W6 | W7 | W8 |
|---|---|---|---|---|---|---|---|---|
| 5 games a week | 4 (3) | 9 (6) | 11 (8) | 16 (11) | 19 (13) | 22 (15) | 23 (17) | 25 (19) |
| 10 games a week | 9 (6) | 15 (11) | 21 (15) | 25 (19) | 30 (23) | 33 (26) | 36 (30) | 39 (33) |
| 20 games a week | 15 (10) | 24 (18) | 31 (24) | 38 (30) | 44 (36) | 49 (41) | 50 (45) | 50 (50) |
| 40 games a week | 26 (19) | 40 (33) | 50 (44) | 50 (50) | 50 (50) | 50 (50) | 50 (50) | 50 (50) |

<details><summary>Every level of model C</summary>

| Level | XP for this level | Cumulative XP | Increase |
|---|---|---|---|
| 1 | 160 | 160 | – |
| 2 | 166 | 326 | +6 |
| 3 | 172 | 498 | +6 |
| 4 | 178 | 676 | +6 |
| 5 | 184 | 860 | +6 |
| 6 | 190 | 1,050 | +6 |
| 7 | 196 | 1,246 | +6 |
| 8 | 202 | 1,448 | +6 |
| 9 | 208 | 1,656 | +6 |
| 10 | 214 | 1,870 | +6 |
| 11 | 220 | 2,090 | +6 |
| 12 | 226 | 2,316 | +6 |
| 13 | 232 | 2,548 | +6 |
| 14 | 238 | 2,786 | +6 |
| 15 | 244 | 3,030 | +6 |
| 16 | 250 | 3,280 | +6 |
| 17 | 256 | 3,536 | +6 |
| 18 | 262 | 3,798 | +6 |
| 19 | 268 | 4,066 | +6 |
| 20 | 274 | 4,340 | +6 |
| 21 | 280 | 4,620 | +6 |
| 22 | 286 | 4,906 | +6 |
| 23 | 292 | 5,198 | +6 |
| 24 | 298 | 5,496 | +6 |
| 25 | 304 | 5,800 | +6 |
| 26 | 310 | 6,110 | +6 |
| 27 | 316 | 6,426 | +6 |
| 28 | 322 | 6,748 | +6 |
| 29 | 328 | 7,076 | +6 |
| 30 | 334 | 7,410 | +6 |
| 31 | 340 | 7,750 | +6 |
| 32 | 346 | 8,096 | +6 |
| 33 | 352 | 8,448 | +6 |
| 34 | 358 | 8,806 | +6 |
| 35 | 364 | 9,170 | +6 |
| 36 | 370 | 9,540 | +6 |
| 37 | 376 | 9,916 | +6 |
| 38 | 382 | 10,298 | +6 |
| 39 | 388 | 10,686 | +6 |
| 40 | 394 | 11,080 | +6 |
| 41 | 400 | 11,480 | +6 |
| 42 | 406 | 11,886 | +6 |
| 43 | 412 | 12,298 | +6 |
| 44 | 418 | 12,716 | +6 |
| 45 | 424 | 13,140 | +6 |
| 46 | 430 | 13,570 | +6 |
| 47 | 436 | 14,006 | +6 |
| 48 | 442 | 14,448 | +6 |
| 49 | 448 | 14,896 | +6 |
| 50 | 454 | 15,350 | +6 |

</details>

### Farming, by model

Best case for a farmer: Speed, the shortest game, at exactly its full length and with no win bonus, alternating games so the repeat rule never applies.

| Model | XP per game | Games to hit the cap | Real time per day | Fastest season |
|---|---|---|---|---|
| A | 60 | 17 | 68 min | 10 days |
| B | 70 | 10 | 40 min | 11 days |
| C | 50 | 24 | 96 min | 13 days |

### Game lengths

| Game | Length | No XP below | Full XP from | Winner bonus | Normal end |
|---|---|---|---|---|---|
| accordion | short | 2 min | 5 min | solved | no move left, or one pile |
| beat-the-deck | short | 2 min | 5 min | solved | deck played out, or every place closed |
| number-flip | short | 2 min | 5 min | – | every player had a turn in the last round |
| speed | short | 2 min | 4 min | room win | one player has no cards left |
| horse-race | short (est.) | 2 min | 5 min | – | a horse crossed the line |
| rat-screw | medium | 4 min | 10 min | room win | one player holds every card |
| mega-ttt | medium | 3 min | 8 min | – | a board is won or drawn |
| maexchen | medium | 4 min | 10 min | – | one player left |
| schweinerei | medium | 5 min | 12 min | – | a player reached the target |
| trash | medium | 5 min | 12 min | room win | a player filled their row |
| palace | medium | 5 min | 12 min | room win | one player still holds cards |
| hose-runter | medium | 5 min | 12 min | room win | one player left with lives |
| color-clash | medium | 5 min | 12 min | room win | a player played their last card |
| arschloch | medium | 5 min | 12 min | room win | the round ranked everyone |
| bus-driver | medium (est.) | 4 min | 10 min | – | the bus reached the end of the road |
| kings-cup | medium (est.) | 5 min | 12 min | – | the last King was drawn |
| klatschen | medium (est.) | 4 min | 10 min | – | the deck was played out |
| fuck-the-dealer | medium (est.) | 5 min | 12 min | – | the deck was played out |
| princess-treatment | session | 5 min | 15 min | – | no end: at least 15 cards read |
| who-drinks | session | 5 min | 15 min | – | no end: at least 15 cards read |
| ten-but | session | 5 min | 15 min | – | no end: at least 15 cards read |
| pub-quiz | long | 8 min | 15 min | room win | the last question was scored |
| five-thousand | long | 8 min | 20 min | room win | a player reached the target |
| president | long | 8 min | 20 min | room win | the last round ranked everyone |
| vierer | long | 10 min | 25 min | room win | every round of the sequence was played |
| spellbound | long | 10 min | 25 min | room win | the last hand was scored |
| party | long (est.) | 10 min | 25 min | – | a pawn reached the finish |

### Achievement catalog

26 achievements: 10 common, 10 rare, 6 legendary. All of them together are worth 5,750 XP in A, 5,750 XP in B, 7,400 XP in C (once per account, ever). Model A season total for scale: 9,900.

| Id | Name | Rarity | Condition | Real accounts | Kind | Needs | XP (A / B / C) |
|---|---|---|---|---|---|---|---|
| `first-game` (existing) | First round | common | 1 verified game | no | one-time | verified sessions | 75 / 75 / 100 |
| `games-10` (existing) | Getting started | common | 10 verified games | no | cumulative | verified sessions | 75 / 75 / 100 |
| `tried-5` (existing) | Explorer | common | verified games of 5 different games | no | cumulative | verified sessions | 75 / 75 / 100 |
| `night-3` | Proper night | common | 3 verified games on one game day (10:00–10:00 UTC) | no | one-time | verified sessions | 75 / 75 / 100 |
| `categories-3` | Variety | common | verified games in 3 of the 6 categories | no | cumulative | verified sessions | 75 / 75 / 100 |
| `long-5` | In for the long haul | common | 5 verified long games (Pub Quiz, 5000, President, 4er, Spellbound, Party) at full length | no | cumulative | verified sessions | 75 / 75 / 100 |
| `room-first` | Table for two | common | 1 verified room game with at least 1 other verified account | yes | one-time | sessions + room ledger | 75 / 75 / 100 |
| `friend-game` | With friends | common | 1 verified room game with someone on your friend list (friends for at least 1 day) | yes | one-time | sessions + room ledger | 75 / 75 / 100 |
| `win-1` | Winner | common | 1 verified room win against at least 2 other verified accounts | yes | one-time | sessions + room ledger | 75 / 75 / 100 |
| `solved-1` (hidden) | Solved it | common | solve Accordion or Beat the Deck in a verified session | no | one-time | verified sessions | 75 / 75 / 100 |
| `games-50` (existing) | Seasoned | rare | 50 verified games | no | cumulative | verified sessions | 200 / 200 / 250 |
| `games-100` (existing) | Hundred club | rare | 100 verified games | no | cumulative | verified sessions | 200 / 200 / 250 |
| `tried-15` (existing) | Globetrotter | rare | verified games of 15 different games | no | cumulative | verified sessions | 200 / 200 / 250 |
| `nights-10` (existing) | Game night regular | rare | verified games on 10 different game days | no | cumulative | verified sessions | 200 / 200 / 250 |
| `weeks-4` | Every week | rare | 4 calendar weeks (UTC) in a row with at least 3 verified games each | no | cumulative | verified sessions | 200 / 200 / 250 |
| `categories-all` | All-rounder | rare | verified games in all 6 categories | no | cumulative | verified sessions | 200 / 200 / 250 |
| `long-25` | Marathon | rare | 25 verified long games at full length | no | cumulative | verified sessions | 200 / 200 / 250 |
| `wins-10` | Champion | rare | 10 verified room wins, each against at least 2 other verified accounts | yes | cumulative | sessions + room ledger | 200 / 200 / 250 |
| `crew-6` | Big table | rare | 1 verified room game with 6 distinct verified accounts (you included) | yes | one-time | sessions + room ledger | 200 / 200 / 250 |
| `friends-5` | The crew | rare | verified room games with 5 different accounts from your friend list | yes | cumulative | sessions + room ledger | 200 / 200 / 250 |
| `tried-all` (existing) | Completionist | legendary | a verified game of every game that has been in the app for at least 30 days | no | cumulative | verified sessions | 500 / 500 / 650 |
| `games-250` | Lifer | legendary | 250 verified games | no | cumulative | verified sessions | 500 / 500 / 650 |
| `weeks-12` | Twelve weeks | legendary | 12 calendar weeks in a row with at least 3 verified games each (longer than one season) | no | cumulative | verified sessions | 500 / 500 / 650 |
| `big-crew` (existing) | Full house | legendary | 1 verified room game with 8 distinct verified accounts (you included) | yes | one-time | sessions + room ledger | 500 / 500 / 650 |
| `wins-50` | Hall of fame | legendary | 50 verified room wins, each against at least 2 other verified accounts | yes | cumulative | sessions + room ledger | 500 / 500 / 650 |
| `people-25` | Social butterfly | legendary | verified room games with 25 different verified accounts | yes | cumulative | sessions + room ledger | 500 / 500 / 650 |
<!-- generated:end -->

## 8. What needs approval

1. One of the three models, or changes to it.
2. The game-day reset at 10:00 UTC.
3. Verified sessions (part 4): new tables and functions, and a change to every game's end screen to open and close a session. This replaces the current `xp_game`.
4. The participant rule (7 days, 5 verified games), or optional sign-in for multiplayer achievements.
5. The achievement catalog, including the rarity changes:
   - `games-100`, `tried-15` and `nights-10` become Rare;
   - `tried-all` and `big-crew` become Legendary;
   - `big-crew` now needs 8 verified accounts instead of 8 crew names.
6. The exclusive reward namespace and the Season shelf in the Collection.
7. The season asset list (artwork).

The app is not released yet, so changing the existing achievements affects no one's unlocks today.
