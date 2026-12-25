# Phase 5: progression, Season Pass, Dice Coins, shop, rewarded ads

Branch `claude/phase5-economy`, started from `claude/phase4-accounts` at d62f1d1. Requirements P5-A to P5-I and P6-C in `docs/REQUIREMENTS.md`. This file is the architecture and economy audit (batch 5.0) and the record of each batch after it.

The owner's decisions E1 to E15 came after batch 5.9 and are built on the follow-up branch `claude/phase5-corrections` (from `claude/phase5-economy` at 3cadbd1). The section "Final owner decisions" below is the latest; "Corrections" describes the step before it. Where a batch record further down describes an earlier design (ad limits, cooldowns, the next-game multiplier, the standalone coins ad, a daily coin cap, the old shop categories and product ids, sandbox coins, refunds that changed nothing), it is marked as replaced.

Nothing in this phase is in production, configured in RevenueCat or AdMob, or built with EAS. The production database still has only `public.boards` and `public.backups` and an empty migration history (read-only check, 2026-12-22). The server code below runs on the staging project since 2026-12-21 (`docs/STAGING_SETUP.md`). Going to production: `docs/PRODUCTION_MIGRATION_PLAN.md`.

## Everything in the Store for Dice (migration 20270112)

The owner's wish of 25 December 2026: everything in the Store can be bought with Dice, not only with Premium; some looks are had for Dice only; a game's Premium modes can be bought with Dice too, and are expensive. `supabase/migrations/20270112000000_store_goods.sql`, rollback `supabase/rollbacks/20270112000000_store_goods_down.sql`. Applied to `prost-hub-staging` on 2026-12-25 with the owner's approval, prices included (`docs/STAGING_SETUP.md`, "Sixth round"); **not applied to production**. What is marked as proposed below still needs the owner's word before that. Without it a server sells nothing: the Store shows no price in Dice, and the looks for Dice only don't show at all.

| Goods | Category | Dice | Price |
| --- | --- | --- | --- |
| Card backs | `card_back` | 300 | approved (E8) |
| Dice, throw characters, wheels, quiz designs, card reveals, race figures, commentators | `look` | 500 | **proposed**: no approved category fits |
| Tables | `table_theme` | 700 | approved (E8) |
| Card designs, fantasy cards | `card_collection` | 800 | approved (E8) |
| Boxes, Tic Tac Toe boards, Party worlds, race tracks | `board_theme` | 1,000 | approved (E8) |
| A game with one Premium mode or setting (3 games) | `pack_small` | 1,000 | approved for packs (E8), the use for modes is proposed |
| With two (13 games) | `pack_standard` | 2,000 | the same |
| With three or more (12 games) | `pack_large` | 3,000 | the same |

- For Dice only, one of every kind (proposed): Night sky, Paper, Elemental, Drop, Midnight dice, Cherry, Frogs, Midnight table, Dark board, Sunset, Retro, Candy, Cats, Dog park, Arcade. Premium has the other 34. The split is the app's (`dice()` in `src/premium/cosmetics.ts`).
- Modes are sold per game, all at once (`modes.<game>`), and kept without Premium (`unlocked` in `src/premium/catalog.ts`). Sharing a challenge or a deck of that game by code comes with them (`share_content`). Sharing Party boards, the leaderboard, the Season Pass and the features outside a game stay Premium.
- Bought in the Store, or for the modes also right in the Premium sheet a game opens.
- What was bought is asked for at every start. Started without a connection, it is locked until there is one: the list is not kept on the phone, so that nobody can write it there themselves. Open question for the owner.

## Collecting a game's reward (migration 20270107)

Branch `claude/dice-rewards`. `supabase/migrations/20270107000000_reward_claims.sql`, rollback `supabase/rollbacks/20270107000000_reward_claims_down.sql`. Applied to `prost-hub-staging` on 2026-12-22 and verified there (`docs/STAGING_SETUP.md`); not applied to production. Where a text below says that a game's coins are paid when it finishes, or that the ad is offered on the end screen, this section replaces it. Amounts, odds and limits are unchanged.

### Why the database had to change

Until now `coins_for_play` paid the ledger the moment the server took a finish. A Collect button would have collected nothing, and the ad could only add to a payment already made. The reward now waits on the server until one of two things pays it.

### What it does

1. A finished game puts its reward aside in `private.game_rewards` (owner and session are the key: one reward per player and game). The amount and the first-game-of-the-day bonus are fixed then. Nothing is in the wallet yet, and phones cannot read or write the table.
2. The home screen asks `public.rewards_waiting()` and opens the panel (`src/economy/Rewards.tsx`, `RewardPanel.tsx`) when something waits: after leaving a game, after a finish that got through late, once the connection is back, and at every start.
3. **Collect** calls `public.rewards_collect(p_sessions)`. It pays the waiting ones among them (`play:` and `day:` ledger rows as before), deletes them and answers with what it paid and the balance. A reward already gone adds nothing, so repeating the call is safe. One tap collects and closes the panel; nothing else closes it (no swipe, no tap outside, no back button), except **Not now** once collecting failed or got no answer for 10 seconds.
4. **Watch ad** calls `public.ad_ticket(p_session)`: the server spins (x2 50 %, x3 30 %, x5 20 %, no x1) and stores the result before any ad. The wheel turns to it, then the store app plays the ad with that ticket. Asking again gives the same ticket and result, also after a restart. The reward keeps waiting all that time.
5. AdMob's signed callback reaches `public.ad_reward` through `admob-ssv` as before. It pays the reward and `wheel:<ticket>` = base x (multiplier - 1) in one transaction, so 10 with x3 is 30 in total. The day bonus is paid with it and never multiplied.

Collect and the callback both take the player's wallet lock first, and whoever finds the reward still waiting pays it. A callback after Collect is recorded on the ticket as `collected` and pays nothing. A callback after the ticket ran out is recorded as `expired`, and the reward can still be collected. A closed, skipped, failed or unconfirmed ad changes nothing on the server.

One ad belongs to one finished game. If several wait, Collect takes them all, and the ad multiplies the newest one only; the others stay.

Merging a guest into an account pays both sides' waiting rewards to the account; deleting an account deletes them. The cleanup of abandoned guests treats a waiting reward as progress and keeps the guest.

### Putting it live, and back

- Order: migration first, then the app that has the panel, close together. An app without the panel keeps counting games on the new server, but its players cannot collect until they update: the rewards wait. The new app on a server without the migration shows no panel, and that server still pays at the finish.
- Before the store release: an older store build that players already have would earn rewards it cannot collect. None is published today.
- Back: run the rollback as described in `docs/STAGING_SETUP.md`, "Running the reward claims rollback". In one transaction, which the file opens and commits itself, it locks the games, wallets, ledger, ad tickets and waiting rewards, pays every waiting reward to its owner as new ledger rows dated when the game ended, and restores the earlier functions. Earlier ledger rows are not touched. It refuses while a newer migration is on record, gives up after 10 s if the tables are busy, and undoes everything if a step takes longer than 5 s. The row in the migration history stays until it is removed by hand.
- Rewarded ads stay off (`ad_rules.enabled` false). Until they are switched on, the panel shows Collect only.

### Tests (local, and what each kind proves)

- Database rules in PGlite, `supabase/tests/rewardClaims.test.ts`: paid once by either way, totals for x2, x3 and x5, 20,000 spins without x1, expired and repeated callbacks, merge, deletion, rollback and applying it again.
- Races on a real local PostgreSQL 16, `supabase/concurrency/run.sh`, scenarios 29 to 32: 20 collects at once pay once; collecting against the callback on 12 rewards gives 12 payments; merge, collect and callback at once; six games at once give one day bonus. Scenarios 33 to 39 are the rollback of this migration, run as an owner without superuser rights: with six calls still open (finish, collect, confirmation, merge, deletion, purchase), with the same six waiting for its locks, under 40 calls three times, against busy tables, failing after the payment, with a newer migration on record, and with 20,000 rewards waiting. Each step waits until the database shows the overlap; every game is paid once, every ad ticket pays exactly its multiplier, and the schema is the one from before the migration.
- Unit tests: `src/components/Dice.test.tsx`, `src/economy/ads.test.ts`, `src/hub/Coins.test.tsx`.
- Not proven by any of these: a real AdMob callback, the store app on a phone or simulator, and the migration on hosted Supabase.

### How amounts look

The green die from the app icon (`src/components/AppDie.tsx`) is the currency's sign. Every amount in the app is `<Dice n={…} />` (`src/components/Dice.tsx`): the number, then the die, sized in em by the stylesheet (compact, normal, large). `<Die />` is the sign alone, `fill()` puts either into a translated sentence. Screen readers hear "10 Dice". Names in the database, the ledger and the code stay as they are.

## Final owner decisions (migration 20270101)

Branch `claude/phase5-corrections`. `supabase/migrations/20270101000000_owner_decisions.sql`, with a guarded rollback (`supabase/rollbacks/20270101000000_owner_decisions_down.sql`), not applied to production (on staging since 2026-12-21). These decisions override everything earlier in this file. Where "Corrections" or a batch record below says something else (x1 on the wheel, 40/30/20/10 odds, no standalone ad, challenge periods by game day, provisional achievement rewards, the 100 sessions a day limit), that text is superseded.

### Two rewarded-ad systems

| | Post-game Wheel of Luck | Standalone "Watch an ad for coins" |
| --- | --- | --- |
| Where | The reward panel on the home screen after a finished game, store app only (20270107; the end screen before) | The shop, store app only |
| Who | Every player, guests included | Verified accounts only: a permanent account signed in with Apple or Google, or with a confirmed email address (`private.verified`, the same test as the All Set! achievement; owner decision, `20270103000000_standalone_ad_verified.sql`). Guests and unconfirmed email accounts see "Only for verified accounts" with how to qualify, cannot open a ticket (P0003), and a callback for their ticket answers `unverified`, pays nothing and uses none of the day's 3 |
| Limit | None: no daily limit, no cooldown | 3 paid ads per account and UTC day (`ad_rules.standalone_daily`), new ones from 00:00 UTC |
| Reward | Base x (multiplier - 1) on top of the base the game already paid, so base x multiplier in total 5 Dice Coins per verified ad (owner decision, `ad_rules.standalone_coins`, set by `20270102000000_standalone_ad_reward.sql`), so at most 15 a UTC day. Each ticket stores the amount when it opens and the callback pays exactly that; the app only shows what the server sends |
| Multiplier | x2 50 %, x3 30 %, x5 20 % (`private.wheel_odds`), rolled on the server when the ticket opens, before the ad. x1 does not exist: the odds table refuses it, `ad_tickets` refuses it for new tickets, `wheel_spin` raises an error instead of falling back to it, and the app drops any ticket or odd below x2 | none |
| Tickets | `private.ad_tickets`, one per finished game, same ticket and multiplier on every ask (no reroll) | `private.ad_coin_tickets`, one open ticket per account at a time (asked again, the same one comes back) |
| Ledger | `wheel:<ticket>`, kind `wheel` | `adcoins:<ticket>`, kind `ad` |
| What pays | Only AdMob's signed callback through `admob-ssv` to `public.ad_reward` | The same callback and function; the ticket id says which system it belongs to |

Both systems share the protections in `public.ad_reward`: the ticket must exist and belong to the user AdMob names, the account's wallet lock is taken, one AdMob transaction id pays at most once across both ticket tables, a ticket pays at most once, and an expired ticket pays nothing. For a standalone ad the count of paid ads on the current UTC day is checked again under that lock when the callback arrives; if the day's ads are already used, the ticket is recorded as `limit` and pays nothing. A closed, skipped, failed or unconfirmed ad never reaches the server, so it uses no allowance. Several phones of one account share the same count, because it is counted per account in the database.

Rewarded ads stay off (`ad_rules.enabled` false). They are switched on only for a release, after the real-service tests below, with `update private.ad_rules set enabled = true`. The standalone amount is already set to 5 by migration; enabling is still a separate release step.

### No daily Dice cap, no daily session limit

No cap on Dice exists anywhere: games, challenges, the wheel, standalone ads and achievements all pay without a daily total. `public.session_open` no longer counts opens; a 101st (or 170th) session of a day opens. The other protections stay: one open session per account, the server's clock, each game's minimum length, a normal end, one result per seat, verified plays only, and idempotent ledger sources. Game-count achievements (first-game, games-10 to games-1000) count every verified game, whatever the game and however many a day (owner decision, `20270105000000_achievement_games_uncapped.sql`). This supersedes both the earlier 15 of all games per 10:00 UTC game day and the 15 per game per UTC day of `20270104000000_achievement_game_cap.sql`. What counts as a verified game is unchanged: the server's clock, each game's minimum length, a normal end, one result per seat and no overlapping sessions. The other achievement rules are unchanged, including the 17 days played for games-250 and the busiest game day for night-3.

### Challenges

Daily challenge 15 Dice, weekly 50 Dice (`private.challenge_rules`). A day runs from 00:00 UTC; a week runs Monday 00:00 UTC to Sunday 24:00 UTC. Each period offers one daily and one weekly challenge, taken in turn from the active pool by id, so every player sees the same two. Progress counts verified plays only (`private.plays`, `private.wins`), which `session_finish` writes after the server has checked the session. A claim pays `challenge:<id>:<period>` once. Nothing needs a purchase or an ad. Challenges stay off until `update private.challenge_rules set enabled = true`.

The pool is provisional, for review after testing:

| Id | Period | Task | Counted from | Reward |
| --- | --- | --- | --- | --- |
| `daily-games-3` | daily | Finish 3 games | verified plays that day | 15 |
| `daily-tried-2` | daily | Finish 2 different games | distinct games in verified plays that day | 15 |
| `daily-long-1` | daily | Finish 1 long game at its full length | verified plays of a `long` game with `full_length` | 15 |
| `daily-room-1` | daily | Finish 1 room game | verified plays in a room that another account finished too | 15 |
| `weekly-games-15` | weekly | Finish 15 games | verified plays that week | 50 |
| `weekly-tried-5` | weekly | Finish 5 different games | distinct games that week | 50 |
| `weekly-long-3` | weekly | Finish 3 long games at their full length | as daily-long | 50 |
| `weekly-room-5` | weekly | Finish 5 room games | the same, that week | 50 |
| `weekly-wins-2` | weekly | Win 2 room games | settled room wins (`private.wins`) that week | 50 |

Gameplay, variety (tried), progression (long games) and social play (rooms, wins) are each covered. A fake or unfinished session never counts: a play row needs a session the server opened, the minimum length and a normal end. Wins need a room majority, so a lone player cannot win alone. Rotation: daily index = days since 2027-01-01, weekly index = weeks since Monday 2026-12-28, each modulo the number of active challenges of that period; turning one off changes the rotation from the next period on.

### Achievements

| Achievement | Name | Title | Reward |
| --- | --- | --- | --- |
| `games-500`: 500 verified games | Regular | Regular Player | 500 XP |
| `games-1000`: 1,000 verified games | Veteran | Veteran | 500 XP |
| `verified-account`: Apple, Google or a confirmed email | All Set! | Verified | 100 Dice |

The rewards are no longer marked provisional. XP goes through the XP ledger and its existing rules; Dice through the coin ledger as `ach:verified-account`, to permanent accounts only. A guest gets nothing for it, even with an Apple or Google identity; after upgrading, the next check pays once. An unconfirmed email does not count. German: Stammgast / Stammspieler, Veteran / Veteran, Alles startklar! / Verifiziert. The older achievements `games-10` (title Regular) and `games-50` (title Veteran) already used two of these words; they are unchanged and listed for the owner.

### Account merge: duplicate challenge claims

When a guest is merged into an account and both claimed the same challenge in the same period (the same `challenge:<id>:<period>` source), `private.merge_economy` now:

1. keeps both claim rows: the account's as it was, the guest's renamed `merged:<guest>:<source>`;
2. works out how much of the guest's duplicate is still unspent, assuming the guest's spending used the duplicate first: unspent = guest balance minus every other coin the guest received, never below zero. This never touches coins the player earned elsewhere;
3. takes that part back from the merged wallet as `reconcile:<guest>:<source>` (kind `reconcile`), which can never go below zero;
4. records the case in `private.merge_reviews` as `reversed` (all taken back) or `review` (part or all already spent).

A retried or concurrent merge adds nothing: the merge ticket is used once, review rows are unique per guest and source, and the reversal source is unique in the ledger. Account deletion keeps the review rows without the account ids.

### Refund and merge review

`private.admins` lists who may resolve cases (rows are added by hand with the service role). `private.economy_reviews` shows every case; `public.admin_economy_reviews(p_open_only)` returns it to administrators only (42501 for anyone else). Per case: the original purchase (product, store, purchase time), the purchased Dice, the refunded amount, what was taken back, what was not recovered, the shop spending since the purchase, the reason, the status, and the reviewer, decision and time once resolved. For merge cases the amount is the duplicate reward.

Procedure: an administrator reads the open cases, decides outside the app (for example contacting the player or accepting the loss) and records the decision with `select public.admin_review_resolve('refund' or 'merge', <case id>, '<decision>')`. The decision is recorded once ('already_reviewed' after that). Resolving moves no coins and bans nobody; any manual correction is a separate, deliberate step. Nothing is deleted, so purchases, refunds, spending and decisions remain on record.

### Sandbox and production separation

`private.purchase_settings` has `environment` ('production' by default, 'staging' or 'local'). A constraint refuses `credit_sandbox = true` while `environment` is 'production', so a production database cannot be switched to pay sandbox purchases. The sandbox flag of each purchase comes from RevenueCat's server answer (`revenuecat-webhook`, `sync-entitlements`), never from the app.

The staging environment itself is an owner action, because it means creating paid or account-level resources that this work may not create:

1. A separate Supabase project for staging, with the migrations applied there (never to production from this branch).
2. In that project only: `update private.purchase_settings set environment = 'staging', credit_sandbox = true`.
3. A separate RevenueCat project (or app) pointing its webhook at the staging project's `revenuecat-webhook`, with sandbox test users.
4. AdMob test ad units and an SSV callback URL on the staging project's `admob-ssv`.
5. A store build pointed at the staging project for sandbox purchases.

### Season 1

Unchanged and unpublished: `public.seasons.published` stays false and no season row is in any migration (the seed in `src/progress/proposal/seasonSeed.ts` writes Season 1 unpublished). Model A stays: 56 days, 40 levels, 9,480 XP, daily XP cap 1,000, weekly limit 1,800, weekly achievement release 600, player-anchored weeks, 10:00 UTC reset, separate Free and Premium tracks. Content, theme, artwork, dates and rewards are decided after testing; publishing needs the owner's approval.

### Shop

Prices and categories as approved (E8). `private.shop_items` stays empty (until 20270112, above) and the app shows only server items it has a look for, each with its preview before purchase. The inventory and artwork are provisional and decided after testing; no unfinished asset is published.

### Tests (local only)

- PGlite: `supabase/tests/ownerDecisions.test.ts`, 31 tests: defaults off, Season 1 invisible, a 101st session, the other session checks, exact odds and x1 refused, 20,000 spins within 2 points of 50/30/20 with no x1, no silent x1 when odds are missing, wheel paid only after the callback and once, ten wheels in a row, foreign/unknown/expired callbacks, standalone off without the amount, 3 paid then refused, a late confirmation recorded as `limit`, the next UTC day, failed and unconfirmed ads not counted, one transaction id across both systems, more than 200 Dice in a day, the pool, UTC day and week boundaries (also with another session time zone), rotation, claims once, achievement values, a guest upgrade paying once, a merge with a verified account, admin-only review with one decision and no coin movement, merge reversal (unspent, spent, partly spent, retried, deleted account), the sandbox constraint, grants, and the rollback guard and round trip. Older suites are pinned to the schema before this migration. Whole Vitest run: 1,652 of 1,652.
- PGlite: `supabase/tests/standaloneAdReward.test.ts`, 5 tests: the migration sets 5 and leaves ads off, each verified ad pays exactly 5 and three pay 15 before the limit, a late confirmation pays nothing, the next UTC day pays again, expired, foreign, unknown and repeated callbacks pay nothing and use no allowance, the phone cannot name an amount, change the rules or write a ticket, and the rollback round trip. `ownerDecisions.test.ts` is pinned to the schema before this migration.
- PGlite: `supabase/tests/achievementGamesUncapped.test.ts`, 5 tests: 120 games of one game on one day all count; 1,000 games across three games in two days unlock games-500 and games-1000; games-250 still needs 17 days played; 20 real finished games all count and a rushed one does not; the rollback round trip. `achievementGameCap.test.ts` (the superseded per-game rule) is pinned to the schema before this migration, and the `verifiedSessions.test.ts` case that expected 15 of 20 games now expects all 20.
- PGlite: `supabase/tests/achievementGameCap.test.ts`, 5 tests: 40, 7 and 20 games of three games on one UTC day count 15 + 7 + 15; the count starts again at 00:00 UTC, not at the 10:00 UTC game day; game-count achievements unlock from counted games only; 20 real games in a row all play and pay game coins while 15 count; the rollback round trip.
- PGlite: `supabase/tests/standaloneAdVerified.test.ts`, 7 tests: guests and unconfirmed email accounts see `verified: false` and cannot open a ticket; confirmed email, Apple and Google accounts get 5 a verified ad, 3 a UTC day; an old ticket of a guest answers `unverified`, pays nothing and leaves the 3 untouched; a guest upgraded to Google gets the full 3; the wheel and game coins still pay an unverified account; the rollback guard and round trip. The two earlier suites are pinned to the schema before this migration.
- Real PostgreSQL 16 (`supabase/concurrency/run.sh`, local throwaway cluster), 89 of 89 with the verified-only migration, run twice: a guest asking for 20 standalone tickets at once gets none (20 refused), ten old tickets of a guest and an unconfirmed account confirmed at once all answer `unverified` with no coins and no errors; the amount is the migration's 5, ten standalone tickets confirmed at once pay 3 (15 coins) and refuse 7, one standalone ticket confirmed 20 times pays one row of 5, 20 ticket requests make one ticket, two phones racing after two paid ads stay at 3 (15 coins), a merge ticket used 10 times merges once, the merge step retried 10 times at once reverses once, both claim rows kept and one challenge reward survives, 20 session opens after 150 that day are all accepted, and every wallet equals its ledger.
- Browser, fake backend and a stand-in for the store app's bridge, 390 x 844, English and German, 80 of 80: odds x2 50 %, x3 30 %, x5 20 % and slices x2, x3, x5 only; an x1 ticket from a server is refused with no ad; the standalone offer with its amount and 3 of 3 left, a closed ad paying nothing and using nothing, +20 only after the confirmation with 2 of 3 left, the used-up state with the reset time, no offer on the web; new history labels; the UTC note on challenges; the approved achievement names. A guest sees "Only for verified accounts" with how to qualify, no button and no ticket.

### Not tested, and still to do

Real-service and device tests have not happened: a staging Supabase project with these migrations, AdMob server-side verification with real callbacks, RevenueCat sandbox purchases and refunds, Google Play refund and cancellation events, a simulator and a physical phone. Phase 4 items also remain: Apple and Google sign-in on real devices, staging account checks and sync between two phones.

### Owner decisions still needed

- Decided: the standalone ad pays 5 Dice Coins (`20270102000000_standalone_ad_reward.sql`).
- Decided: standalone ads are for verified accounts only (`20270103000000_standalone_ad_verified.sql`). The Wheel of Luck and every other way to earn stay open to guests.
- Decided: no daily limit on achievement game counts (`20270105000000_achievement_games_uncapped.sql`). games-500 and games-1000 take at least about 17 and 34 hours of verified play.
- Whether any burst limit on session opens is wanted now that the daily limit is gone (none was added).
- The challenge pool and its rotation, after testing.
- Whether `games-10` (title Regular) and `games-50` (title Veteran) keep titles that now repeat in the new achievements.
- Whether an in-app admin screen is needed beyond the database view and the two functions.
- Who creates and owns the staging project and RevenueCat sandbox setup.

## Corrections (owner decisions E1 to E15)

Superseded where it differs from "Final owner decisions" above.

Branch `claude/phase5-corrections`. Four migrations, each with a guarded rollback, not applied to production (on staging since 2026-12-21):

| Migration | Decisions | Rollback |
| --- | --- | --- |
| `20261228000000_economy_corrections.sql` | E2, E3, E4, E7, E8, E12, E14, E15 | refuses once any refund, `revoke` row or post-game wheel row exists |
| `20261229000000_achievement_rewards.sql` | E10, E11, E13 | refuses once a new achievement is unlocked or an achievement ledger row exists |
| `20261230000000_season_published.sql` | E9 | refuses while an unpublished season exists (it would go live) |
| `20261231000000_challenges.sql` | E6 | refuses once a challenge ledger row exists |

All server values below are rows in `private` tables, so a later decision changes a row, not code.

| # | Decision | What the code does now |
| --- | --- | --- |
| E1 | Dice stay scarce; amounts adjustable; no daily cap | Every amount is a configuration row (`coin_rules`, `challenge_rules`, `achievements.coins`, `shop_prices`, `coin_packages`). No cap exists anywhere. |
| E2 | Unlimited rewarded ads: no daily limit, no cooldown, no per-game limit | `private.ad_rules` keeps only `enabled` and `ticket_minutes` (60, how long a ticket waits for AdMob). Limit and cooldown columns are dropped. Each finished game can have its own ad. Server-side verification, ticket ownership, one confirmation per ticket and per AdMob transaction, expiry and idempotency stay. The phone reporting "ad finished" pays nothing. |
| E3 | The Wheel of Luck belongs to the post-game ad | The game's base coins are paid when the game finishes (`play:` row). On the end screen, `public.game_reward(p_session)` returns those coins, the day bonus paid with them, whether the ad is on, and the odds. "Watch an ad for more Dice Coins" calls `public.ad_ticket(p_session)`: the server rolls the wheel there, before the ad, stores the result on the ticket and hands back the same ticket if asked again (no reroll). The wheel turns to that stored result. AdMob's verified callback (`ad_reward`) then pays `wheel:<ticket>` = base x (multiplier - 1), so the game totals base x multiplier. Odds x1 40 %, x2 30 %, x3 20 %, x5 10 % (superseded: x2 50 %, x3 30 %, x5 20 %, no x1). A closed or unavailable ad keeps the base coins and pays nothing more. |
| E4 | The multiplier applies to the current game only | `private.coin_multipliers` and the next-game multiplier are removed. Nothing carries over, stacks or waits. |
| E5 | Short 5, medium 10, long 15; length classified on the server | Unchanged from 5.5: the server's game table classifies length. Session-length games (Princess Treatment, Who Drinks?, 10/10 But) still pay nothing (`session_game` null); see open questions. |
| E6 | Daily challenge 15, weekly 50, verified on the server, once a period | `private.challenge_rules` (15, 50) and `private.challenges` (metric `games`, `tried`, `long`, `room` or `wins`, a target, `active`). Progress is counted from verified plays only. `public.challenges_mine()` and `public.challenge_claim(p_challenge)`; a claim pays `challenge:<id>:<period>` once. Daily periods are game days (10:00 UTC); weekly periods run Monday to Sunday by game day. The table is empty: no challenge definitions were approved, so none is offered. (Superseded: UTC periods and a provisional pool, see "Final owner decisions".) |
| E7 | No daily Dice cap | `coin_rules.daily_game_cap` and its code are removed. A PGlite test and the concurrency harness pay more than 100 coins in one game day. |
| E8 | Approved prices | `private.shop_prices`: frame 250, avatar 400, background 600, card back 300, card collection 800, table design 700, board design 1,000, full theme 1,800, packs 1,000 / 2,000 / 3,000. `animated` and `deck_theme` are removed; the migration stops if an item still uses either. `private.shop_items` stays empty: no items were invented. |
| E9 | Season 1 stays unlaunched; structure kept | `public.seasons.published` (default false). `season_current` shows only published seasons and `season_claim` refuses an unpublished one (P0002). The seed creates Season 1 unpublished; publishing is a separate owner step (`update public.seasons set published = true where id = ...`). Placeholder rewards are not shown anywhere. Model A is unchanged. |
| E10 | 500 and 1,000 games achievements | `games-500` and `games-1000` from verified plays, awarded once. |
| E11 | Verified account achievement | `verified-account`: a permanent account with an Apple or Google identity, or an email identity whose `email_confirmed_at` is set (any provider). Checked in the database (`private.verified`). No account is merged by email. |
| E12 | Product ids | `dice_coins_500`, `dice_coins_1500`, `dice_coins_4000`, `dice_coins_10000`. A coin purchase never grants Premium or No Ads; a store transaction pays once across all accounts. |
| E13 | Achievement rewards: Dice only, XP only, or none | `private.achievements.xp` is nullable and `coins` is new; `provisional` marks values the owner has not confirmed. Dice go through the ledger as `ach:<id>` (kind `achievement`), to permanent accounts only. `achievements_mine` returns `rewards`; the Achievements page shows "+N XP" and/or "+N Dice Coins". Provisional values: games-500 and games-1000 500 XP each, verified-account 100 Dice and no XP. (Superseded: approved, with the names Regular, Veteran and All Set!.) |
| E14 | Refunds | `revenuecat-webhook` passes a `CANCELLATION` event's transaction to `public.coin_refund_record` only once RevenueCat no longer lists that transaction. The server records each refund once (`private.coin_refunds`), takes back only the coins still provably left from that purchase (balance minus all coins not bought minus other unrefunded purchases, at most the purchase's coins, never below zero) as a `revoke` row, and marks the rest `review`. Earned coins and other purchases are never taken. The Dice Coins page says refunds follow Apple's and Google's policies, with no promise of approval, and that a granted refund takes back the coins from that purchase that are still unspent. |
| E15 | Sandbox never pays production coins | `private.purchase_settings.credit_sandbox` (false). A sandbox purchase is recorded unpaid; a row whose sandbox flag is missing or not a boolean is skipped. Only RevenueCat's server answer is read, never a flag from the phone. Restores and refunds follow the same records. |

App:

- `src/economy/GameReward.tsx` on every game's end screen (through `EndActions`, loaded on demand once the server took the finish): "+N Dice Coins", the day bonus, and in the store app the optional ad with the odds. The Wheel sheet turns to the server's result; x1 shows no ad (nothing to add; superseded, x1 no longer exists); extra coins show only after `ad_status` reports AdMob's confirmation. Closed, unavailable, timed-out and late ads keep the base and say so. The web build shows the base only.
- The Dice Coins page lost the "Earn more" section; it gained Challenges (shown only when the server has some), the refund note and history labels for wheel, revoke, achievement and challenge rows.
- The shop lists the approved categories; the Achievements page shows each reward's type and amount.

Tests on this branch (local only):

- PGlite: `economyCorrections.test.ts` (25), `achievementRewards.test.ts` (10), `seasonPublished.test.ts` (5), `challenges.test.ts` (8), plus updated grants, shop, coin purchase, season seed and verified session tests. Older suites are pinned to the migrations they were written for, so their rollback tests still compare the right schema.
- Real PostgreSQL 16 (`supabase/concurrency/run.sh`, throwaway local cluster): 63 of 63, including the same ad confirmed 20 times, 20 tickets for one game, 10 ads for 10 games, a purchase passed on 20 times, a refund 20 times, a refund against shop buys, a challenge claimed 20 times, the verified-account award 20 times, 12 games paying more than 100 coins in one day, and every wallet equal to its ledger.
- Edge Functions: handler tests in Vitest (41 of 41) and `deno check` of all four functions with Deno 2.9.9.
- Browser, fake backend and a stand-in for the store app's bridge, 390 x 844 phone, English and German: a game of War played to its end, base reward and day bonus, ad offer with odds only in the store app, no ticket before the player asks, a closed ad keeps the base and polls nothing, the ad is shown with the server's ticket and the signed-in user, x3 paid only after the confirmation (+30), one ticket per game, the wheel shows the server's x5, x1 shows no ad, the web build has no offer and no ticket, challenges show and claim once, achievement rewards show their type, the shop opens with no invented items, no console errors: 52 of 52.

Not checked: a real Supabase project, real AdMob callbacks, RevenueCat sandbox purchases and refunds (including whether Google Play refunds reach RevenueCat as `CANCELLATION` events), a simulator or a phone.

### Open questions for the owner (answered by "Final owner decisions" unless listed there again)

- x1 on the wheel shows no ad, since it would add nothing. Confirm, or show the ad anyway.
- The standalone "watch an ad for coins" offer is removed; only the post-game ad remains. Confirm.
- Rewarded ads stay off (`ad_rules.enabled` false) until turned on for a release.
- The challenge definitions (what to do, which targets) and the weekly period (calendar week by game day).
- Provisional achievement rewards: 500 XP each for games-500 and games-1000, 100 Dice for verified-account; their names and titles.
- Achievement Dice go to permanent accounts only; a guest is paid after upgrading or merging.
- Concrete shop items and their assets.
- Season 1 content, dates and publishing.
- Coins for the three session-length games (E5).
- The 100 game sessions a day limit (anti-abuse, kept). Superseded: removed by owner decision, no replacement.
- Who reviews refunds marked `review`, and how (query below).
- A separate test project with `credit_sandbox` for sandbox coin testing.
- A merge of two accounts that both claimed the same challenge in the same period keeps both payments (the guest's row becomes `merged:`).

Refund review query (run by hand on the database, read only):

```sql
select r.transaction, r.owner, r.coins, r.taken, r.coins - r.taken as open, r.reason, r.recorded_at
from private.coin_refunds r
where r.status = 'review' and r.reviewed_at is null
order by r.recorded_at;
```


## 5.0 Audit

### What exists

| System | Code | State |
| --- | --- | --- |
| Verified sessions and XP | `20261210000000_verified_sessions.sql`: `session_open`, `session_join`, `session_begin`, `session_finish`, `session_settle`; `private.plays`, `private.wins`, `private.xp_ledger` (unique owner and source); caps applied when reading (`private.season_progress`). App: `src/progress/sessions.ts`, called from `Finished.tsx`, `Play.tsx`, `SoloEnd.tsx`; rooms share one session through `src/progress/roomSession.ts` (2026-12-22). | Implemented and tested locally (PGlite, concurrency harness). Earns no season XP until a `public.seasons` row and its `private.season_rules` row exist. |
| Achievements | `private.achievements`, `private.evaluate_achievements`, `achievement_award`, `achievements_mine`. App: `src/progress/achievements.ts`. 26 achievements, XP by rarity into the achievement bank. | Implemented and tested locally. The three "strong" room achievements need an Apple or Google identity (`private.linked`). |
| Season Pass | `public.seasons` (levels as JSON), `season_current`, `season_claim` (Premium or `season_pass:<id>` checked on the server), `season_rewards`. App: `src/hub/SeasonPass.tsx` at `#/hub/pass`, a plain list with a Free and a Premium cell per level. | Implemented and tested locally. No liquid pipe, not reachable from Home. No season exists. |
| Premium | `public.entitlements`, `private.has_entitlement`, `set_entitlements`; Edge Functions `revenuecat-webhook` and `sync-entitlements` re-read RevenueCat's REST API, never the request. App: `src/premium/`. Premium covers No Ads, every `season_pass:` and every `item:`. | Implemented, tested, not deployed. |
| Account merge and deletion | `20261218000000_accounts.sql` (`account_merge`, `account_delete`), `20261221000000_account_sync.sql`. Moves plays, XP, unlocks and claims without doubling. | Implemented and tested locally. |
| Ads | `mobile/src/ads.ts`: consent (UMP), then ATT, then the SDK; one post-game interstitial (`adBreak`, 4 minute gap, 3 minute grace). | Implemented. No rewarded ads. |
| Dice Coins, shop, inventory, rewarded ads, wheel, coin purchases | None. | Not implemented. |

### Approved values recovered

Source: the master specification (section 12, "Dice Coins and Prost Shop") and the Phase 5 prompt, which says these values were approved. The XP column of the original reward table is replaced by the approved season model A and is not used.

Dice Coins per verified game:

| Game length class | Coins |
| --- | --- |
| Short | 5 |
| Medium | 10 |
| Long | 15 |
| First verified game of the game day | +5 |

Challenges: Daily Challenge 15 coins, Weekly Challenge 50 coins (the challenges themselves are not defined, see below).

Prost Shop prices (Dice Coins):

| Category | Price |
| --- | --- |
| Profile frame | 250 |
| Avatar | 400 |
| Background | 600 |
| Card back | 300 |
| Card collection | 800 |
| Table theme | 700 |
| Board theme | 1,000 |
| Full theme | 1,800 |
| Small game pack | 1,000 |
| Standard expansion | 2,000 |
| Large expansion | 3,000 |

(Animated cosmetics 1,200 and deck themes 1,500 were in the first list; E8 removed them.)

Coin packages (RevenueCat, verified on the server): 500 for €0.99, 1,500 for €2.99, 4,000 for €5.99, 10,000 for €12.99.

Wheel of Luck: x1 40 %, x2 30 %, x3 20 %, x5 10 % (expected multiplier 2.1). Superseded: x2 50 %, x3 30 %, x5 20 % (expected multiplier 2.9).

Multiplier rules (replaced by E3 and E4: the multiplier now applies to the game just finished, through its post-game ad): applies only to the Dice Coin reward of the next eligible completed game; never to XP, the first-game bonus, challenge rewards, ad rewards or anything else; does not stack; generated on the server, used once, replay-protected.

Rewarded ads: optional; reward shown before watching; paid only after the ad network confirms completion; nothing on skip, failure or early close; duplicate protection; server validation (no daily limit, E2); Premium users may watch. Premium never grants coins. XP and coins never convert into each other. No banner ads. No new interstitial placements.

Season model A (unchanged): 56 days, 40 levels, 9,480 XP, daily cap 1,000, weekly limit 1,800, weekly achievement release 600, player-anchored weeks, 10:00 UTC game day, minimum completion 36 days. Premium €5.99 a month, €39.99 a year; No Ads €4.99, bought once (No Ads price decided by the owner on 23 December 2026).

### Decisions that could not be recovered

At 5.0, E1 to E14 were open and every feature that needed one stayed off. The owner has since decided E1 to E15; see "Corrections" above.

### Architecture

```
verified game ──▶ private.plays ──┬─▶ xp_ledger (season XP, achievement bank) ──▶ season_progress ──▶ season_claim
                                  └─▶ coin_ledger "play:<session>" (+ "day:<game day>")
finished game ──▶ ad ticket (wheel rolled now) ──▶ AdMob server-side verification (Edge Function) ──▶ coin_ledger "wheel:<ticket>"
coin package ──▶ RevenueCat ──▶ webhook / sync ──▶ coin_ledger "iap:<store transaction>"
shop_buy ──▶ coin_ledger "shop:<item>" (negative) + inventory row, in one transaction
```

- One wallet per account: `private.coin_wallets` holds the balance with `check (balance >= 0)`; every change is a row in the append-only `private.coin_ledger` written in the same transaction. A spend is a single `update ... set balance = balance - price where balance >= price`, so two spends at once cannot overdraw.
- Idempotency: every ledger row has a source that is unique per account (`play:`, `day:`, `ad:`, `wheel:`, `shop:`, `refund:`), and purchase sources are unique across all accounts, so a replayed webhook or a transferred receipt never pays twice.
- The phone never sends an amount or a price. It sends what happened (a session id, an item id, an ad ticket); the server looks up the amount.
- Premium is read from `private.has_entitlement` everywhere on the server. It covers `season_pass:` and `item:`, never `shop_item:` looks or coins.
- Coins sit beside XP and never touch it. The multiplier only changes the base coins of one play.
- Account merge moves wallet, ledger, inventory and multiplier with the other rows; deletion removes them.

### Batches

| Batch | Scope | Migration |
| --- | --- | --- |
| 5.1 | XP and verified progression: audit, attack tests (modified client, replay, two phones, merge), stale comments | none planned |
| 5.2 | Achievements: progress display from server counters, staged milestones as approved, claim-once tests | `20261223000000_achievement_progress.sql` (added in the batch) |
| 5.3 | Season backend: Season 1 seed generator from the approved level table, placeholders for rewards, claim and boundary tests | seed script, not a migration |
| 5.4 | Season Pass UI: page left of the first Home page, Free left and Premium right, green and gold liquid pipes, claim feedback | none |
| 5.5 | Dice Coins: wallet, ledger, game coins, history, merge and deletion | `20261224000000_dice_coins.sql` |
| 5.6 | Prost Shop: category prices, catalogue, buy, inventory, equip | `20261225000000_shop.sql` |
| 5.7 | Rewarded ads and wheel: tickets, AdMob verification function, server-rolled multiplier | `20261226000000_rewarded_ads.sql`, `supabase/functions/admob-ssv` |
| 5.8 | Premium integration: coin packages through RevenueCat, entitlement checks across pass and shop, No Ads with rewarded ads | `20261227000000_coin_purchases.sql` |
| 5.9 | Integration, regression, security review, report | none |

Each migration comes with a rollback in `supabase/rollbacks/` and PGlite tests in `supabase/tests/`, including a rollback test.

### Test strategy

- PGlite (`supabase/tests/*.test.ts`, part of `npx vitest run`): every migration in order, grants (anon and authenticated cannot touch private tables), and attacks: the same claim twice, two spends at once, a price or amount sent by the phone, a Premium claim without the entitlement, a second wheel spin, a replayed ad callback, a replayed purchase, a merge that would double coins or items.
- Concurrency: PGlite runs one connection, so true parallel transactions are covered by the existing harness (`supabase/concurrency/run.sh`) which needs a real Postgres; it is extended where a new function takes a lock, and not run here unless a Postgres is available.
- Edge Function handlers: vitest with injected clients and a generated ECDSA key for AdMob signatures. Deno checks of the functions themselves remain a release item.
- App: unit tests for the coin and shop clients, browser runs with a fake backend for the Season Pass page and the shop in English and German.
- Not possible here: a real Supabase project, RevenueCat sandbox purchases, AdMob test ads with server-side verification, simulators and phones.

### Risks found

- `mobile/src/config.ts` falls back to Google's test ad units whenever a production unit id is missing (`pick(unit, test)`), including in a release build. A store build without the `EXPO_PUBLIC_ADMOB_*` variables would ship test ads and earn nothing. Batch 5.7 makes a release build without a real unit show no ad instead.
- Coin purchases are consumables: RevenueCat's REST answer lists them under `non_subscriptions`. Refunds are handled since E14 (see "Corrections").

## 5.1 XP and verified progression

Audit result: the verified XP path needs no change. Each Phase 5 requirement and the test that proves it (all run with `npx vitest run`, PGlite):

| Requirement | Where it holds | Test |
| --- | --- | --- |
| XP only from verified sessions, never from the phone | `session_finish` takes a session id and flags, no amount; server clock and the game's minimum length | `verifiedSessions.test.ts`: "takes no XP, times or counts from the phone", "pays and counts nothing for a rushed or unfinished game" |
| No duplicate XP on retries, reconnects or repeated end-screen taps | `xp_ledger` unique (owner, source `game:<session>`), a seat reports once | "pays the base ... once per session" |
| Daily cap 1,000, weekly limit 1,800, release 600 | applied when reading (`season_progress`), so no write can overshoot | "caps game XP at 1,000 a game day", "caps a season week at 1,800 ...", "banks achievement XP and releases at most 600 a week ..." |
| Two phones of one account | one open session per account; opening another abandons the first | "abandons an open session when the account opens another ..." |
| Guest to account without losing or doubling progress | `account_merge` moves plays, wins, XP; a session both played counts once | `accounts.test.ts`: "moves plays, wins and XP without counting a shared game twice" |
| Statistics not doubled by sync | cloud sync never touches server tables; verified stats come from `private.plays` | `accountSync.test.ts` |

Run on this branch: `verifiedSessions`, `accounts`, `accountSync` and `src/progress`, 7 files, 118 tests, all passed.

`supabase/tests/pg.ts` is a shared PGlite harness for the Phase 5 test files (database up to a migration, calls as a user, as service_role and as the owner, function source for rollback checks). The older test files keep their own copies.

Not changed: whether verified e-mail accounts count for the three strong achievements (decision E11).

## 5.2 Achievements

- Fixed: the Completionist bar counted distinct games of any length against every game on the phone, while the server unlocks it with a full-length game of every game that has been in the app for 30 days. A player could see 33 of 33 and stay locked. Migration `20261223000000_achievement_progress.sql` makes `achievements_mine` also return `full_tried` and `full_needed`; `src/progress/achievements.ts` draws the bar from them. Rollback in `supabase/rollbacks/`.
- Unchanged and already server-side: every unlock comes from `private.evaluate_achievements` over verified plays, each pays once (`achievement_unlocks` primary key, `ach:<id>` in the XP ledger), progress syncs because it is read from the server on every device, merges keep each unlock once at the earlier time.
- Staged milestones are the existing tiers (1, 10, 50, 100, 250 games; 5, 15, every game; 4 and 12 weeks; 1, 10, 50 wins). The 500 and 1,000 game stages stay blocked (E10). Coins for achievements are not paid (E13).
- Known limit: room counters (`crew`, `friends`, `people`) are only worked out while their achievement is locked, for cost. Once "Big table" unlocks, the "Full house" bar reads 0 until it unlocks. Left as designed.

Tests: `supabase/tests/achievementProgress.test.ts` (3: the bar follows the rule and unlocks when full, signed-out callers refused, rollback), `src/progress/achievements.test.ts` (+1).

## 5.3 Season Pass backend

The server side was already complete: `season_current` (season, levels, the player's capped XP, bank, claims, Premium track), `season_claim` (level reached by server XP, Premium or `season_pass:<id>` checked on the server, Premium claims only while the season runs, Free claims after it, retroactive, idempotent), `season_rewards`. Season boundaries come from `private.current_season`; the daily cap and weekly limits from `private.season_rules`.

What was missing is a season. `src/progress/proposal/seasonSeed.ts` writes the SQL for one from model A: 40 levels with the approved curve (120 XP, +6 a level, 9,480 in total), 10 Free rewards (rare at 16 and 24, legendary at 40) and 24 Premium rewards (8 rare, 5 legendary) as placeholders (`{ "item": "free-16", "rarity": "rare" }`), 56 days from one start time, and the `private.season_rules` row with model A's defaults. `supabase/seeds/season-1.sql` is its output with an example start (2027-01-07 10:00 UTC). It is not a migration and is not applied to production (on staging since 2026-12-21): running it needs the owner's dates and approval (E9).

Tests: `supabase/tests/seasonSeed.test.ts` (3: the file equals the generator, the level table and reward counts, and the seed run in PGlite gives a 56-day season with caps 1,000 / 1,800 / 600 that pays a Free claim at a reached level and refuses a Premium claim without the entitlement and an unreached level).

## 5.4 Season Pass UI

- The pass is a page left of the first home page. On the iPhone look a swipe right on the first page pulls it in under the finger (`src/home/PassPanel.tsx`, wired into `Springboard.tsx`); on the Android look the same swipe on the single home page (`Launcher.tsx`). It opens when let go past a quarter of the width or with a fast flick, and closes with a swipe left, Escape, the Home button in its bar or the phone's back button (`setBackHandler` in `src/lib/native.ts`). A trackpad swipe opens it too. `#/hub/pass` shows the same pass without a gesture.
- Free on the left, Premium on the right, level nodes between them, level 1 at the bottom. Each track is a glass pipe; the liquid (green for Free, gold for Premium) rises to the player's level and sits between two nodes while a level is part done (`liquid()` in `src/progress/season.ts`). It rises from where it stood the last time the pass was shown, and nodes reached since then light up once.
- Cells show four states: reached and ready (a Claim button), claimed (with a short animation the first time), not reached (the XP needed) and, without Premium, locked (greyed, lock and "Premium"; a tap opens the paywall). The Premium pipe stays visible and its liquid shows how far the player is, so locked rewards that are already reached are claimable the moment Premium starts. Claim all and single claims go through `season_claim`; the server decides.
- Placeholder rewards read "Common reward", "Rare reward" or "Legendary reward" until real items exist (E9). Names wrap to two lines, which German needs.
- The page scrolls to the next level when it opens. Reduced motion turns off the rise, the bubbles and the claim animations.
- Bundle: the pass loads on demand (`src/hub/loadPass.ts`, shared by Hub and the panel); nothing is fetched or loaded before the first swipe. Main web script 708.19 kB (708.66 kB before Phase 5), pass chunk 7.65 kB. In the store build one file holds everything, and an on-demand import there wraps the app in lazy loaders (about 260 kB, as for games), so `vite.config.ts` turns `loadPass` back into a plain import for that build: 4,055.96 kB, 13.6 kB more than batch 5.3.

Tests: `src/progress/season.test.ts` (+2, liquid level), `src/hub/SeasonPass.test.tsx` (5: cell states, rarity names, pipes). Browser runs with a fake backend on a 390 x 844 touch phone, iPhone and Android looks, English and German, on the web build and on the store build: 13 checks each (no request before the swipe, a short slow drag stays shut, swipe opens, 40 levels, liquid level, pipe heights, Premium locked with 24 locked cells, claimed and ready cells, a claim is sent and shown, a locked cell opens the paywall, Escape and swipe left close, no console errors): 52 of 52 on each build. `#/hub/pass` in both languages: 40 levels and the title.

Not checked: a real iPhone or Android phone (gesture feel, WebView back button, frame rate of the liquid).

## 5.5 Dice Coins

Migration `supabase/migrations/20261224000000_dice_coins.sql` (rollback in `supabase/rollbacks/`), not applied to production (on staging since 2026-12-21).

- `private.coin_rules`: one row with the approved amounts (short 5, medium 10, long 15, first game of the day 5). Session-length games pay nothing until E5 is decided (`session_game` null) The daily cap built here (`daily_game_cap`) was removed by E7 in `20261228000000_economy_corrections.sql`.
- `private.coin_wallets` (balance, never below zero by a check) and `private.coin_ledger` (append-only, one row per owner and source, `kind` says what paid or took the coins). `private.coin_post` is the only writer: it locks the owner's wallet row, refuses a source posted before (returns null, so retries are harmless) and refuses to go below zero (P0004).
- Coins come from a trigger on `private.plays`: a row there is a verified game (completed, at least the game's minimum length, once per seat, written by `session_finish`). Sources are `play:<session>` and `day:<game day>`. The phone never sends an amount. Merges move plays with an update and pay nothing again.
- `public.coins_mine(p_before)`: balance, 30 changes a page (newest first, the game named for game coins) and the amounts a game pays. Signed-in callers only; no client can write.
- Merge (`private.merge_economy`, called from `account_merge`): the guest's rows move to the account; a row whose source the account already has (the same room game, the same game day) is kept as `merged:<guest>:<source>`, so coins the guest earned and maybe spent stay covered and the balance stays the sum of its rows. Deletion (`private.delete_economy`, from `delete_data`) removes wallet and ledger. Later batches extend these two functions instead of redefining `account_merge` again.
- App: `src/economy/coins.ts` (reads and checks the answer) and `#/hub/coins` (`src/hub/Coins.tsx`, opened from the wallet): balance, how to earn (only amounts that are set), history with "Show older". English and German. The page loads on demand; it gets game names from Hub, because importing the game registry from the page's own chunk pulled 8 kB of game-end code into the start-up script. Premium grants no coins and the page says so.
- `--good-ink` is now defined (green text that reads on the light background). `.ar-reveal.true` in Arschloch already used it while it was undefined, so its stamp now shows green as intended.

Tests:

- `supabase/tests/diceCoins.test.ts` (13, PGlite): amounts by length class, the day bonus once a game day and again the next, nothing for a session-length game, a rushed or an unfinished game, a repeated report pays once, the cap when set, a modified phone cannot post, read or change wallets, ledgers or rules, each user sees only their own wallet, a source posts once, no overdraft and no negative balance, history paging, merge (rows kept, balance summed, no wallet left for the guest, a guest with nothing), "Delete my data" and account deletion, rollback and reapply.
- `supabase/concurrency/run.sh` on a real PostgreSQL 16 server (a throwaway local cluster with a socket only, every migration applied): 31 of 31, including the new coin checks: 20 identical reports of one game pay one coin row, a room of 8 gets 8 coin rows, 20 spends of 30 at once from 100 coins let exactly 3 through and refuse 17, the same spend sent 20 times takes it once, and every wallet equals its ledger afterwards. This is the first run of the harness in this environment; the earlier 22 checks pass too.
- `src/economy/coins.test.ts` (2), `src/hub/Coins.test.tsx` (4).
- Browser, fake backend, 390 x 844 phone, English and German, web build and store build: opened from Store, balance with the language's number format, four amounts, first page of 30, "Show older" asks for rows older than the last id and adds 4, the button goes, the day row is named, no console errors. 18 of 18 on each build.

Sizes: main web script 708.63 kB (708.19 after 5.4), page chunk 3.91 kB; store build 4,061.58 kB.


## 5.6 Prost Shop

Migration `supabase/migrations/20261225000000_shop.sql` (rollback in `supabase/rollbacks/`), not applied to production (on staging since 2026-12-21).

- `private.shop_prices`: the category prices (now the 11 of E8; `animated` and `deck_theme` were removed in the corrections). An item's price is its category's price; no item carries a price of its own.
- `private.shop_items` (id, category, active): empty, because no shop item has been decided (E8). Adding a row puts an item on sale; setting `active` false takes it off without touching what people own.
- `private.shop_owned` (owner, item, the price paid, when): one row per owner and item.
- The ledger's `kind` now also allows `shop` and `refund`.
- `public.shop_catalog()` lists the active items with their prices and the category prices. `public.shop_mine()` lists the caller's items. `public.shop_buy(p_item)` takes only the item id: the server looks up the price, refuses an unknown or inactive item (P0002), returns "not new" without charging when the item is owned already, and otherwise spends through `private.coin_post` with the source `shop:<item>` (P0004 when the coins are not enough). The wallet lock makes two buys of the same item at once charge once, and two buys of different items never spend the same coins twice.
- Merge: the guest's items move to the account. An item both own is refunded to the account from the guest's purchase (`refund:<guest>:<item>`), so nobody pays twice for one look. Deletion removes owned items with the wallet and ledger.
- Premium does not include shop items: `src/premium/entitlements.ts` has a separate `shop_item:<id>` entitlement that only the server's `shop_mine` list grants. The store app's entitlement message cannot add one (`applyNative` drops `season_item:` and `shop_item:`), and Premium's `grants` rule does not cover it.
- App: `src/economy/shop.ts` (catalogue, buy, owned items; asks for owned items at start only once something was bought on this phone, and forgets them on "Delete my data"). `#/hub/store` (`src/hub/Shop.tsx`, loaded on demand; `#/hub/shop` and `#/hub/discover` open it too): on top the profile picture, the season level with its XP, the balance with a "+" to the wallet; below Premium and No Ads, then a shelf per kind of look and one with the Premium modes. A look on sale shows the server's price and opens a buy window with the balance after or the Dice still missing (then a button to the wallet); a look not on sale shows Premium and opens the paywall; an owned one says Use or In use. Failure notices (not enough Dice, no longer for sale, offline, failed) say that nothing was charged. Items this app version doesn't know are left out. The Collection gallery hides a look made for the shop until it is bought, Premium or not.
- Which item is which look: a look made for the shop has `requires: 'shop_item:<id>'` in `COSMETICS`; any other look can be put on sale under the id `<category>.<id>`, for example `card-back.gold` (`shopId` in `src/premium/cosmetics.ts`). Bought like that it is owned without Premium.
- Wallet: `src/hub/Wallet.tsx`, a sheet over the Store: balance, the standalone ad (5 Dice, three a day, the server's numbers), the Dice packages of 5.8 and a link to the history (`#/hub/coins`). While the server has ads switched off, the ad says "Not available yet.".

Tests:

- `supabase/tests/shop.test.ts` (11, PGlite): catalogue and category prices, a buy charges the server price and records ownership, a retry charges nothing, not enough coins changes nothing, unknown and inactive items are refused, a modified phone cannot pass a price (no such parameter) or touch the tables, Premium owns nothing in the shop and gets no coins, merge refunds a double purchase and moves the rest, "Delete my data" removes items, rollback and reapply.
- `supabase/concurrency/run.sh` on a real PostgreSQL 16 server (a throwaway local cluster with a socket only, every migration applied): 37 of 37. New: the same item bought 20 times at once is owned once with one charge and 20 answers, and 5 different 300-coin items bought at once from 750 coins buy 2, leave 150 and refuse 3.
- `src/economy/shop.test.ts` (2, catalogue checks), `src/hub/Shop.test.tsx` (the shelves, prices only from the server, the buy window, too few Dice, an item gone, a server that is down) and `src/hub/Wallet.test.tsx` (ad, packages, browser), `src/premium/entitlements.test.ts` (+2) and `src/premium/store.test.ts` (+1): Premium never covers `shop_item:`, and the store app cannot grant one.
- Browser, fake backend, 390 x 844 phone, English and German, web build and store build. The build used for this run had two test looks added to `COSMETICS` for the run only (no real look is for sale). Checks: opened from Store, wallet with the server balance, only the looks this app knows in one section, short of coins shows the missing amount with the buy button off, the confirmation names the balance after, one buy call carrying only the item id, success notice, wallet 700, Use then In use, owned again after a reload from the server list, a server refusal (another phone spent the coins) shows in the sheet and reloads the balance with nothing owned, no console errors. 22 of 22 on each build.

Sizes: main web script 710.39 kB (708.63 after 5.5; the shop client starts with the app so bought looks are owned at start), shop chunk 4.54 kB; store build 4,070.65 kB.

Not checked: a real Supabase project; real shop items, since none are decided (E8).

## 5.7 Rewarded ads and the Wheel of Luck

Migration `supabase/migrations/20261226000000_rewarded_ads.sql` (rollback in `supabase/rollbacks/`), Edge Function `supabase/functions/admob-ssv`. Neither is in production; both are on staging since 2026-12-21.

Replaced by E2 to E4 (see "Corrections"): the ad now belongs to one finished game, the wheel is rolled when its ticket opens, and there is no daily limit, cooldown, standalone coins ad or waiting multiplier. The rest of this section records the 5.7 design. At the time, everything here was off until E1 to E4 were decided. `private.ad_rules` is one row with `ad_coins` (E1), `daily_limit` and `cooldown_seconds` (E2), `wheel` (E3, off) and `multiplier_hours` (E4) all empty, so `ad_offer` offers nothing and `ad_ticket` refuses. The coins offer needs E1 and E2; the wheel needs E2, E3 and E4. `ticket_minutes` (60) is how long a ticket waits for Google's confirmation; it is a technical setting, not an economy value. Of the three wheel modes in E3 only the ad-triggered one is built: the wheel is spun when a "wheel" ad is confirmed. The other two wait for the decision.

How an ad pays:

1. The page asks `public.ad_ticket(p_purpose)` (`coins` or `wheel`). The server checks the rules, the daily limit (counted per game day, which turns over at 10:00 UTC) and the cooldown under a lock on the wallet, and returns a ticket. For `coins` the ticket keeps the amount shown before the ad, so a later change of E1 cannot change what was promised. An open ticket is reused. A wheel ticket is refused while a multiplier is waiting.
2. The page sends the ticket and the account id to the store app, which shows a rewarded ad with them as AdMob's server-side verification data (`customData` and `userId`). The app only reports whether the ad ended (`earned`, `closed`, `unavailable`); nothing on the phone pays.
3. Google calls `admob-ssv`. The function checks the ECDSA signature against Google's published keys (cached for a day, fetched again at most every 10 minutes for an unknown key id), reads the ticket, user and transaction id only from the signed part, and calls `public.ad_reward` with the service role. Bad signatures get 403; a signed callback with unusable fields gets 200 so Google stops retrying. Google signs every publisher's callbacks with the same keys, so only our own ad units pay: `ADMOB_SSV_UNITS`, see the deploy notes.
4. `ad_reward` (service role only) pays once: an unknown ticket, a ticket of another account, a second confirmation, a reused transaction id, an expired ticket and a ticket over the daily limit pay nothing. Coins go through `private.coin_post` with the source `ad:<ticket>` and kind `ad`. A wheel ticket is spun here, on the server, and the result is stored on the ticket, so there is no second spin.
5. The page polls `public.ad_status(p_ticket)` (owner only) until the ticket is confirmed, then shows the coins or turns the wheel to the stored result. The wheel animation never picks a result. If Google has not confirmed after 30 seconds the page says so; a later confirmation still pays and shows in the history.

The wheel (superseded twice; now x2 50 %, x3 30 %, x5 20 %): the approved odds x1 40 %, x2 30 %, x3 20 %, x5 10 % are in `private.wheel_odds`, and the page shows them before the ad. The roll uses the first 32 bits of `gen_random_uuid()`. A result above x1 becomes one waiting multiplier per account (`private.coin_multipliers`). It applies once, to the base coins of the next finished game that pays coins, as an extra ledger row `wheel:<ticket>` (kind `wheel`) of base x (multiplier - 1). The first-game-of-the-day bonus is not multiplied. A game that pays nothing leaves the multiplier waiting; an expired one pays nothing. Using it deletes the row in the same statement, so two games ending at once use it once. Multipliers do not stack.

Merge moves tickets; a waiting multiplier moves only when the account has none. "Delete my data" removes tickets and multipliers with the wallet.

Store app (`mobile/`): `src/ads.ts` gains `showRewarded(ticket, userId)` (20-second no-fill timeout, shares the "an ad is showing" flag with the interstitial). `App.tsx` handles the page's `rewarded` message only when the ticket and user are well-formed ids. Premium and No Ads users may still choose a rewarded ad; the interstitial rules and their frequency are unchanged, and no new interstitial placement exists. New variables `EXPO_PUBLIC_ADMOB_IOS_REWARDED` and `EXPO_PUBLIC_ADMOB_ANDROID_REWARDED` (see `docs/STORE.md`). `src/config.ts` now uses Google's test units only in development builds: a release build without a unit id shows no ad of that kind instead of test ads, which fixes the risk noted in 5.0. The `src/ads.test.ts` assertion that banned `RewardedAd` outright is replaced by stricter ones for the approved scope: `RewardedAd.createForAdRequest` appears exactly once, only in `src/ads.ts`; `showRewarded` is called only from the `rewarded` message; the request carries the ticket and user for server verification; banner, rewarded interstitial, app open and native formats stay banned; a release build never falls back to test units.

App: `src/economy/ads.ts` (offer, ticket, native round trip, status polling, wheel angle). The Dice Coins page shows an "Earn more" section only in the store app and only when the server offers something: the reward or the wheel odds before the ad, disabled buttons with the reason at the daily limit or in the cooldown, a waiting multiplier with its expiry, notices for a closed ad, no ad available, not confirmed yet and refused, and a Wheel of Luck sheet that turns to the server's result (no spin with reduced motion). The history names ad, wheel and refund rows.

Deploy notes for later (nothing deployed): `supabase functions deploy admob-ssv --no-verify-jwt` (Google sends no Supabase token; the signature is the check). The function needs `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` like the other functions, outbound access to `www.gstatic.com`, and the function variable `ADMOB_SSV_UNITS`: the numbers after the slash of our rewarded ad units, separated by commas. Without it no callback pays. In AdMob, each rewarded unit needs server-side verification on with the function's URL.

Tests:

- `supabase/tests/rewardedAds.test.ts` (16, PGlite): off by default, each kind off while one of its values is missing, paid once on confirmation with the shown amount kept, replayed and reused transaction ids, another account's ticket and unknown tickets, expiry, the daily limit with two open tickets, the cooldown, a modified phone cannot call `ad_reward` or touch the tables, odds over 20,000 spins within 1.5 points of the approved ones, one spin per ticket with no reroll and no stacking, the multiplier on the next paying game only (a game that pays nothing keeps it waiting; trash 10 + wheel 20 + day 5), x1 leaves nothing and an expired multiplier pays nothing, merge and "Delete my data", rollback and reapply. `supabase/tests/shop.test.ts` now rolls later migrations back first in its rollback test, as a real downgrade would.
- `supabase/functions/_shared/admob.test.ts` (9, run by Vitest in Node with a generated P-256 key): a valid signature pays, a replay gets 200 and the database pays nothing, a changed ticket, user or amount or another key's signature is refused, an unknown key id triggers one fresh key fetch, unsigned calls, broken signatures and other methods are refused, a signed call without a usable ticket is ignored, a database error answers 500, DER signatures with and without leading zeros, and the key cache timing.
- `supabase/concurrency/run.sh` on a real PostgreSQL 16 server (throwaway local cluster, socket only, every migration applied): 46 of 46. New: one ticket confirmed 20 times at once pays once with 19 duplicates; the last place of the day taken by a coins and a wheel ticket at once rewards one and refuses one; a waiting x3 with 10 games ending at once gives one wheel row of 20 and leaves no multiplier.
- `src/economy/ads.test.ts` (3) and `src/hub/Coins.test.tsx` (+4 and new history labels). Mobile: `mobile/src/ads.test.ts` as above, 26 of 26.
- Browser, fake backend and a stand-in for the store app's message bridge, 390 x 844 phone, English and German, web build and store build: the offer shows reward and odds, a closed ad pays nothing and polls nothing, the store app is asked with the server's ticket and the signed-in account, coins appear only after the server confirms, the history row, the wheel stops on the server's x3 and says so, the waiting multiplier hides the wheel, the daily limit turns the button off, no console errors; outside the store app there is no ad section and no ad call. 20 of 20 on each build.

Sizes: main web script 710.39 kB (unchanged), Dice Coins chunk 9.11 kB; store build 4,079.42 kB (4,070.65 after 5.6).

Not checked: a real AdMob rewarded ad, Google's real callback and key rotation, the Edge Function under Deno, a real Supabase project, a simulator or a phone.

## 5.8 Premium integration and coin packages

Migration `supabase/migrations/20261227000000_coin_purchases.sql` (rollback in `supabase/rollbacks/`), not applied to production (on staging since 2026-12-21). The Edge Functions `revenuecat-webhook` and `sync-entitlements` gain coin payments; neither is deployed to production. Premium prices, products, entitlements and the subscription logic are unchanged, and nothing was changed in RevenueCat, App Store Connect or Google Play.

Coin packages:

- `private.coin_packages` holds the approved packages: `prost_coins_500` 500, `prost_coins_1500` 1,500, `prost_coins_4000` 4,000, `prost_coins_10000` 10,000 coins. The prices (EUR 0.99, 2.99, 5.99, 12.99) are set in the stores, and the app shows the store's localized price. E12 renamed the products to `dice_coins_500`, `dice_coins_1500`, `dice_coins_4000` and `dice_coins_10000`.
- Coins are paid only from RevenueCat's own record. `syncUser` (shared by the webhook and the app's "re-read my purchases" call) now also reads `subscriber.non_subscriptions` from RevenueCat's REST API and passes every one-time purchase with its store transaction id to `public.coin_purchases_record` (service role only). The server pays known packages and skips everything else (No Ads, packs, unknown products, malformed rows).
- `private.coin_purchases` has one row per store transaction, keyed by the transaction id across all accounts. A transaction pays once, as ledger row `iap:<transaction>` with kind `iap`, to the first account that reports it. The webhook and the app's sync can both pass it; a restore or a RevenueCat transfer to another account pays nothing there. A package taken off sale (`active` false) still pays purchases made while it was on sale.
- Merge moves the purchase records with the coins. "Delete my data" removes the coins and keeps the transaction without its owner, so a later sync cannot pay the same purchase again. Sandbox purchases are recorded but pay nothing in production (E15).
- Refunds: taken back as far as the purchase's coins are left, the rest flagged for review (E14).

Premium and the other entitlements:

- Premium grants no coins: entitlements go through `set_entitlements` and coins only through `coin_purchases_record`; losing Premium takes no bought coins. Tested.
- No Ads and Premium owners may still choose a rewarded ad (the server does not look at entitlements for ads; the store app shows a rewarded ad only on request and keeps the interstitial off for them as before). Tested.
- One entitlement source everywhere: the server asks `private.has_entitlement` (the Season Pass's Premium track asks for `season_pass:<season>`, which `premium` covers, 5.3) and the app reads the same entitlements from the store app; shop items (`shop_item:`) and coins are never part of Premium (5.6). Nothing in 5.8 changes those checks.
- The store app (`mobile/src/revenuecat.ts`) now also loads the offering `coins` and marks its products as coin packages. The Premium sheet leaves marked products out and ignores purchase answers for them, so a coin purchase never reads as "Premium is on". Store app versions without this code send no coin products, so nothing changes for them.

App: `src/economy/packs.ts` (server packages joined with what the store sells, buying under the signed-in user). The Dice Coins page shows "Buy Dice Coins" only in the store app and only for packages both the server pays and the store sells: the server's coin amount, the store's price, no buttons while a purchase runs, notices for cancelled, pending (store approval), failed and done. After the store reports a purchase, the app's existing purchase sync asks the server to re-read RevenueCat; the page reloads the wallet for up to 30 seconds and says the coins arrived, or that they will show up once the store confirms. The history labels bought coins.

Tests:

- `supabase/tests/coinPurchases.test.ts` (11, PGlite): the approved packages, paid once as `iap` rows, a repeated list pays nothing, one transaction never pays a second account, unknown products and malformed rows are skipped and a non-list is refused, an inactive package still pays, a modified phone cannot record purchases or touch the tables, Premium and No Ads grant no coins and losing Premium keeps bought coins, No Ads may still choose a rewarded ad, merge, "Delete my data" keeps the transaction, rollback and reapply. `supabase/tests/rewardedAds.test.ts` now rolls later migrations back first in its rollback test.
- `supabase/functions/_shared/revenuecat.test.ts` (+2) and `handlers.test.ts` (+1): which one-time purchases are passed on, the row limit, coins after entitlements, and a failed coin write fails the sync so RevenueCat retries.
- `supabase/concurrency/run.sh` on a real PostgreSQL 16 server (throwaway local cluster, socket only, every migration applied): 49 of 49. New: one store transaction passed on 20 times at once for two accounts creates one purchase row and pays 1,500 coins once, with no errors.
- `src/economy/packs.test.ts` (2), `src/hub/Coins.test.tsx` (+2 and the history label), `src/premium/Paywall.test.tsx` (+1), `src/lib/native.test.ts` (the coin flag is checked).
- Browser, fake backend and a stand-in for the store app's message bridge, 390 x 844 phone, English and German, web build and store build: only packages both sides have, with the store's price; a cancelled purchase says nothing was charged and changes nothing; the purchase goes out under the signed-in user with only the product id; coins appear after the app's sync reached the server; the history row; the Premium sheet lists Premium only and does not say "Premium is on" after a coin purchase; outside the store app there is no package section and no package call. 15 of 15 on each build. The 5.7 run passes again on the 5.8 build (20 of 20).

Sizes: main web script 710.41 kB (710.39 after 5.7), Dice Coins chunk 11.25 kB; store build 4,082.48 kB.

Not checked: RevenueCat sandbox purchases, the real `non_subscriptions` answer, Google Play consumption of coin packages, the Edge Functions under Deno, a real Supabase project, a simulator or a phone. The mobile change in `revenuecat.ts` is covered by the mobile type check only; it has no unit test.

## 5.9 Integration, security review and release verification

### Migration order

Production has the first migration only, run by hand and without a migration history. The other 36 files, up to `20270107000000_reward_claims.sql`, are still to be applied, in file-name order and as `docs/PRODUCTION_MIGRATION_PLAN.md` describes. Staging has all 37. Phase 5 and the owner decisions after it add these fifteen; each needs the ones before it:

| Migration | Needs | Rollback |
| --- | --- | --- |
| `20261223000000_achievement_progress.sql` | `20261210000000_verified_sessions.sql` (plays, achievements) | `_down.sql` restores the old progress function |
| `20261224000000_dice_coins.sql` | verified sessions; `20261218000000_accounts.sql` and `20261221000000_account_sync.sql` (it redefines `account_merge` and `private.delete_data` to call the economy hooks) | removes wallets and ledger, restores both functions |
| `20261225000000_shop.sql` | Dice Coins | removes the shop tables and the shop and refund rows of the ledger, so spent coins come back; wallets summed again |
| `20261226000000_rewarded_ads.sql` | Dice Coins, shop (redefines the economy hooks and `coins_for_play`) | removes ad and wheel rows, wallets summed again |
| `20261227000000_coin_purchases.sql` | rewarded ads (redefines the economy hooks again) | removes bought coins: only before packages are on sale |
| `20261228000000_economy_corrections.sql` | coin purchases | guarded (see "Corrections") |
| `20261229000000_achievement_rewards.sql` | economy corrections | guarded |
| `20261230000000_season_published.sql` | achievement rewards | guarded |
| `20261231000000_challenges.sql` | season published | guarded |
| `20270101000000_owner_decisions.sql` | challenges | guarded |
| `20270102000000_standalone_ad_reward.sql` | owner decisions | empties the amount, which hides the offer; nothing paid is taken back |
| `20270103000000_standalone_ad_verified.sql` | standalone ad reward | guarded; lets guests use the standalone ad again |
| `20270104000000_achievement_game_cap.sql` | standalone ad verified | restores 15 games of all games per game day |
| `20270105000000_achievement_games_uncapped.sql` | achievement game cap (replaces its rule) | restores the 15 per game per UTC day |
| `20270106000000_games_10000.sql` | achievement games uncapped | removes `games-10000` only while nobody has unlocked it |

A rollback undoes the newest migration only; to go further back, roll back in reverse order. The PGlite rollback tests do exactly that, and `supabase/tests/migrationChain.test.ts` rolls back every migration after the Phase 3 game catalogue in reverse order and checks that the schema is the one before them. The Phase 3 catalogue migrations (`20261213000000` to `20261217000000`) only add rows to `private.games` and have no rollback, like `20261211000000_new_games.sql` and `20261212000000_cross_out.sql` before them. `supabase/seeds/season-1.sql` is run after the migrations, once the season's start (E9) is set.

### Edge Functions and their order

None is deployed. `admob-ssv` (new, `--no-verify-jwt`) needs `20261226000000_rewarded_ads.sql`. `revenuecat-webhook` and `sync-entitlements` now pay coin packages and need `20261227000000_coin_purchases.sql` before they are deployed with this code (see `docs/PREMIUM_BILLING_SETUP.md`). `delete-account` is unchanged.

### Security review

- New `supabase/tests/grants.test.ts` checks the database after all 26 migrations: a signed-out caller can run only `get_content` and `load_backup` (the two loaders by code that existed before Phase 5); the `private` schema, its tables and functions are out of reach for phones; every public table has row level security; every function pins `search_path`; `ad_reward`, `coin_purchases_record`, `set_entitlements` and `claim_entitlement_sync` are service role only. A temporary bad grant and a table without row level security made it fail, as intended.
- Attack tests per system (PGlite): XP from a modified phone, replayed sessions and two phones (5.1); claims twice, Premium claims without the entitlement, season boundaries (5.2, 5.3); coins set by the phone, double spending, prices sent by the phone, inventory written directly (5.5, 5.6); replayed and forged ad callbacks, another account's ticket, rerolls and stacked multipliers (5.7); replayed purchases, one receipt on two accounts, a purchase paid again after "Delete my data" (5.8).
- Races on a real PostgreSQL 16 server (`supabase/concurrency/run.sh`, throwaway local cluster): 49 of 49, including the same report, claim, buy, ad callback and purchase sent 20 times at once.
- Edge Function handlers (Vitest in Node): RevenueCat webhook authorization, bounded bodies, sync rate limit, AdMob signatures against a generated key. The Deno runtime itself was not run.
- Found and fixed in Phase 5: a release build without ad unit ids showed Google's test ads (5.7); the Premium sheet would have listed coin packages and read a coin purchase as "Premium is on" (5.8). Left open at 5.9 and decided since: refunds of coin packages (E14), sandbox purchases (E15).

### Free and Premium

| | Free | Premium |
| --- | --- | --- |
| XP and Season Pass levels | yes, same caps | same caps; no XP bonus |
| Season Pass Free track | yes | yes |
| Season Pass Premium track | visible, locked | claimable (`season_pass:` is covered by `premium`) |
| Dice Coins from games | yes | yes, no extra coins |
| Prost Shop | buy with coins | same prices, nothing included |
| Rewarded ads | optional | optional; no interstitials, as before |
| Coin packages | yes | yes; Premium grants no coins |
| No Ads | separate purchase | included |

### Release verification still open (Phase 5)

Nothing below has been done; each needs a real service, a simulator or a phone.

- Supabase: apply all 36 migrations to a staging project in order, run the season seed, check the security advisors, and repeat the attack tests there; check that `delete_my_data` and account deletion leave no economy rows except the owner-less purchase records.
- Edge Functions: `deno check` and a deploy to staging of `admob-ssv`, `revenuecat-webhook` and `sync-entitlements`.
- RevenueCat: sandbox purchases of each coin package on iOS and Android in a test project with `credit_sandbox` (E15), the real `non_subscriptions` answer, a restore on a second account, Google Play consumption, a refund on each store and whether Google Play refunds arrive as `CANCELLATION` events (E14).
- AdMob: rewarded units with server-side verification against staging, the post-game ad after several games in a row (no limit), Google's real callback and key rotation, no fill, an ad closed early, Premium and No Ads users watching by choice, and a release build without unit ids showing no ads.
- Store app: simulator and device runs of the Season Pass swipe, the shop, the wheel and coin purchases, English and German.
- From Phase 4, still open: Apple and Google sign-in on real devices, the Deno checks, staging migration and security checks, sync conflicts and deletions on two phones, account linking and recovery against the real Auth server.

### Open decisions

E1 to E15 are decided; what is still open is listed under "Corrections", "Open questions for the owner". Crepet's layout and the Summit proposal stay blocked as before.
