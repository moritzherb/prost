# Season Pass economy and achievements

> **Status (2026-12-09): model A approved and implemented on this branch; nothing applied, configured or activated.**
> - **Implemented:** migration `supabase/migrations/20261210000000_verified_sessions.sql` (with its rollback in `supabase/rollbacks/`), the app's session reports, server achievements and the `season_item:` namespace.
> - **Tested locally:** PGlite (`supabase/tests/verifiedSessions.test.ts`, 42 tests) and the unit tests of the app.
> - **Tested Supabase-compatible:** the concurrency harness (`supabase/concurrency/run.sh`, 22 checks) against a local PostgreSQL 16 server with a Supabase-like `auth` schema. Not on a Supabase project or branch.
> - **Not tested:** a real Supabase stack (PostgREST, Supavisor, its own `auth` schema), any phone, simulator or room of real devices.
> - **Proposal only:** models B and C, the soft zone, the 34 season asset slots (names only, no artwork).
> - **Production approval needed:** applying the migration, creating Season 1 with dates, publishing rewards, Auth settings (per-IP limit, CAPTCHA), Apple/Google account linking.
>
> No season row exists anywhere, so no XP is earned anywhere today.
>
> **Pacing, final (2026-12-09):** a season lasts **8 weeks (56 days)**. Level 40 needs 9,480 XP. The **theoretical minimum completion time is 36 days**: the shortest possible time to reach level 40, not the season's length. A very active player may finish around week 5–6, and that is intended; the season still runs to the end of week 8.
>
> The tables in "Computed tables" are generated from `src/progress/proposal/` and checked by `src/progress/proposal/proposal.test.ts`, so they always match the formulas. To regenerate them after a change, run `UPDATE_PROPOSAL=1 npx vitest run src/progress/proposal`.

This document supersedes the XP and level sections of `SEASON_PASS_PROPOSAL.md`, which proposed a flat 100 XP per game and 30 levels.

## 1. Audit before this branch (kept for the record)

The table describes the code **before** the verified sessions migration. Part 6 describes what replaced it.

| Area | What is built | Gap against the brief |
|---|---|---|
| XP | `xp_game(p_event)`: one flat `xp_per_game` per event. The phone sends `game:<its own timestamp>` when an end screen shows (`components/Finished.tsx` → `progress/season.ts`). | The server learns **nothing** about the game: no game id, no length, no winner, no players. The event id comes from the phone's clock, so any script can send 60 made-up events a day. |
| Daily cap | 60 events per rolling 24 h, serialized per user (`20261209000000_hub_hardening.sql`). | It counts events, not XP, and the window rolls; there is no fixed game day. |
| Levels | `seasons.levels`: 1–200 levels, each with a cumulative XP threshold and an optional free and premium reward. | Any curve can be stored; none is chosen. |
| Rewards | `season_claim` checks the level is reached and, for the Premium track, `private.has_entitlement(premium or season_pass:<id>)` on the server. Claims have a primary key `(owner, season, level, track)`, so a claim counts once, even when sent twice at once. Late upgrades work: XP earned before buying counts. After `ends_at` nothing can be claimed. | Rewards are `{"item": "<look id>"}`, which the app adds as `item:<id>`. **Premium already includes every `item:`** (`premium/entitlements.ts`, `grants()`), so season looks are not exclusive. |
| Achievements | 9, free, computed on the phone from its own stats (`progress/achievements.ts`): games finished, games tried, nights, biggest crew. No XP. | All are farmable on the phone. "Full house" counts the **crew list on one phone**: eight typed names unlock it. Nothing is server-side. |
| Room identity | A room member is a random `clientId` per install (`net/profile.ts`), sent by the phone itself. Rooms run over Supabase Realtime broadcast or public MQTT; the database never sees who played. | No server-side proof that a real, distinct account took part in a game. |
| Accounts | Every phone signs in anonymously to Supabase on first cloud use; the social profile (friend code) is optional. | One person can make many anonymous accounts (one per browser or install). |

**Conclusion then:** none of the requirements on dynamic XP, anti-farming or verified multiplayer could be met by that XP path. They needed one new server-side building block, **verified game sessions** (part 6), now implemented.

## 2. Approved decisions (kept)

- A season lasts exactly **8 weeks (56 days)**, however soon a player reaches level 40.
- Two tracks on the same XP: the **Free track** for everyone, and an **additional Premium track**. Premium users get the same Free track, not a better one.
- Premium rewards need a server-verified Premium (or that season's pass), are claimable for levels already reached after upgrading, and never come from the phone's own state.
- **Season rewards are exclusive to their season** and separate from the regular Collection. Premium does not unlock them by itself; they must be earned on the track.
- **Model A** (2026-12-09): 40 levels, 9,480 XP, daily cap 1,000, weekly limit 1,800 on all season XP, achievement release 600 a week. A strict weekly limit, no soft zone.
- **Season weeks** start on the player's own first season game day; the game day resets at 10:00 UTC.
- **Early completion is intentional** (final, 2026-12-09): players who play very often and efficiently progress faster and may reach level 40 around week 5–6. The theoretical minimum completion time is 36 days. Nothing slows them down beyond the caps above: no extra minimum, no lock on level 40, no lower payouts.
- **Pacing expectations** (not guarantees for every player): very active players may finish around week 5–6; about 10 games a week finishes around week 8; less active players have the full 8 weeks.
- **Achievement bank:** separate from game XP, released only in weeks with a verified game, inside the weekly limit, carried over in full, never discarded.
- **Reward tracks:** free rares at levels 16 and 24, legendary at 40; premium track 24 rewards (8 rare, 5 legendary).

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
| Send the same finish twice, replay an old one | the XP ledger has one row per session id; each seat reports once |
| Invent sessions | a session id comes only from the server's `session_open`; the server records the start time |
| Change the phone's clock or time zone | only server time is used; the game day is fixed in UTC |
| Several sessions at once | one open session per account: starting a new one abandons the old (0 XP) |
| Repeat one short game all night | the repeat factor, then the daily cap and the weekly limit |
| Switch phones or reinstall | caps and the ledger belong to the account, not the phone. A new account starts at zero and gets nothing from a farmer's old one. |
| Fake crew members, extra accounts in a room | only distinct verified accounts count, stricter for higher-value achievements (part 4); crew entries never do |
| Play idle in real time with a script | possible within the cap. The caps bound it: reaching level 40 still takes the theoretical minimum completion in the table (36 days or more), the same as a real heavy player. |

**What the phone still reports**, because the server cannot see a game: that the end was reached, how many cards or rounds were played, a solitaire being solved, and who won. The server limits what such a claim is worth:
- only after a real stretch of server time;
- a win only when most players' phones report the same result;
- solved solitaires only a small bonus.

A modified app can still lie about **its own** one-phone game ending. The most it gains is the same XP per hour as honest play, under the same cap. This is the remaining limit; it cannot be closed without running the games on a server.

### 3.3 Pacing: a daily cap, a weekly limit and the achievement bank

The first version of this proposal capped only the day. A deliberately maximal player could then finish model A in about 10 days, which the owner rejected. This version adds a **weekly limit**.

**Three limits, all applied by the server:**

1. **Daily cap on game XP** (1,000 XP in A, about 10 normal games) per **game day**. It keeps one night from being worth a week.
2. **Weekly limit on all season XP**, games and achievements together (1,800 XP in A, about 17 normal games), per **season week**. A player's season weeks are counted from **their own first game day in that season** (the first game or win in the ledger), so a player who starts late gets whole weeks too. This is what sets the pace of a season.
3. **Weekly achievement release.** Achievement XP goes into the account's **bank** first. Each season week, up to 600 XP (A) moves from the bank into the season. It is counted **first** inside the weekly limit, and games fill the rest. It moves only in weeks with at least one verified game, so a bank cannot fill a season for someone who no longer plays.

**Why the achievement XP goes first:** with games first, heavy players filled the weekly limit with games every week and their achievement XP never arrived (banks of 3,000–5,000 XP at the season's end). With achievements first, every simulated player's bank is empty at the end, and the weekly limit still holds.

**Why the daily cap stays:** without it, the whole week's limit could be earned in one night. With it, the 1,800 XP need at least two game days.

**Game day:** **10:00 UTC to 10:00 UTC**, by the server's clock.
- It is one fixed instant for everyone, so daylight saving and time zones change nothing, and the phone's clock is never asked.
- In Europe that is 11:00 or 12:00 local time, so an evening game night that runs past midnight stays one game day.
- *Trade-off:* for players in the Americas the reset falls in the night or early morning. No time suits every time zone.

#### Why nobody can complete the pass in 10 days

- **Any 10 days touch at most 3 of a player's season weeks:** the last day of one, a whole one, and the first 2 days of the next. So 10 days add at most 3 weekly limits, less than a season in every model (A 5,400 of 9,480, B 4,650 of 7,980, C 7,800 of 16,800).
- The exact maximum in any 10 days, trying every start with maximal play every day (achievement release plus the daily cap), is **5,200 XP in A (55 % of the season)**, 53 % in B and 42 % in C. A test checks it for each model.
- **The theoretical minimum completion time** needs as many season weeks as `total ÷ weekly limit`, rounded up: 6 in A and B, 7 in C. Weeks start on the player's first game day, so 6 weeks are 5 × 7 + 1 = **36 days minimum completion in A and B, from any start day**; 43 in C. The season itself still lasts 8 weeks (56 days).
- **One evening** is at most 1,600 XP in A (the daily cap plus a week's release), 17 % of the season.

The 36 days minimum completion assume the farmer from the "Farming" table: plays every day, reaches the daily cap every day with the shortest game, and has a full achievement bank. Normal play is slower.

#### The 30-day figure, and why the minimum completion is 36 days (decided)

An earlier version of the approved table said the fastest completion was 30 days from an arbitrary start day. That figure assumed weeks anchored to the **season's** first day: a player starting on the last day of season week 1 touches 6 weeks in 1 + 4 × 7 + 1 = 30 days. With weeks anchored to **the player's own** first game day (approved) nobody can start on the last day of a week, so the theoretical minimum completion is **36 days from any start**.

- **Decided (2026-12-09):** player-anchored weeks and a 36-day theoretical minimum completion. Day-1 players are unaffected (the same minimum completion either way); late starters cannot finish faster than day-1 players.
- The caps (1,000 / 1,800 / 600), the 9,480 XP total and the 8-week season are unchanged by this.

#### The trade-off of a hard weekly limit

- The regular player (10 games a week) has to finish in week 8. That fixes the season total at about 5 weekly limits.
- So in model A both the 20-a-week and the 40-a-week player reach the weekly limit every week and finish together, in **week 6**. More play past the limit earns nothing more that week.
- **Finishing early is intended.** A player who reaches level 40 in week 5 or 6 keeps every reward and can still claim them; the season stays open until the end of week 8 for everyone else.
- That is the intent: "faster, but still several weeks" for 20 a week, and "substantially faster, not 10 days" for 40 a week. It does not tell 20 and 40 apart.
- **Alternative, not built:** a soft zone above the weekly limit at half XP (for example, 1,800 XP at full rate, then up to 900 more at half). It would let 40 a week finish about a week before 20 a week, at the cost of one more rule to explain and to test. It can be added later without changing anything else here.

### 3.4 The achievement bank across seasons

- Achievement XP is **once per account, ever**. A new account's first season gets the most; later seasons get only new unlocks. New achievements can be added each season so later players still have something to earn.
- The simulations keep achievements at **under a quarter** of a season's XP for the 5- and 10-a-week players (24 % and 17 % in A). Games stay the main source.

**What happens to an unreleased bank at the season's end.** All 26 achievements are worth 5,750 XP in A; 8 weeks release at most 4,800. So a player who unlocks everything in one season can end it with XP in the bank.

| Option | For | Against |
|---|---|---|
| **Expire** at the season's end | Simplest; every season starts equal | Silently throws away XP the player earned. **Rejected** (owner rule). |
| **Full carry-over** into the next season's bank (**recommended**) | Nothing earned is lost; nothing new to explain | A returning player starts the next season with XP waiting |
| **Capped carry-over** (e.g. one season's release, 4,800) | Bounds the bank | The rest is discarded unless converted, so it needs one of the other options as well |
| **Convert** to a profile score, title or currency | Keeps the value visible | No currency exists; a new feature with its own design and abuse questions |

**Approved and implemented: full carry-over.** Hoarding cannot skip a season: carried XP comes out at most 600 a week, inside the same weekly limit, so the theoretical minimum completion stays 36 days whatever the bank holds. A full bank only means fewer games are needed in each week; it does not raise the weekly ceiling.

**How the server does it:** achievement ledger rows belong to the account, not to a season (`season` is null). `private.season_progress(owner, season)` replays every season with rules in start order up to the one asked, releasing at most 600 a week in each, and carries what is left. So nothing is copied and no job has to run at a season's end: the carry-over is the same pure computation as the release, and running it again gives the same result. A game outside any season still counts toward achievements, and their XP waits in the bank for the next season.

## 4. Achievements: audit and verification policy

The catalog (26 achievements, the 9 existing ids kept) is in "Achievement catalog" below, with each achievement's condition, rarity, verification tier, guard, the attacks it was checked against and what stops them, the risk that remains, and what is true in the live app today.

### 4.1 What was wrong, and what changed

- **Before:** all 9 achievements were computed on the phone from its own local stats, so every one could be unlocked by editing local storage; "Full house" (`big-crew`) counted eight names typed into one phone.
- **Now:** `private.evaluate_achievements(owner)` decides all 26 on the server from `private.plays` (verified games), `private.wins` (settled room wins), room seats and friendships. It runs after every finish and settle, and from `public.achievements_mine()`, which the app calls to show them. Each unlock is a row with a primary key and pays its XP once (`ach:<id>` in the ledger). The phone shows only what the server returned; it never unlocks anything itself.
- The **one-phone "solved"** flag stays the phone's word. It is a small bonus and a single Common.

### 4.2 Attacks checked against each achievement

- **Artificial crew:** names typed into one phone. They have no account and never join a session, so they never count.
- **Fake participants:** extra anonymous accounts (one per browser or reinstall) joining a room. Handled by the tiers below.
- **Rushed games:** below the game's minimum length the session earns 0 and counts for nothing; the time comes from the server's clock.
- **Duplicates:** one account counts once per session (seat key), one session pays once (ledger key), one achievement pays once (unlock key).
- **Local state:** the server evaluates achievements from its own ledger, never from the phone's stats.
- **Volume farming:** at most 15 verified games a game day count towards game counts, and long-term achievements need several game days or weeks, so they cannot be packed into one session.

### 4.3 Verification tiers (by risk)

Stricter checks only where the reward and the risk are higher; no e-mail, phone number or ID check anywhere.

| Tier | For | Rule |
|---|---|---|
| Solo | Single-player counts, variety, nights, weeks | The account's own verified sessions only |
| Room | First room game, first win, first friend game | Other distinct accounts in the lobby before the start, each reporting a completed finish no sooner than the minimum length |
| Established | `wins-10`, `crew-6`, `friends-5` | Room, and every counted account is at least 7 days old with 5 earlier verified games |
| Strong | `big-crew`, `wins-50`, `people-25` (the Legendary multiplayer ones) | At least 14 days, 10 earlier verified games on 3 different game days; the unlocking account linked to Sign in with Apple or Google (hybrid, part 5) |

Further per-achievement limits (all in the catalog): a friendship counts only after 24 hours (7 days for `friends-5`); `wins-10` counts at most 3 wins a day per group; `wins-50` needs at least 8 different opponents, with no group giving more than 10; `people-25` counts at most 8 new people a game day; `games-250` needs at least 17 game days.

**What stays possible:** a group of real, established accounts can agree to let one of them win. The limits per group and per day bound what that is worth. It cannot be closed without watching the games themselves.

## 5. Registration for high-value achievements

The app has only anonymous Supabase accounts (`signInAnonymously`, `src/net/cloud.ts`). There is no Apple or Google sign-in and no account linking.

| | (A) Sign-in required for some achievements | (B) Stronger Auth per-IP limits on anonymous accounts | Hybrid (**approved**) |
|---|---|---|---|
| What | Selected achievements need an account linked to Apple or Google | Lower Supabase Auth limit on new anonymous accounts per IP, optional CAPTCHA | Anonymous accounts stay for everything; only the 3 strong-tier Legendary achievements need a linked account; plus (B) as a general brake |
| Cost per fake | One Apple or Google account each: real effort | One new IP each (mobile data, VPN): low | High where it matters, low friction elsewhere |
| Friction | Everyone who wants those achievements must sign in | None for honest players, but a group on one bar Wi-Fi shares an IP and can hit the limit | Only players chasing the top 3 multiplayer achievements |
| Personal data | Provider id; Apple can hide the e-mail | None | Provider id, only for those who link |
| Work | Apple and Google linking (Supabase identity linking), the UI for it; Sign in with Apple is required on iOS when Google sign-in is offered | A dashboard setting | Both, linking only for 3 achievements |

**What is implemented:** the server checks the link itself. `private.linked(account)` is true only for a row in `auth.identities` with provider `apple` or `google`; `email` or `anonymous` do not count. Until it is true, `big-crew`, `wins-50` and `people-25` are not even evaluated, so they stay locked for everyone today. The app shows "Needs an Apple or Google account link" on them.

**Not implemented (dependency):** linking itself (Supabase `linkIdentity`, the Apple and Google provider setup, the UI, and on iOS Sign in with Apple). Nothing fakes or bypasses it.

**Auth settings, for the owner (not changed):**
- *Per-IP limit on anonymous sign-ins:* Supabase Auth → Rate limits. Recommended conservative, for example 30 an hour per IP: a bar on one Wi-Fi still gets a table's phones in, a script gets few accounts. It is the general brake on account farming.
- *CAPTCHA:* Supabase supports hCaptcha and Cloudflare Turnstile for anonymous sign-ins. Turning it on also needs a token in `signInAnonymously({ options: { captchaToken } })`, which the app sends only in a build with a provider set (`docs/CAPTCHA.md`): turning CAPTCHA on before that would break sign-in. Recommended only if the per-IP limit proves too weak.
- *Data:* none of this adds personal data. Linking stores a provider id, only for those who link.

## 6. Verified sessions: security review

Implemented in `supabase/migrations/20261210000000_verified_sessions.sql` (rollback: `supabase/rollbacks/20261210000000_verified_sessions_down.sql`). **Not applied to production** (on staging since 2026-12-21). Tested by `supabase/tests/verifiedSessions.test.ts` (PGlite, 42 tests) and the concurrency harness `supabase/concurrency/run.sh` (6.3).

### 6.1 How it works

1. `session_open(game, room)` opens a session for the signed-in account. One-phone games start at once (server time); an earlier open session of the account is abandoned, and the account leaves any other open seat. At most 100 opens a day (superseded by migration 20270101: no daily session limit).
2. Rooms: every phone calls `session_join(id)` in the lobby; the host calls `session_begin(id)`. After that nobody can join; at most 16 seats.
3. `session_finish(id, completed, winner, solved)` closes the account's seat. The server takes the time from its own clock, checks the game's minimum length (`private.games`, the app's 27 games), writes a verified play (`private.plays`) and, if the session opened in a running season, one ledger row (`game:<session>`) computed from model A's rules (`private.season_rules`) and the repeat rule.
4. A room win is settled once (`private.wins`), when more than half of the lobby's established accounts (at least 3) name the same winner and that winner is a real participant; the win bonus goes to the ledger (`win:<session>`). `session_settle(id)`, callable by any seat 30 minutes after the first report, settles it without the seats that never reported.
5. After each finish and settle the server evaluates the achievements of everyone in the session (`private.evaluate_achievements`).
6. The ledger keeps raw XP. `private.season_progress` applies the daily cap, the weekly limit and the achievement release **when reading**, so the caps never depend on the order or timing of writes.
7. `season_current()` shows the capped XP and the bank; `season_claim` checks the level against the same capped XP.

**A season earns XP only with a rules row** (`private.season_rules`, defaults = model A). A season row without rules earns nothing and cannot be claimed from. Season 1 has neither.

**On the phone** (`src/progress/sessions.ts`): a game opens a session when it starts, and the first game makes this phone's guest if it has none (`docs/PHASE4_ACCOUNTS.md`, "The automatic guest"). A running game's session is never opened again for a new round. The end screen finishes it, and the report is always sent before the next session is opened, because opening one abandons an unfinished one; leaving a game without an end screen reports it as not completed. A finish that fails (offline) is kept and sent again on the next season or reward load; a finish the server no longer knows (`P0002`) is dropped and the player is told. **In a room** the host opens one session, tells the other phones its id, begins it and sends the seats (`src/progress/roomSession.ts`, `useRoomSession.ts`); every phone reports its own finish. The winner is named by a random code per seat, so that no account id travels between phones (`20270108000000_session_seat_codes.sql`, applied nowhere yet). A phone that cannot take a seat reports a one-phone session. Limits: `docs/FEATURE_READINESS.md`, "Known gaps".

### 6.2 Findings

| Threat | Status | How |
|---|---|---|
| Replay, double finish | Closed | One report per seat (`finished_at is null`); unique `(owner, source)` in the ledger; one play per `(owner, session)` |
| Invented sessions | Closed | Ids come only from `session_open`; only seats can report |
| Client XP, timestamps, durations, counts | Closed | `session_finish` takes no XP, time or count; the old `xp_game` is dropped (a call fails with 42883); all times are `now()` on the server |
| "Room" without others | Closed by `20270109000000_room_challenge_participants.sql`, applied on staging, not in production | The challenge counter for rooms asks `private.real_participants` for a second account, as the room achievements do |
| Late join | Closed | `session_join` refuses a started room (55000); counted seats must have joined before the start |
| Overlapping seats (two games at once) | Closed | Opening or joining leaves every other open seat (`leave_open_seats`) |
| Session spam | Changed | The 100 opens a day limit was removed by owner decision (migration 20270101). One open session per account, the minimum length and verified plays remain. |
| False finish (rushed) | Closed | Under the game's minimum length: 0 XP and no verified play |
| Win manipulation | Closed, with a limit | Majority of the established lobby (at least 3), winner must be a real participant, paid once |
| Fake participants | Closed, with a limit | Seats must have joined before the start, have a verified play, and meet the tier (account age and earlier verified games, from `auth.users` and `private.plays`) |
| Achievement conditions from the phone | Closed | Evaluated on the server only; `private` functions are not callable by phones |
| Concurrent payouts | Closed | Unique keys; harness checks 1, 3, 7, 8 |
| Daily cap and weekly limit under concurrency | Closed | Caps applied when reading, nothing to race; the repeat rule is serialized by the account's own lock (harness check 2) |
| Deadlocks | Closed | Each function locks only the caller's own account (`lock_xp`); evaluating other seats writes with `on conflict do nothing` and takes no lock (harness checks 5, 9) |
| Expired season | Closed | A finish after the end pays 0 (the play still counts for achievements); premium-track claims stop at `ends_at` |
| Premium owning season items | Closed | Part 7 |
| Anonymous accounts | Limited | Tiers (4.3) and the hybrid (5) |
| **Collusion** | **Remains** | A group of real, established accounts can agree on a winner or play together to unlock each other's room achievements. Bounded by the per-group and per-day limits (4.3). Cannot be closed without watching the games. |
| **Modified client** | **Remains** | A changed app can claim its own one-phone game ended normally, or "solved". Bounded by the minimum length and the caps: no more XP per hour than honest play, "solved" one Common. A room seat that did not play can also report a completed finish after the minimum length. |
| The last reports of a room at the very same moment | Note | Each transaction may not yet see the other's report and both miss the majority; `session_settle` then pays the win. |
| Cost of `achievements_mine` | Note | No rate limit. Each call evaluates the account's achievements; room counters (the expensive ones) are skipped once their achievements are unlocked. Watch it once room sessions are on; a limit like the one on lookups can be added. |

### 6.3 Concurrency: evidence, not a claim

PGlite has a single connection, so its tests prove keys and idempotency, not locks. The harness `supabase/concurrency/run.sh` runs against a real PostgreSQL server with many connections at once:

- It creates a throwaway database, applies a minimal Supabase-like `auth` schema (`bootstrap.sql`: the API roles, `auth.uid()`, `auth.users`, `auth.identities`) and **every migration**, adds one running season with default (model A) rules, and drops the database at the end. It refuses any host other than a local socket or `localhost`.
- Workers wait on a shared advisory lock held by a gate, then all start at the same moment.

| # | Scenario | Expected | Result (2026-12-09) |
|---|---|---|---|
| 1 | 20 identical finishes of one session | 1 ledger row, 150 XP | Pass |
| 2 | 20 sessions of one account finished at once | ledger 1,950 (repeat rule), counted game XP 1,000 (daily cap) | Pass |
| 3 | 20 awards of one achievement | 1 unlock, 1 row, 1 `true` | Pass |
| 4 | 10 joins into a room with 14 seats | 16 seats, 8 "room full" | Pass |
| 5 | A room of 8 reporting at once | 1 win row to the named winner, 8 game rows, no errors | Pass |
| 6 | 20 opens by one account at once | 1 open session, 1 open seat | Pass |
| 7 | 20 `achievements_mine` and a finish of one account at once | unlocks = achievement ledger rows, `first-game` once, no errors | Pass |
| 8 | 20 claims of one reward at once | 1 claim row, 20 answers with the item | Pass |
| 9 | A room of 8: 8 finishes and 8 `achievements_mine` at once | no errors, `room-first` once per seat | Pass |

All 22 checks passed in three runs in a row on PostgreSQL 16 (local, disposable). The negative control (removing the account lock from `session_finish` makes check 2 fail) was shown on the earlier proposal SQL and not repeated on the migration.

**Supabase-compatible test procedure** (repeatable, free, never against production):
1. `npx vitest run supabase/tests` (PGlite, no server).
2. A disposable PostgreSQL 16: `initdb -D <dir> -A trust -U postgres`, then `pg_ctl -D <dir> -o "-k <dir> -p 54329 -c listen_addresses=" start`.
3. `PGHOST=<dir> PGPORT=54329 PGUSER=postgres supabase/concurrency/run.sh` (exits non-zero on any failed check), then `pg_ctl -D <dir> stop` and delete the directory.
4. Optional, not tried: the same harness against `supabase start` (Docker, `PGHOST=localhost PGPORT=54322 PGUSER=postgres PGPASSWORD=postgres`). It creates its own database there, so the local stack's data is not touched.

**Not covered:** Supabase's own `auth` schema, Supavisor pooling, RLS and grants through PostgREST, and real phones. Next step, needs approval because it is billed: the harness and a smoke test of the app on a Supabase preview branch.

## 7. Exclusive season rewards

### 7.1 The leak, closed

- Season rewards were `{"item": "<id>"}` and the app added them as `item:<id>`, which Premium covers. A Premium user would have owned every season reward without playing. No season or reward existed, so nobody was affected.
- **Fixed:** `season_rewards()` returns `{season, item}`, and the app owns each as `season_item:<season>:<item>` (`src/premium/store.ts`, `setRewards`). Neither `grants()` (phone) nor `private.has_entitlement` (server) covers `season_item:` with Premium, and ids of that shape coming from a native receipt are ignored. Tests: `src/premium/entitlements.test.ts`, `src/premium/store.test.ts`, and "season rewards" in `supabase/tests/verifiedSessions.test.ts`.

### 7.2 Architecture

- **Namespace:** `season_item:<season>:<reward>`, in the `Entitlement` type and its `SHAPE` check. Existing Premium items keep `item:<id>` and behave as before.
- **Separate tracks:** the free and premium tracks share one XP; the premium track additionally needs `premium` or `season_pass:<id>`, checked on the server in `season_claim`.
- **Level first:** every claim, free or premium, needs the level reached by the **capped** season XP (`season_progress`), never raw ledger XP.
- **Retroactive claims:** levels reached before upgrading can be claimed after buying. Levels not reached cannot, with or without Premium. So buying Premium on the last day gives the premium rewards of the levels the player **has reached**, not the whole track.
- **After the season:** premium-track claims stop at `ends_at` (55000), so Premium bought after the end does not reach back. Free rewards that were earned stay claimable.
- **Idempotent claims:** primary key `(owner, season, level, track)` with `on conflict do nothing`; a claim sent twice (or 20 times at once, harness check 8) counts once and answers with the same item.
- **Expired seasons:** claimed rewards stay owned. **Never delete a season row**: its claims would cascade away.
- **Ownership:** only the server's claims prove ownership; the phone's list is a copy, never in a backup.
- **Not built:** season looks in the cosmetics list (`requires: season_item:…`) and a "Season" shelf in Collection & Studio. There is no season artwork yet, so there is nothing to show.

### 7.3 Distribution

Model A's tracks give 34 rewards a season (list below, placeholder names only, no artwork; a documented asset list for review, nothing published). The second free Rare is now at **level 24** (was 28), so the 5-a-week player, who reaches about level 27, gets both free Rares.

## 8. iOS widget and Quick Actions

See `docs/NATIVE_RELEASE_CHECKS.md`. In short: the App Group (`group.<bundle id>`) and the widget's bundle id (`<bundle id>.ExpoWidgetsTarget`) are now set explicitly from one constant in `mobile/app.config.ts`; a fresh prebuild shows the same App Group on the app and the extension, and the plugin writes the extension into the EAS config. iOS builds 4 to 6 compiled and signed both. Nothing was tested on a simulator or an iPhone.

## 9. Recommendation

**Model A (Balanced), 40 levels, with the weekly limit and the achievement release as above.**

| Player | With achievements | Without |
|---|---|---|
| 5 games a week | level 27 of 40: 6 of 10 free and 16 of 24 premium rewards | level 22 |
| 10 games a week | done in week 8 | level 36 (88 %) |
| 20 games a week | done in week 6 | done in week 6 |
| 40 games a week | done in week 6 | done in week 6 |
| Theoretical minimum completion (maximal play every day; the season itself lasts 56 days) | 36 days | 36 days |

- It meets every target: meaningful but incomplete progress at 5, completion at the end at 10, several weeks for 20, much faster than 10 days for 40, and nobody in one evening (at most 17 %) or 10 days (at most 55 %).
- **Approved** on 2026-12-09, with a strict weekly limit (no soft zone). Early completion around week 5–6 for very active players is intended.
- **Model B** fits a mostly once-a-week audience: its 10-a-week player finishes in week 6, not week 8.
- **Model C** suits a hardcore audience: the 10-a-week player ends at level 37 of 50, and it needs 39 assets a season.
- **If 20 and 40 a week should finish at different times,** add the soft zone (3.3).

## 10. Computed tables

<!-- generated:start -->
### Comparison

|  | A: Balanced | B: Casual-friendly | C: Challenging |
|---|---|---|---|
| Levels | 40 | 30 | 50 |
| Total XP | 9,480 | 7,980 | 16,800 |
| Last level needs | 354 | 382 | 532 |
| Short / medium / long game | 60 / 100 / 150 | 70 / 100 / 130 | 50 / 100 / 170 |
| Win bonus | +25 % | +15 % | +30 % |
| Daily cap (games) | 1,000 | 700 | 1,200 |
| Weekly limit (all XP) | 1,800 | 1,550 | 2,600 |
| Achievement XP per week | 600 | 400 | 700 |
| Minimum completion, any start day (season: 8 weeks) | 36 days (week 6) | 36 days (week 6) | 43 days (week 7) |
| Most XP in any 10 days | 55 % | 53 % | 42 % |
| Rewards free / premium | 10 / 24 | 10 / 18 | 10 / 29 |
| 5 games a week: with / without achievements | L27 / L22 | L27 / L23 | L25 / L19 |
| 10 games a week: with / without achievements | week 8 / L36 | week 6 / week 7 | L37 / L32 |
| 20 games a week: with / without achievements | week 6 / week 6 | week 6 / week 6 | week 7 / week 8 |
| 40 games a week: with / without achievements | week 6 / week 6 | week 6 / week 6 | week 7 / week 7 |

Simulation assumptions (not measured data): 25 % short, 50 % medium, 25 % long games; 35 % of games in a room, 70 % of those with a winner, won 25 % of the time; every game played to its full length; games spread evenly over the week's game nights (5 a week: 1 night, 10: 2, 20: 3, 40: 4). The achievements a player unlocks follow from the same play (see `statsAfter`). A new account in its first season; later seasons get less achievement XP, because each achievement pays out once per account.

### Model A: Balanced

| Setting | Value |
|---|---|
| Levels | 40 |
| XP to the next level | 120 + 6 × (level − 1): 120 for level 1 … 354 for level 40 |
| Total XP for the season | **9,480** |
| Full XP of a game | short 60 · medium 100 · long 150 · open-ended 80 |
| Completion | only a normal end at the game's minimum length or more earns XP (time factor below) |
| Win bonus | +25 % for a verified room win against at least 2 verified players; +25 % for a solved solitaire |
| Catch-up | none |
| Repeats | from the 7th finish of the same game on one game day: × 0.5 |
| Daily cap (games) | 1,000 XP per game day (≈ 10 normal games) |
| Weekly limit (games + achievements) | 1,800 XP per season week (≈ 17 normal games); 19 % of the season |
| Achievement XP | common 75 · rare 200 · legendary 500; up to 600 a season week reaches the season first, inside the weekly limit; the rest waits in the bank |
| Expected XP of a normal game | 104.1 |
| Most XP in one game day | 1,600 (17 % of the season) |
| Most XP in any 10 days | 5,200 (55 % of the season): 10 days touch at most 3 season weeks, the last day of one, a whole one and the first 2 days of the next |
| Theoretical minimum completion (the season itself lasts 8 weeks) | 36 days from any start day (the player's own season week 6); from day 1: 36 days; games only: 36 days |
| Free track | 10 rewards: 7 common, 2 rare (levels 16, 24), 1 legendary (level 40) |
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

| Player | Without achievements | With achievements | Achievement XP in the season | Share from achievements | Weeks at the limit | Bank at the end | Rewards reached (free / premium) |
|---|---|---|---|---|---|---|---|
| 5 games a week | level 22 (44 %) | level 27 (58 %) | 1,350 | 24 % | 0 of 8 | 0 | 6 of 10 / 16 of 24 |
| 10 games a week | level 36 (88 %) | level 40 (106 %), done in week 8 | 1,750 | 17 % | 0 of 8 | 0 | 10 of 10 / 24 of 24 |
| 20 games a week | level 40 (152 %), done in week 6 | level 40 (152 %), done in week 6 | 3,050 | 21 % | 8 of 8 | 0 | 10 of 10 / 24 of 24 |
| 40 games a week | level 40 (152 %), done in week 6 | level 40 (152 %), done in week 6 | 4,250 | 30 % | 8 of 8 | 0 | 10 of 10 / 24 of 24 |

**Week by week** (level with achievements, level without in brackets)

| Player | W1 | W2 | W3 | W4 | W5 | W6 | W7 | W8 |
|---|---|---|---|---|---|---|---|---|
| 5 games a week | 5 (4) | 10 (7) | 13 (10) | 17 (13) | 20 (15) | 23 (18) | 25 (20) | 27 (22) |
| 10 games a week | 10 (7) | 16 (13) | 22 (18) | 27 (22) | 32 (26) | 35 (30) | 38 (33) | 40 (36) |
| 20 games a week | 11 (11) | 20 (20) | 27 (27) | 33 (33) | 38 (38) | 40 (40) | 40 (40) | 40 (40) |
| 40 games a week | 11 (11) | 20 (20) | 27 (27) | 33 (33) | 38 (38) | 40 (40) | 40 (40) | 40 (40) |

<details><summary>Every level of model A</summary>

| Level | XP for this level | Cumulative XP | Increase |
|---|---|---|---|
| 1 | 120 | 120 | – |
| 2 | 126 | 246 | +6 |
| 3 | 132 | 378 | +6 |
| 4 | 138 | 516 | +6 |
| 5 | 144 | 660 | +6 |
| 6 | 150 | 810 | +6 |
| 7 | 156 | 966 | +6 |
| 8 | 162 | 1,128 | +6 |
| 9 | 168 | 1,296 | +6 |
| 10 | 174 | 1,470 | +6 |
| 11 | 180 | 1,650 | +6 |
| 12 | 186 | 1,836 | +6 |
| 13 | 192 | 2,028 | +6 |
| 14 | 198 | 2,226 | +6 |
| 15 | 204 | 2,430 | +6 |
| 16 | 210 | 2,640 | +6 |
| 17 | 216 | 2,856 | +6 |
| 18 | 222 | 3,078 | +6 |
| 19 | 228 | 3,306 | +6 |
| 20 | 234 | 3,540 | +6 |
| 21 | 240 | 3,780 | +6 |
| 22 | 246 | 4,026 | +6 |
| 23 | 252 | 4,278 | +6 |
| 24 | 258 | 4,536 | +6 |
| 25 | 264 | 4,800 | +6 |
| 26 | 270 | 5,070 | +6 |
| 27 | 276 | 5,346 | +6 |
| 28 | 282 | 5,628 | +6 |
| 29 | 288 | 5,916 | +6 |
| 30 | 294 | 6,210 | +6 |
| 31 | 300 | 6,510 | +6 |
| 32 | 306 | 6,816 | +6 |
| 33 | 312 | 7,128 | +6 |
| 34 | 318 | 7,446 | +6 |
| 35 | 324 | 7,770 | +6 |
| 36 | 330 | 8,100 | +6 |
| 37 | 336 | 8,436 | +6 |
| 38 | 342 | 8,778 | +6 |
| 39 | 348 | 9,126 | +6 |
| 40 | 354 | 9,480 | +6 |

</details>

### Model B: Casual-friendly

| Setting | Value |
|---|---|
| Levels | 30 |
| XP to the next level | 150 + 8 × (level − 1): 150 for level 1 … 382 for level 30 |
| Total XP for the season | **7,980** |
| Full XP of a game | short 70 · medium 100 · long 130 · open-ended 90 |
| Completion | only a normal end at the game's minimum length or more earns XP (time factor below) |
| Win bonus | +15 % for a verified room win against at least 2 verified players; +15 % for a solved solitaire |
| Catch-up | the week's first 4 games × 1.5 |
| Repeats | from the 7th finish of the same game on one game day: × 0.5 |
| Daily cap (games) | 700 XP per game day (≈ 7 normal games) |
| Weekly limit (games + achievements) | 1,550 XP per season week (≈ 15 normal games); 19 % of the season |
| Achievement XP | common 75 · rare 200 · legendary 500; up to 400 a season week reaches the season first, inside the weekly limit; the rest waits in the bank |
| Expected XP of a normal game | 100.9 |
| Most XP in one game day | 1,100 (14 % of the season) |
| Most XP in any 10 days | 4,200 (53 % of the season): 10 days touch at most 3 season weeks, the last day of one, a whole one and the first 2 days of the next |
| Theoretical minimum completion (the season itself lasts 8 weeks) | 36 days from any start day (the player's own season week 6); from day 1: 36 days; games only: 36 days |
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

| Player | Without achievements | With achievements | Achievement XP in the season | Share from achievements | Weeks at the limit | Bank at the end | Rewards reached (free / premium) |
|---|---|---|---|---|---|---|---|
| 5 games a week | level 23 (70 %) | level 27 (87 %) | 1,350 | 19 % | 0 of 8 | 0 | 9 of 10 / 16 of 18 |
| 10 games a week | level 30 (121 %), done in week 7 | level 30 (141 %), done in week 6 | 1,750 | 16 % | 4 of 8 | 0 | 10 of 10 / 18 of 18 |
| 20 games a week | level 30 (155 %), done in week 6 | level 30 (155 %), done in week 6 | 3,050 | 25 % | 8 of 8 | 0 | 10 of 10 / 18 of 18 |
| 40 games a week | level 30 (155 %), done in week 6 | level 30 (155 %), done in week 6 | 3,200 | 26 % | 8 of 8 | 1,050 | 10 of 10 / 18 of 18 |

**Week by week** (level with achievements, level without in brackets)

| Player | W1 | W2 | W3 | W4 | W5 | W6 | W7 | W8 |
|---|---|---|---|---|---|---|---|---|
| 5 games a week | 5 (4) | 10 (7) | 13 (11) | 17 (13) | 20 (16) | 23 (18) | 25 (21) | 27 (23) |
| 10 games a week | 8 (6) | 15 (12) | 20 (16) | 24 (20) | 29 (24) | 30 (28) | 30 (30) | 30 (30) |
| 20 games a week | 8 (8) | 15 (15) | 20 (20) | 25 (25) | 29 (29) | 30 (30) | 30 (30) | 30 (30) |
| 40 games a week | 8 (8) | 15 (15) | 20 (20) | 25 (25) | 29 (29) | 30 (30) | 30 (30) | 30 (30) |

<details><summary>Every level of model B</summary>

| Level | XP for this level | Cumulative XP | Increase |
|---|---|---|---|
| 1 | 150 | 150 | – |
| 2 | 158 | 308 | +8 |
| 3 | 166 | 474 | +8 |
| 4 | 174 | 648 | +8 |
| 5 | 182 | 830 | +8 |
| 6 | 190 | 1,020 | +8 |
| 7 | 198 | 1,218 | +8 |
| 8 | 206 | 1,424 | +8 |
| 9 | 214 | 1,638 | +8 |
| 10 | 222 | 1,860 | +8 |
| 11 | 230 | 2,090 | +8 |
| 12 | 238 | 2,328 | +8 |
| 13 | 246 | 2,574 | +8 |
| 14 | 254 | 2,828 | +8 |
| 15 | 262 | 3,090 | +8 |
| 16 | 270 | 3,360 | +8 |
| 17 | 278 | 3,638 | +8 |
| 18 | 286 | 3,924 | +8 |
| 19 | 294 | 4,218 | +8 |
| 20 | 302 | 4,520 | +8 |
| 21 | 310 | 4,830 | +8 |
| 22 | 318 | 5,148 | +8 |
| 23 | 326 | 5,474 | +8 |
| 24 | 334 | 5,808 | +8 |
| 25 | 342 | 6,150 | +8 |
| 26 | 350 | 6,500 | +8 |
| 27 | 358 | 6,858 | +8 |
| 28 | 366 | 7,224 | +8 |
| 29 | 374 | 7,598 | +8 |
| 30 | 382 | 7,980 | +8 |

</details>

### Model C: Challenging

| Setting | Value |
|---|---|
| Levels | 50 |
| XP to the next level | 140 + 8 × (level − 1): 140 for level 1 … 532 for level 50 |
| Total XP for the season | **16,800** |
| Full XP of a game | short 50 · medium 100 · long 170 · open-ended 70 |
| Completion | only a normal end at the game's minimum length or more earns XP (time factor below) |
| Win bonus | +30 % for a verified room win against at least 2 verified players; +30 % for a solved solitaire |
| Catch-up | none |
| Repeats | from the 6th finish of the same game on one game day: × 0.5 |
| Daily cap (games) | 1,200 XP per game day (≈ 11 normal games) |
| Weekly limit (games + achievements) | 2,600 XP per season week (≈ 24 normal games); 15 % of the season |
| Achievement XP | common 100 · rare 250 · legendary 650; up to 700 a season week reaches the season first, inside the weekly limit; the rest waits in the bank |
| Expected XP of a normal game | 106.9 |
| Most XP in one game day | 1,900 (11 % of the season) |
| Most XP in any 10 days | 7,100 (42 % of the season): 10 days touch at most 3 season weeks, the last day of one, a whole one and the first 2 days of the next |
| Theoretical minimum completion (the season itself lasts 8 weeks) | 43 days from any start day (the player's own season week 7); from day 1: 43 days; games only: 43 days |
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

| Player | Without achievements | With achievements | Achievement XP in the season | Share from achievements | Weeks at the limit | Bank at the end | Rewards reached (free / premium) |
|---|---|---|---|---|---|---|---|
| 5 games a week | level 19 (25 %) | level 25 (36 %) | 1,750 | 29 % | 0 of 8 | 0 | 5 of 10 / 14 of 29 |
| 10 games a week | level 32 (51 %) | level 37 (64 %) | 2,250 | 21 % | 0 of 8 | 0 | 7 of 10 / 21 of 29 |
| 20 games a week | level 50 (102 %), done in week 8 | level 50 (118 %), done in week 7 | 3,900 | 20 % | 6 of 8 | 0 | 10 of 10 / 29 of 29 |
| 40 games a week | level 50 (124 %), done in week 7 | level 50 (124 %), done in week 7 | 5,450 | 26 % | 8 of 8 | 0 | 10 of 10 / 29 of 29 |

**Week by week** (level with achievements, level without in brackets)

| Player | W1 | W2 | W3 | W4 | W5 | W6 | W7 | W8 |
|---|---|---|---|---|---|---|---|---|
| 5 games a week | 5 (3) | 10 (6) | 12 (9) | 16 (11) | 19 (13) | 22 (16) | 23 (17) | 25 (19) |
| 10 games a week | 10 (6) | 15 (11) | 21 (16) | 25 (19) | 29 (23) | 32 (26) | 35 (29) | 37 (32) |
| 20 games a week | 13 (11) | 22 (19) | 30 (26) | 36 (32) | 42 (37) | 47 (42) | 50 (46) | 50 (50) |
| 40 games a week | 13 (13) | 22 (22) | 30 (30) | 36 (36) | 42 (42) | 47 (47) | 50 (50) | 50 (50) |

<details><summary>Every level of model C</summary>

| Level | XP for this level | Cumulative XP | Increase |
|---|---|---|---|
| 1 | 140 | 140 | – |
| 2 | 148 | 288 | +8 |
| 3 | 156 | 444 | +8 |
| 4 | 164 | 608 | +8 |
| 5 | 172 | 780 | +8 |
| 6 | 180 | 960 | +8 |
| 7 | 188 | 1,148 | +8 |
| 8 | 196 | 1,344 | +8 |
| 9 | 204 | 1,548 | +8 |
| 10 | 212 | 1,760 | +8 |
| 11 | 220 | 1,980 | +8 |
| 12 | 228 | 2,208 | +8 |
| 13 | 236 | 2,444 | +8 |
| 14 | 244 | 2,688 | +8 |
| 15 | 252 | 2,940 | +8 |
| 16 | 260 | 3,200 | +8 |
| 17 | 268 | 3,468 | +8 |
| 18 | 276 | 3,744 | +8 |
| 19 | 284 | 4,028 | +8 |
| 20 | 292 | 4,320 | +8 |
| 21 | 300 | 4,620 | +8 |
| 22 | 308 | 4,928 | +8 |
| 23 | 316 | 5,244 | +8 |
| 24 | 324 | 5,568 | +8 |
| 25 | 332 | 5,900 | +8 |
| 26 | 340 | 6,240 | +8 |
| 27 | 348 | 6,588 | +8 |
| 28 | 356 | 6,944 | +8 |
| 29 | 364 | 7,308 | +8 |
| 30 | 372 | 7,680 | +8 |
| 31 | 380 | 8,060 | +8 |
| 32 | 388 | 8,448 | +8 |
| 33 | 396 | 8,844 | +8 |
| 34 | 404 | 9,248 | +8 |
| 35 | 412 | 9,660 | +8 |
| 36 | 420 | 10,080 | +8 |
| 37 | 428 | 10,508 | +8 |
| 38 | 436 | 10,944 | +8 |
| 39 | 444 | 11,388 | +8 |
| 40 | 452 | 11,840 | +8 |
| 41 | 460 | 12,300 | +8 |
| 42 | 468 | 12,768 | +8 |
| 43 | 476 | 13,244 | +8 |
| 44 | 484 | 13,728 | +8 |
| 45 | 492 | 14,220 | +8 |
| 46 | 500 | 14,720 | +8 |
| 47 | 508 | 15,228 | +8 |
| 48 | 516 | 15,744 | +8 |
| 49 | 524 | 16,268 | +8 |
| 50 | 532 | 16,800 | +8 |

</details>

### Farming, by model

Best case for a farmer: plays every day of the season, reaches the daily cap every day (Speed, the shortest game, at exactly its full length, alternating games so the repeat rule never applies), and has an unlimited achievement bank releasing the full weekly amount. Only the daily cap and the weekly limit stop them. "Any start day" tries every day of the season as the first day. Season weeks start on each player's own first game day, so starting late in a calendar week gains nothing.

| Model | XP per game | Games to hit the daily cap | Real time per day | Minimum completion, from day 1 | Minimum completion, any start day | Minimum completion, no achievement XP |
|---|---|---|---|---|---|---|
| A | 60 | 17 | 68 min | 36 days (week 6) | 36 days | 36 days |
| B | 70 | 10 | 40 min | 36 days (week 6) | 36 days | 36 days |
| C | 50 | 24 | 96 min | 43 days (week 7) | 43 days | 43 days |

### Game lengths

| Game | Length | No XP below | Full XP from | Winner bonus | Normal end |
|---|---|---|---|---|---|
| accordion | short | 2 min | 5 min | solved | no move left, or one pile |
| beat-the-deck | short | 2 min | 5 min | solved | deck played out, or every place closed |
| number-flip | short | 2 min | 5 min | – | every player had a turn in the last round |
| speed | short | 2 min | 4 min | room win | one player has no cards left |
| horse-race | short (est.) | 2 min | 5 min | – | a horse crossed the line |
| spin-bottle | short (est.) | 2 min | 5 min | – | spun a while (it never ends by itself) |
| dice-roulette | short (est.) | 2 min | 5 min | – | rolled a while (it never ends by itself) |
| titanic | short (est.) | 2 min | 5 min | – | the shot glass sank |
| ready-steady-go | short (est.) | 2 min | 5 min | – | rolled a while (no winner: the group ends it) |
| luck-of-the-irish | short (est.) | 2 min | 5 min | – | flipped a while (no winner: the group ends it) |
| sevens-out | medium | 4 min | 10 min | – | a player banked 500 points |
| double-trouble | medium | 5 min | 12 min | – | all 36 squares have a rule |
| war | medium | 4 min | 10 min | – | one player holds every card, or can’t lay down a war |
| pairs | medium | 3 min | 8 min | – | the board is cleared |
| twenty-words | medium | 3 min | 8 min | – | both rounds were played |
| reverse-charades | medium | 5 min | 12 min | – | a team reached 11 points, or the words ran out |
| who-am-i | medium (est.) | 5 min | 12 min | – | everyone knew who they were, or the host showed the names |
| pizza-box | medium | 5 min | 12 min | – | the box is full of circles |
| kings-corner | medium | 5 min | 12 min | room win | one player emptied their hand |
| elevens | medium | 4 min | 10 min | room win | the deck ran out and the last hands were played |
| twenty-one | medium | 5 min | 12 min | room win | a player reached five round wins |
| gin | medium | 4 min | 10 min | room win | a player called Gin |
| six-stack | short (est.) | 2 min | 5 min | room win | one player finished all six piles |
| spoons | medium (est.) | 5 min | 12 min | room win | a player spelled SPOONS, or one player is left |
| kemps | medium (est.) | 5 min | 12 min | room win | a team reached four points |
| rat-screw | medium | 4 min | 10 min | room win | one player holds every card |
| mega-ttt | medium | 3 min | 8 min | – | a board is won or drawn |
| geo-bee | medium (est.) | 3 min | 8 min | – | the last round was revealed, or the game was ended |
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
| quiz-board | long | 8 min | 15 min | room win | the last clue was played, or the quizmaster ended it |
| cross-out | medium (est.) | 3 min | 8 min | room win | someone crossed out their whole grid, or the board ran out |
| five-thousand | long | 8 min | 20 min | room win | a player reached the target |
| president | long | 8 min | 20 min | room win | the last round ranked everyone |
| low-tide | long (est.) | 8 min | 20 min | room win | someone reached 100 points and the fewest points won |
| vierer | long | 10 min | 25 min | room win | every round of the sequence was played |
| spellbound | long | 10 min | 25 min | room win | the last hand was scored |
| party | long (est.) | 10 min | 25 min | – | a pawn reached the finish |

### Season asset checklist (model A)

34 placeholders, none designed yet: 10 free, 24 premium; 18 common, 10 rare, 6 legendary. Each uses a Collection category the app already renders.

| Track | Level | Rarity | Placeholder | Collection category | Purpose |
|---|---|---|---|---|---|
| free | 4 | common | Season dice colour | `dice` | First reward within the first game night: a recolour of the dice in the season palette. |
| free | 8 | common | Season Tic-Tac-Toe marks | `ttt` | Small, often-seen marks in the season palette. |
| free | 12 | common | Season wheel | `wheel` | Spin wheel colours in the season palette. |
| free | 16 | rare | Season card back | `card-back` | First Rare: the season motif on every card game, seen by the whole table. |
| free | 20 | common | Season talk card | `talk-card` | Party card games in the season palette. |
| free | 24 | rare | Season table | `table` | Second Rare, reached by occasional players too: the table surface behind every game. |
| free | 28 | common | Season race track | `race-track` | Horse Race ground in the season theme. |
| free | 32 | common | Season quiz look | `quiz` | Pub Quiz cards in the season palette. |
| free | 36 | common | Season dice box | `box` | Dice box wood or finish in the season theme. |
| free | 40 | legendary | Season emblem card back (free) | `card-back` | The free track's goal: the season's signature card back, only for finishing the season. |
| premium | 2 | common | Season dice colour (premium) | `dice` | An instant first Premium reward in the second colourway. |
| premium | 4 | common | Season TTT marks (premium) | `ttt` | Second colourway of the marks. |
| premium | 5 | rare | Season reveal | `reveal` | An animated card reveal: motion the free track doesn't have. |
| premium | 6 | common | Season wheel (premium) | `wheel` | Second colourway of the wheel. |
| premium | 8 | rare | Season throw figure | `throw` | A new Schweinerei throw figure in the season theme. |
| premium | 10 | legendary | Season party world | `party-world` | First Legendary: the Party board's whole world in the season theme. |
| premium | 12 | common | Season talk card (premium) | `talk-card` | Second colourway of the talk cards. |
| premium | 14 | common | Season race figure | `race-figure` | A Horse Race figure set in the season theme. |
| premium | 15 | rare | Season race show | `race-show` | Horse Race result show with a season animation. |
| premium | 16 | rare | Season card back (premium) | `card-back` | Premium variant of the level-16 card back (foil or animated edge). |
| premium | 18 | common | Season quiz look (premium) | `quiz` | Second colourway of the quiz cards. |
| premium | 20 | legendary | Season fantasy deck | `fantasy` | Spellbound card art in the season theme: a full illustrated set. |
| premium | 22 | common | Season race track (premium) | `race-track` | Second variant of the race ground. |
| premium | 24 | common | Season dice box (premium) | `box` | Second finish for the dice box. |
| premium | 25 | rare | Season wheel sound | `wheel` | Wheel with its own sound and slow-down. |
| premium | 26 | common | Season table (premium colour) | `table` | A second table colour. |
| premium | 28 | rare | Season table (premium) | `table` | Premium variant of the level-28 table (texture or light). |
| premium | 30 | legendary | Season dice set | `dice` | Dice with a special material and roll effect. |
| premium | 32 | rare | Season throw figure II | `throw` | A second throw figure. |
| premium | 34 | common | Season TTT board | `ttt` | Board style for Mega Tic-Tac-Toe. |
| premium | 35 | legendary | Season reveal II | `reveal` | The season's signature reveal animation. |
| premium | 36 | rare | Season race figures II | `race-figure` | A second figure set. |
| premium | 38 | common | Season talk card III | `talk-card` | Third colourway, for the last stretch. |
| premium | 40 | legendary | Season emblem set (premium) | `card-back` | The Premium goal: the emblem card back in its animated, premium-only version. |

### Verification tiers

| Tier | Rule | Achievements |
|---|---|---|
| Solo session | Only this account's own verified sessions (server clock, the game's minimum length, a normal end). No other accounts. | `first-game`, `games-10`, `tried-5`, `night-3`, `categories-3`, `long-5`, `solved-1`, `games-50`, `games-100`, `tried-15`, `nights-10`, `weeks-4`, `categories-all`, `long-25`, `tried-all`, `games-250`, `games-500`, `games-1000`, `games-10000`, `weeks-12`, `verified-account` |
| Room, basic | Other distinct signed-in accounts in the same room session: in the lobby before the start, each reporting a completed finish no sooner than the game's minimum length. Crew names typed into one phone never count; one account counts once. | `room-first`, `friend-game`, `win-1` |
| Room, established accounts | Room, basic, and every counted other account is at least 7 days old with at least 5 earlier verified games. | `wins-10`, `crew-6`, `friends-5` |
| Room, strong | Room, basic, and every counted other account is at least 14 days old with at least 10 earlier verified games on at least 3 different game days; the unlocking account is linked to Sign in with Apple or Google (hybrid option, owner decision). | `big-crew`, `wins-50`, `people-25` |

### Achievement catalog

30 achievements: 11 common, 10 rare, 9 legendary. All of them together are worth 7,250 XP in A, 7,250 XP in B, 9,350 XP in C (once per account, ever). Model A season total for scale: 9,480.

| Id | Name | Rarity | Condition | Multiplayer | Tier | Guard | Attacks and what stops them | Risk left | Status | XP (A / B / C) |
|---|---|---|---|---|---|---|---|---|---|---|
| `first-game` (existing) | First round | common | 1 verified game (one-time) | no | Solo session | Once per account. | rushed or skipped games (no XP, no count under the game's minimum length); edited phone storage (the server counts, not the phone) | low | Server-evaluated from verified plays; was local before (now shown only once the server unlocks it). Tested locally (PGlite). | 75 / 75 / 100 |
| `games-10` (existing) | Getting started | common | 10 verified games (cumulative) | no | Solo session | Every verified game counts, with no daily limit (owner decision); the session checks decide what is a verified game. | rushed or skipped games (no XP, no count under the game's minimum length); repeated or replayed reports (one ledger row per session); edited phone storage (the server counts, not the phone) | low | Server-evaluated from verified plays; was local before (now shown only once the server unlocks it). Tested locally (PGlite). | 75 / 75 / 100 |
| `tried-5` (existing) | Explorer | common | verified games of 5 different games (cumulative) | no | Solo session | Each game counts once. | rushed or skipped games (no XP, no count under the game's minimum length); edited phone storage (the server counts, not the phone) | low | Server-evaluated from verified plays; was local before (now shown only once the server unlocks it). Tested locally (PGlite). | 75 / 75 / 100 |
| `night-3` | Proper night | common | 3 verified games on one game day (10:00–10:00 UTC) (one-time) | no | Solo session | Sessions may not overlap: opening or joining a session ends the account's open one. | overlapping sessions (one open seat per account); rushed or skipped games (no XP, no count under the game's minimum length) | low | Server-evaluated from verified plays. Tested locally (PGlite). | 75 / 75 / 100 |
| `categories-3` | Variety | common | verified games in 3 of the 6 categories (cumulative) | no | Solo session | Category from the server's game list. | rushed or skipped games (no XP, no count under the game's minimum length) | low | Server-evaluated from verified plays. Tested locally (PGlite). | 75 / 75 / 100 |
| `long-5` | In for the long haul | common | 5 verified long games (Pub Quiz, 5000, President, 4er, Spellbound, Party) at full length (cumulative) | no | Solo session | Full length only (time factor 1). | leaving a game open (counted only at full length, and the phone still reports the end); rushed or skipped games (no XP, no count under the game's minimum length) | low | Server-evaluated from verified plays. Tested locally (PGlite). | 75 / 75 / 100 |
| `room-first` | Table for two | common | 1 verified room game with at least 1 other account (tier: room, basic) (one-time) | yes | Room, basic | Once per account; worth a Common only. | a second phone with a fresh account: possible, and accepted for a one-time Common; typed-in crew never counts | medium | Server-evaluated from room seats and plays. Tested locally (PGlite); the app does not open room sessions yet (blocked on the real-device room test). | 75 / 75 / 100 |
| `friend-game` | With friends | common | 1 verified room game with an account that was on your friend list for at least 24 hours before the start (one-time) | yes | Room, basic | Friendship (accepted by both) older than 24 hours at the start. | befriending one's own second account: costs a second phone and a day; accepted for a Common | medium | Server-evaluated from room seats and plays. Tested locally (PGlite); the app does not open room sessions yet (blocked on the real-device room test). | 75 / 75 / 100 |
| `win-1` | Winner | common | 1 verified room win against at least 2 other accounts; the winner named by more than half of the room's accounts (one-time) | yes | Room, basic | Majority of the whole lobby, counted on the server. | three phones with fresh accounts naming one winner: possible, one-time Common; the repeatable win XP bonus uses the stronger "established" tier | medium | Server-evaluated from room seats and plays. Tested locally (PGlite); the app does not open room sessions yet (blocked on the real-device room test). Stricter than proposed: a win is settled only by a majority of established accounts. | 75 / 75 / 100 |
| `solved-1` (hidden) | Solved it | common | solve Accordion or Beat the Deck in a verified session at least 2 minutes long (one-time) | no | Solo session | "Solved" is reported by the phone, so the reward stays a Common. A server-dealt deck with the moves sent back would make it checkable (new infrastructure). | a changed app reporting "solved": not detectable; limited by the session minimum and a single Common | medium | Server-evaluated from verified plays. Tested locally (PGlite). "Solved" stays the phone's word. | 75 / 75 / 100 |
| `games-50` (existing) | Seasoned | rare | 50 verified games (cumulative) | no | Solo session | Every verified game counts, with no daily limit (owner decision); the session checks decide what is a verified game. | back-to-back shortest games (at least 2 minutes each); rushed or skipped games (no XP, no count under the game's minimum length); repeated or replayed reports (one ledger row per session) | low | Server-evaluated from verified plays; was local before (now shown only once the server unlocks it). Tested locally (PGlite). | 200 / 200 / 250 |
| `games-100` (existing) | Hundred club | rare | 100 verified games (cumulative) | no | Solo session | Every verified game counts, with no daily limit (owner decision); the session checks decide what is a verified game. | back-to-back shortest games (at least 2 minutes each); repeated or replayed reports (one ledger row per session) | low | Server-evaluated from verified plays; was local before (now shown only once the server unlocks it). Tested locally (PGlite). | 200 / 200 / 250 |
| `tried-15` (existing) | Globetrotter | rare | verified games of 15 different games (cumulative) | no | Solo session | Each game counts once, at its own minimum length. | rushed or skipped games (no XP, no count under the game's minimum length) | low | Server-evaluated from verified plays; was local before (now shown only once the server unlocks it). Tested locally (PGlite). | 200 / 200 / 250 |
| `nights-10` (existing) | Game night regular | rare | verified games on 10 different game days (cumulative) | no | Solo session | Game days from the server clock; cannot be sped up. | changing the phone clock (the server clock is used) | low | Server-evaluated from verified plays; was local before (now shown only once the server unlocks it). Tested locally (PGlite). | 200 / 200 / 250 |
| `weeks-4` | Every week | rare | 4 calendar weeks (UTC) in a row with at least 3 verified games each (cumulative) | no | Solo session | Weekly, not daily: no pressure to play every day. Cannot be sped up. | phone clock (server clock is used) | low | Server-evaluated from verified plays. Tested locally (PGlite). | 200 / 200 / 250 |
| `categories-all` | All-rounder | rare | verified games in all 6 categories (cumulative) | no | Solo session | Category from the server's game list. | rushed or skipped games (no XP, no count under the game's minimum length) | low | Server-evaluated from verified plays. Tested locally (PGlite). | 200 / 200 / 250 |
| `long-25` | Marathon | rare | 25 verified long games at full length (cumulative) | no | Solo session | Full length only; at least 6 hours of real time. | leaving a long game open without playing (the end is still reported by the phone): a known limit of one-phone games | medium | Server-evaluated from verified plays. Tested locally (PGlite). | 200 / 200 / 250 |
| `wins-10` | Champion | rare | 10 verified room wins, each against at least 2 other established accounts, named by the room's majority (cumulative) | yes | Room, established accounts | At most 3 counted wins a game day against the same group of accounts. | friends taking turns to let one win (real people: accepted); alternate accounts (each needs 7 days and 5 verified games) | medium | Server-evaluated from room seats and plays. Tested locally (PGlite); the app does not open room sessions yet (blocked on the real-device room test). | 200 / 200 / 250 |
| `crew-6` | Big table | rare | 1 verified room game with 6 distinct accounts (you included), the 5 others established (one-time) | yes | Room, established accounts | All six in the lobby before the start; all six report a completed finish. | typed-in crew (never counts); one account in two seats (counts once); five alternate accounts (5 phones, each 7 days and 5 games) | medium | Server-evaluated from room seats and plays. Tested locally (PGlite); the app does not open room sessions yet (blocked on the real-device room test). | 200 / 200 / 250 |
| `friends-5` | The crew | rare | verified room games with 5 different established accounts from your friend list, each friendship older than 7 days at the game's start (cumulative) | yes | Room, established accounts | Friendships older than 7 days at the start. | befriending one's own alternate accounts: 5 phones, each established, plus a week | medium | Server-evaluated from room seats and plays. Tested locally (PGlite); the app does not open room sessions yet (blocked on the real-device room test). | 200 / 200 / 250 |
| `tried-all` (existing) | Completionist | legendary | a verified full-length game of every game that has been in the app for at least 30 days (cumulative) | no | Solo session | Full length only. | leaving games open (full length still needs a normal end); rushed or skipped games (no XP, no count under the game's minimum length) | low | Server-evaluated from verified plays; was local before (now shown only once the server unlocks it). Tested locally (PGlite). | 500 / 500 / 650 |
| `games-250` | Lifer | legendary | 250 verified games (cumulative) | no | Solo session | Every verified game counts, with no daily limit (owner decision); the session checks decide what is a verified game. At least 17 game days. | back-to-back shortest games: slowed to 17 game days at least, and XP stays under the daily cap and weekly limit | low | Server-evaluated from verified plays. Tested locally (PGlite). | 500 / 500 / 650 |
| `games-500` | Regular | legendary | 500 verified games (cumulative) | no | Solo session | Every verified game counts, with no daily limit (owner decision); the session checks decide what is a verified game. | back-to-back shortest games: at least 2 minutes each, so about 17 hours of play | low | Server-evaluated from verified plays. Tested locally (PGlite). 500 XP and the title Regular Player (owner decision). | 500 / 500 / 650 |
| `games-1000` | Veteran | legendary | 1,000 verified games (cumulative) | no | Solo session | Every verified game counts, with no daily limit (owner decision); the session checks decide what is a verified game. | back-to-back shortest games: at least 2 minutes each, so about 34 hours of play | low | Server-evaluated from verified plays. Tested locally (PGlite). 500 XP and the title Veteran (owner decision). | 500 / 500 / 650 |
| `games-10000` | Ten thousand | legendary | 10,000 verified games (cumulative) | no | Solo session | Every verified game counts, with no daily limit (owner decision); the session checks decide what is a verified game. | back-to-back shortest games: at least 2 minutes each, so about 340 hours of play | low | Server-evaluated from verified plays. Tested locally (PGlite). 500 XP, the title Living legend and the Diamond app icon (owner decision). | 500 / 500 / 650 |
| `weeks-12` | Twelve weeks | legendary | 12 calendar weeks in a row with at least 3 verified games each (longer than one season) (cumulative) | no | Solo session | Cannot be done inside one season or sped up. | none beyond three short verified games a week | low | Server-evaluated from verified plays. Tested locally (PGlite). | 500 / 500 / 650 |
| `big-crew` (existing) | Full house | legendary | 1 verified room game with 8 distinct accounts (you included), the 7 others strong (14 days, 10 games on 3 game days) (one-time) | yes | Room, strong | All eight in the lobby before the start and reporting a completed finish at full length; unlocking account linked to Apple or Google. | typed-in crew (the old local version counted it; the server never does); 7 alternate accounts (7 phones, each 14 days and 10 games on 3 days) | medium | Server-evaluated, but locked for everyone: needs an Apple or Google link, which the app cannot make yet. Tested locally (PGlite). | 500 / 500 / 650 |
| `wins-50` | Hall of fame | legendary | 50 verified room wins against strong accounts, at most 3 a game day against the same group, against at least 8 different opponents, no group giving more than 10 (cumulative) | yes | Room, strong | Spread over opponents and days; unlocking account linked to Apple or Google. | a small ring of accounts trading wins: capped per group and per day, needs 8 different strong opponents | medium | Server-evaluated, but locked for everyone: needs an Apple or Google link, which the app cannot make yet. Tested locally (PGlite). | 500 / 500 / 650 |
| `people-25` | Social butterfly | legendary | verified room games with 25 different strong accounts, at most 8 new ones counted a game day (cumulative) | yes | Room, strong | Strong accounts only; at most 8 new people a game day; unlocking account linked to Apple or Google. | a farm of 25 accounts: each needs 14 days and 10 games on 3 days: the highest-effort attack in the catalog; anonymous sign-ups are the weak point (see the registration decision) | high | Server-evaluated, but locked for everyone: needs an Apple or Google link, which the app cannot make yet. Tested locally (PGlite). | 500 / 500 / 650 |
| `verified-account` | All Set! | common | a permanent account signed in with Apple or Google, or with a confirmed email address (any provider) (one-time) | no | Solo session | The server reads the account itself; once per account; Dice Coins go to permanent accounts only, so a merge cannot pay twice. | one reward per new verified account: each needs its own email address or Apple or Google account | low | Server-evaluated from verified plays. Tested locally (PGlite). Pays 100 Dice Coins, no XP, title Verified (owner decision). | none |
<!-- generated:end -->

## 11. Decided, open, and production steps

**Decided (2026-12-09):** model A; an 8-week (56-day) season with a 36-day theoretical minimum completion and intentional early completion; the strict weekly limit and 600-a-week release; the 10:00 UTC game day; player-anchored weeks; full carry-over; verified sessions; the verification tiers; the hybrid registration; the catalog with its rarity changes; the `season_item:` namespace; free rares at 16 and 24.

**Open, for the owner:**
1. Apple and Google account linking (needed for the three strong-tier achievements, which stay locked until then).
2. The Auth per-IP limit for anonymous sign-ins, and CAPTCHA (part 5).
3. ~~When the app may open room sessions.~~ In the app since 2026-12-22, by the owner's order for Step 1. The test on real phones is still to come.
4. The season artwork (34 slots) and the Season shelf.

**Production steps (none done, each needs approval):** apply the migration to a preview branch and run the harness there (billed); apply it to production; create Season 1 with dates exactly 56 days apart (`ends_at = starts_at + 56 days`; the database does not enforce the length), levels and rewards plus its `private.season_rules` row; publish rewards.

The app is not released yet, so changing the existing achievements affects no one's unlocks today.
