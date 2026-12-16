# Phase 5: progression, Season Pass, Dice Coins, shop, rewarded ads

Branch `claude/phase5-economy`, started from `claude/phase4-accounts` at d62f1d1. Requirements P5-A to P5-I and P6-C in `docs/REQUIREMENTS.md`. This file is the architecture and economy audit (batch 5.0) and the record of each batch after it.

Nothing in this phase is applied to any database, deployed, configured in RevenueCat or AdMob, or built with EAS. The production database still has only `public.boards` and `public.backups` and an empty migration history (read-only check, 2026-12-15), so none of the server code below runs anywhere yet.

## 5.0 Audit

### What exists

| System | Code | State |
| --- | --- | --- |
| Verified sessions and XP | `20261210000000_verified_sessions.sql`: `session_open`, `session_join`, `session_begin`, `session_finish`, `session_settle`; `private.plays`, `private.wins`, `private.xp_ledger` (unique owner and source); caps applied when reading (`private.season_progress`). App: `src/progress/sessions.ts`, called from `Finished.tsx`, `Play.tsx`, `SoloEnd.tsx`. | Implemented and tested locally (PGlite, concurrency harness). Earns no season XP until a `public.seasons` row and its `private.season_rules` row exist. |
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
| Animated cosmetic | 1,200 |
| Card back | 300 |
| Card collection | 800 |
| Deck theme | 1,500 |
| Table theme | 700 |
| Board theme | 1,000 |
| Full theme | 1,800 |
| Small game pack | 1,000 |
| Standard expansion | 2,000 |
| Large expansion | 3,000 |

Coin packages (RevenueCat, verified on the server): 500 for €0.99, 1,500 for €2.99, 4,000 for €5.99, 10,000 for €12.99.

Wheel of Luck: x1 40 %, x2 30 %, x3 20 %, x5 10 % (expected multiplier 2.1).

Multiplier rules: applies only to the Dice Coin reward of the next eligible completed game; never to XP, the first-game bonus, challenge rewards, ad rewards or anything else; does not stack; generated on the server, used once, replay-protected.

Rewarded ads: optional; reward shown before watching; paid only after the ad network confirms completion; nothing on skip, failure or early close; duplicate protection; daily limits; server validation; Premium users may watch. Premium never grants coins. XP and coins never convert into each other. No banner ads. No new interstitial placements.

Season model A (unchanged): 56 days, 40 levels, 9,480 XP, daily cap 1,000, weekly limit 1,800, weekly achievement release 600, player-anchored weeks, 10:00 UTC game day, minimum completion 36 days. Premium €5.99 a month, €39.99 a year, separate No Ads purchase.

### Decisions that could not be recovered

Each is a column in the server's configuration. While it is empty the feature that needs it stays off; the code, tests and screens are finished.

| # | Missing decision | Effect until decided |
| --- | --- | --- |
| E1 | Dice Coins for a rewarded ad | The "watch an ad for coins" offer is off. |
| E2 | Rewarded-ad daily limit and cooldown | Rewarded ads stay off (no ad without a limit). |
| E3 | When the wheel is offered: after a rewarded ad, as the alternative to the ad's fixed coins, or as one daily action choosing a fixed reward or the wheel (the spec lists the last as a proposal) | The wheel is off. The server supports the ad-triggered wheel; the mode is a setting. |
| E4 | How long an unused multiplier lasts | The wheel is off until set (an expiry is part of the approved rules: "use the agreed expiration policy"). |
| E5 | Coins for the three session-length games (Princess Treatment, Who Drinks?, 10/10 But): the table has short, medium and long only | They earn no coins. |
| E6 | Daily and weekly challenge definitions (what the player has to do) | Not implemented. The amounts (15 and 50) are stored. |
| E7 | A daily cap on game coins: none was set. Coins only come from verified games (server clock, minimum length, normal end, 100 sessions a day), so the most one account can earn is bounded by playing time, about 150 coins an hour with back-to-back short games | No cap. Listed as an economy risk. |
| E8 | The concrete shop items. Every existing cosmetic is a Premium item; selling those for coins would change what Premium includes | The shop sells nothing until items are added to the server catalogue with their category; prices come from the category table above. |
| E9 | Season 1 dates and the actual level rewards ("use placeholders until reward definitions are approved") | No season, no XP. A generated seed with placeholder rewards is ready to run once dates are chosen. |
| E10 | 500 and 1,000 game achievement stages (`docs/ACHIEVEMENTS_AUDIT.md`) | Stay blocked, as before. |
| E11 | Whether a verified e-mail account counts like an Apple or Google account for the three "strong" achievements (the approved policy predates e-mail accounts) | Unchanged: Apple or Google only. |
| E12 | RevenueCat product ids for the coin packages | The server maps `prost_coins_500`, `prost_coins_1500`, `prost_coins_4000`, `prost_coins_10000`; the products must be created with these ids (or the mapping changed) before purchases work. |
| E13 | Dice Coins for achievements (the spec lists "approved achievements" as a coin source, without amounts) | Achievements pay XP only. |
| E14 | What happens to bought coins after a store refund (take them back, possibly into a negative balance, or keep them and review) | Found in 5.8. Nothing reacts to a refund: the coins stay. RevenueCat's dashboard lists refunds. |

### Architecture

```
verified game ──▶ private.plays ──┬─▶ xp_ledger (season XP, achievement bank) ──▶ season_progress ──▶ season_claim
                                  └─▶ coin_ledger "play:<session>" (+ "day:<game day>")
rewarded ad ──▶ ad ticket ──▶ AdMob server-side verification (Edge Function) ──▶ coin_ledger "ad:<ticket>"
                                                                            └─▶ multiplier (wheel), used by the next play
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
- Coin purchases are consumables: RevenueCat's REST answer lists them under `non_subscriptions`. A refund does not take coins back. The 5.0 plan said refunds would be logged for review; 5.8 does not build that, because what should happen is a product decision (E14).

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

What was missing is a season. `src/progress/proposal/seasonSeed.ts` writes the SQL for one from model A: 40 levels with the approved curve (120 XP, +6 a level, 9,480 in total), 10 Free rewards (rare at 16 and 24, legendary at 40) and 24 Premium rewards (8 rare, 5 legendary) as placeholders (`{ "item": "free-16", "rarity": "rare" }`), 56 days from one start time, and the `private.season_rules` row with model A's defaults. `supabase/seeds/season-1.sql` is its output with an example start (2027-01-07 10:00 UTC). It is not a migration and is not applied anywhere: running it needs the owner's dates and approval (E9).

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

Migration `supabase/migrations/20261224000000_dice_coins.sql` (rollback in `supabase/rollbacks/`), not applied anywhere.

- `private.coin_rules`: one row with the approved amounts (short 5, medium 10, long 15, first game of the day 5). Session-length games pay nothing until E5 is decided (`session_game` null) and there is no daily cap until E7 is decided (`daily_game_cap` null). The cap is built and tested; setting the column turns it on.
- `private.coin_wallets` (balance, never below zero by a check) and `private.coin_ledger` (append-only, one row per owner and source, `kind` says what paid or took the coins). `private.coin_post` is the only writer: it locks the owner's wallet row, refuses a source posted before (returns null, so retries are harmless) and refuses to go below zero (P0004).
- Coins come from a trigger on `private.plays`: a row there is a verified game (completed, at least the game's minimum length, once per seat, written by `session_finish`). Sources are `play:<session>` and `day:<game day>`. The phone never sends an amount. Merges move plays with an update and pay nothing again.
- `public.coins_mine(p_before)`: balance, 30 changes a page (newest first, the game named for game coins) and the amounts a game pays. Signed-in callers only; no client can write.
- Merge (`private.merge_economy`, called from `account_merge`): the guest's rows move to the account; a row whose source the account already has (the same room game, the same game day) is kept as `merged:<guest>:<source>`, so coins the guest earned and maybe spent stay covered and the balance stays the sum of its rows. Deletion (`private.delete_economy`, from `delete_data`) removes wallet and ledger. Later batches extend these two functions instead of redefining `account_merge` again.
- App: `src/economy/coins.ts` (reads and checks the answer) and `#/hub/coins` (`src/hub/Coins.tsx`, opened from Store): balance, how to earn (only amounts that are set), history with "Show older". English and German. The page loads on demand; it gets game names from Hub, because importing the game registry from the page's own chunk pulled 8 kB of game-end code into the start-up script. Premium grants no coins and the page says so.
- `--good-ink` is now defined (green text that reads on the light background). `.ar-reveal.true` in Arschloch already used it while it was undefined, so its stamp now shows green as intended.

Tests:

- `supabase/tests/diceCoins.test.ts` (13, PGlite): amounts by length class, the day bonus once a game day and again the next, nothing for a session-length game, a rushed or an unfinished game, a repeated report pays once, the cap when set, a modified phone cannot post, read or change wallets, ledgers or rules, each user sees only their own wallet, a source posts once, no overdraft and no negative balance, history paging, merge (rows kept, balance summed, no wallet left for the guest, a guest with nothing), "Delete my data" and account deletion, rollback and reapply.
- `supabase/concurrency/run.sh` on a real PostgreSQL 16 server (a throwaway local cluster with a socket only, every migration applied): 31 of 31, including the new coin checks: 20 identical reports of one game pay one coin row, a room of 8 gets 8 coin rows, 20 spends of 30 at once from 100 coins let exactly 3 through and refuse 17, the same spend sent 20 times takes it once, and every wallet equals its ledger afterwards. This is the first run of the harness in this environment; the earlier 22 checks pass too.
- `src/economy/coins.test.ts` (2), `src/hub/Coins.test.tsx` (4).
- Browser, fake backend, 390 x 844 phone, English and German, web build and store build: opened from Store, balance with the language's number format, four amounts, first page of 30, "Show older" asks for rows older than the last id and adds 4, the button goes, the day row is named, no console errors. 18 of 18 on each build.

Sizes: main web script 708.63 kB (708.19 after 5.4), page chunk 3.91 kB; store build 4,061.58 kB.


## 5.6 Prost Shop

Migration `supabase/migrations/20261225000000_shop.sql` (rollback in `supabase/rollbacks/`), not applied anywhere.

- `private.shop_prices`: the 13 approved category prices (frame 250, avatar 400, background 600, animated 1,200, card back 300, card collection 800, deck theme 1,500, table theme 700, board theme 1,000, full theme 1,800, small pack 1,000, standard pack 2,000, large pack 3,000). An item's price is its category's price; no item carries a price of its own.
- `private.shop_items` (id, category, active): empty, because no shop item has been decided (E8). Adding a row puts an item on sale; setting `active` false takes it off without touching what people own.
- `private.shop_owned` (owner, item, the price paid, when): one row per owner and item.
- The ledger's `kind` now also allows `shop` and `refund`.
- `public.shop_catalog()` lists the active items with their prices and the category prices. `public.shop_mine()` lists the caller's items. `public.shop_buy(p_item)` takes only the item id: the server looks up the price, refuses an unknown or inactive item (P0002), returns "not new" without charging when the item is owned already, and otherwise spends through `private.coin_post` with the source `shop:<item>` (P0004 when the coins are not enough). The wallet lock makes two buys of the same item at once charge once, and two buys of different items never spend the same coins twice.
- Merge: the guest's items move to the account. An item both own is refunded to the account from the guest's purchase (`refund:<guest>:<item>`), so nobody pays twice for one look. Deletion removes owned items with the wallet and ledger.
- Premium does not include shop items: `src/premium/entitlements.ts` has a separate `shop_item:<id>` entitlement that only the server's `shop_mine` list grants. The store app's entitlement message cannot add one (`applyNative` drops `season_item:` and `shop_item:`), and Premium's `grants` rule does not cover it.
- App: `src/economy/shop.ts` (catalogue, buy, owned items; asks for owned items at start only once something was bought on this phone, and forgets them on "Delete my data"). `#/hub/shop` (`src/hub/Shop.tsx`, loaded on demand, opened from Store): wallet (links to the coin history), sections by category, a preview of each look, a price button that opens a confirmation sheet with the balance after or the coins still missing, a disabled buy button when short, success and failure notices (not enough coins, no longer for sale, offline, failed; each says nothing was charged), and Use / In use for owned looks. A shop look shows only if this app version has it in `COSMETICS` with `requires: 'shop_item:<id>'`; items from a newer version are left out. The Collection gallery hides a shop look until it is bought, Premium or not. With no items on sale the page says so.

Tests:

- `supabase/tests/shop.test.ts` (11, PGlite): catalogue and category prices, a buy charges the server price and records ownership, a retry charges nothing, not enough coins changes nothing, unknown and inactive items are refused, a modified phone cannot pass a price (no such parameter) or touch the tables, Premium owns nothing in the shop and gets no coins, merge refunds a double purchase and moves the rest, "Delete my data" removes items, rollback and reapply.
- `supabase/concurrency/run.sh` on a real PostgreSQL 16 server (a throwaway local cluster with a socket only, every migration applied): 37 of 37. New: the same item bought 20 times at once is owned once with one charge and 20 answers, and 5 different 300-coin items bought at once from 750 coins buy 2, leave 150 and refuse 3.
- `src/economy/shop.test.ts` (2, catalogue checks), `src/hub/Shop.test.tsx` (3: categories, only known looks with the server price, gallery hides unbought shop looks), `src/premium/entitlements.test.ts` (+2) and `src/premium/store.test.ts` (+1): Premium never covers `shop_item:`, and the store app cannot grant one.
- Browser, fake backend, 390 x 844 phone, English and German, web build and store build. The build used for this run had two test looks added to `COSMETICS` for the run only (no real look is for sale). Checks: opened from Store, wallet with the server balance, only the looks this app knows in one section, short of coins shows the missing amount with the buy button off, the confirmation names the balance after, one buy call carrying only the item id, success notice, wallet 700, Use then In use, owned again after a reload from the server list, a server refusal (another phone spent the coins) shows in the sheet and reloads the balance with nothing owned, no console errors. 22 of 22 on each build.

Sizes: main web script 710.39 kB (708.63 after 5.5; the shop client starts with the app so bought looks are owned at start), shop chunk 4.54 kB; store build 4,070.65 kB.

Not checked: a real Supabase project; real shop items, since none are decided (E8).

## 5.7 Rewarded ads and the Wheel of Luck

Migration `supabase/migrations/20261226000000_rewarded_ads.sql` (rollback in `supabase/rollbacks/`), Edge Function `supabase/functions/admob-ssv`. Neither is applied or deployed anywhere.

Everything here is off until E1 to E4 are decided. `private.ad_rules` is one row with `ad_coins` (E1), `daily_limit` and `cooldown_seconds` (E2), `wheel` (E3, off) and `multiplier_hours` (E4) all empty, so `ad_offer` offers nothing and `ad_ticket` refuses. The coins offer needs E1 and E2; the wheel needs E2, E3 and E4. `ticket_minutes` (60) is how long a ticket waits for Google's confirmation; it is a technical setting, not an economy value. Of the three wheel modes in E3 only the ad-triggered one is built: the wheel is spun when a "wheel" ad is confirmed. The other two wait for the decision.

How an ad pays:

1. The page asks `public.ad_ticket(p_purpose)` (`coins` or `wheel`). The server checks the rules, the daily limit (counted per game day, which turns over at 10:00 UTC) and the cooldown under a lock on the wallet, and returns a ticket. For `coins` the ticket keeps the amount shown before the ad, so a later change of E1 cannot change what was promised. An open ticket is reused. A wheel ticket is refused while a multiplier is waiting.
2. The page sends the ticket and the account id to the store app, which shows a rewarded ad with them as AdMob's server-side verification data (`customData` and `userId`). The app only reports whether the ad ended (`earned`, `closed`, `unavailable`); nothing on the phone pays.
3. Google calls `admob-ssv`. The function checks the ECDSA signature against Google's published keys (cached for a day, fetched again at most every 10 minutes for an unknown key id), reads the ticket, user and transaction id only from the signed part, and calls `public.ad_reward` with the service role. Bad signatures get 403; a signed callback with unusable fields gets 200 so Google stops retrying.
4. `ad_reward` (service role only) pays once: an unknown ticket, a ticket of another account, a second confirmation, a reused transaction id, an expired ticket and a ticket over the daily limit pay nothing. Coins go through `private.coin_post` with the source `ad:<ticket>` and kind `ad`. A wheel ticket is spun here, on the server, and the result is stored on the ticket, so there is no second spin.
5. The page polls `public.ad_status(p_ticket)` (owner only) until the ticket is confirmed, then shows the coins or turns the wheel to the stored result. The wheel animation never picks a result. If Google has not confirmed after 30 seconds the page says so; a later confirmation still pays and shows in the history.

The wheel: the approved odds x1 40 %, x2 30 %, x3 20 %, x5 10 % are in `private.wheel_odds`, and the page shows them before the ad. The roll uses the first 32 bits of `gen_random_uuid()`. A result above x1 becomes one waiting multiplier per account (`private.coin_multipliers`). It applies once, to the base coins of the next finished game that pays coins, as an extra ledger row `wheel:<ticket>` (kind `wheel`) of base x (multiplier - 1). The first-game-of-the-day bonus is not multiplied. A game that pays nothing leaves the multiplier waiting; an expired one pays nothing. Using it deletes the row in the same statement, so two games ending at once use it once. Multipliers do not stack.

Merge moves tickets; a waiting multiplier moves only when the account has none. "Delete my data" removes tickets and multipliers with the wallet.

Store app (`mobile/`): `src/ads.ts` gains `showRewarded(ticket, userId)` (20-second no-fill timeout, shares the "an ad is showing" flag with the interstitial). `App.tsx` handles the page's `rewarded` message only when the ticket and user are well-formed ids. Premium and No Ads users may still choose a rewarded ad; the interstitial rules and their frequency are unchanged, and no new interstitial placement exists. New variables `EXPO_PUBLIC_ADMOB_IOS_REWARDED` and `EXPO_PUBLIC_ADMOB_ANDROID_REWARDED` (see `docs/STORE.md`). `src/config.ts` now uses Google's test units only in development builds: a release build without a unit id shows no ad of that kind instead of test ads, which fixes the risk noted in 5.0. The `src/ads.test.ts` assertion that banned `RewardedAd` outright is replaced by stricter ones for the approved scope: `RewardedAd.createForAdRequest` appears exactly once, only in `src/ads.ts`; `showRewarded` is called only from the `rewarded` message; the request carries the ticket and user for server verification; banner, rewarded interstitial, app open and native formats stay banned; a release build never falls back to test units.

App: `src/economy/ads.ts` (offer, ticket, native round trip, status polling, wheel angle). The Dice Coins page shows an "Earn more" section only in the store app and only when the server offers something: the reward or the wheel odds before the ad, disabled buttons with the reason at the daily limit or in the cooldown, a waiting multiplier with its expiry, notices for a closed ad, no ad available, not confirmed yet and refused, and a Wheel of Luck sheet that turns to the server's result (no spin with reduced motion). The history names ad, wheel and refund rows.

Deploy notes for later (nothing deployed): `supabase functions deploy admob-ssv --no-verify-jwt` (Google sends no Supabase token; the signature is the check). The function needs `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` like the other functions, and outbound access to `www.gstatic.com`. In AdMob, each rewarded unit needs server-side verification on with the function's URL.

Tests:

- `supabase/tests/rewardedAds.test.ts` (16, PGlite): off by default, each kind off while one of its values is missing, paid once on confirmation with the shown amount kept, replayed and reused transaction ids, another account's ticket and unknown tickets, expiry, the daily limit with two open tickets, the cooldown, a modified phone cannot call `ad_reward` or touch the tables, odds over 20,000 spins within 1.5 points of the approved ones, one spin per ticket with no reroll and no stacking, the multiplier on the next paying game only (a game that pays nothing keeps it waiting; trash 10 + wheel 20 + day 5), x1 leaves nothing and an expired multiplier pays nothing, merge and "Delete my data", rollback and reapply. `supabase/tests/shop.test.ts` now rolls later migrations back first in its rollback test, as a real downgrade would.
- `supabase/functions/_shared/admob.test.ts` (9, run by Vitest in Node with a generated P-256 key): a valid signature pays, a replay gets 200 and the database pays nothing, a changed ticket, user or amount or another key's signature is refused, an unknown key id triggers one fresh key fetch, unsigned calls, broken signatures and other methods are refused, a signed call without a usable ticket is ignored, a database error answers 500, DER signatures with and without leading zeros, and the key cache timing.
- `supabase/concurrency/run.sh` on a real PostgreSQL 16 server (throwaway local cluster, socket only, every migration applied): 46 of 46. New: one ticket confirmed 20 times at once pays once with 19 duplicates; the last place of the day taken by a coins and a wheel ticket at once rewards one and refuses one; a waiting x3 with 10 games ending at once gives one wheel row of 20 and leaves no multiplier.
- `src/economy/ads.test.ts` (3) and `src/hub/Coins.test.tsx` (+4 and new history labels). Mobile: `mobile/src/ads.test.ts` as above, 26 of 26.
- Browser, fake backend and a stand-in for the store app's message bridge, 390 x 844 phone, English and German, web build and store build: the offer shows reward and odds, a closed ad pays nothing and polls nothing, the store app is asked with the server's ticket and the signed-in account, coins appear only after the server confirms, the history row, the wheel stops on the server's x3 and says so, the waiting multiplier hides the wheel, the daily limit turns the button off, no console errors; outside the store app there is no ad section and no ad call. 20 of 20 on each build.

Sizes: main web script 710.39 kB (unchanged), Dice Coins chunk 9.11 kB; store build 4,079.42 kB (4,070.65 after 5.6).

Not checked: a real AdMob rewarded ad, Google's real callback and key rotation, the Edge Function under Deno, a real Supabase project, a simulator or a phone.

## 5.8 Premium integration and coin packages

Migration `supabase/migrations/20261227000000_coin_purchases.sql` (rollback in `supabase/rollbacks/`), not applied anywhere. The Edge Functions `revenuecat-webhook` and `sync-entitlements` gain coin payments; neither is deployed. Premium prices, products, entitlements and the subscription logic are unchanged, and nothing was changed in RevenueCat, App Store Connect or Google Play.

Coin packages:

- `private.coin_packages` holds the approved packages: `prost_coins_500` 500, `prost_coins_1500` 1,500, `prost_coins_4000` 4,000, `prost_coins_10000` 10,000 coins. The prices (EUR 0.99, 2.99, 5.99, 12.99) are set in the stores, and the app shows the store's localized price. The product ids are E12; changing them means changing these rows and the store products together.
- Coins are paid only from RevenueCat's own record. `syncUser` (shared by the webhook and the app's "re-read my purchases" call) now also reads `subscriber.non_subscriptions` from RevenueCat's REST API and passes every one-time purchase with its store transaction id to `public.coin_purchases_record` (service role only). The server pays known packages and skips everything else (No Ads, packs, unknown products, malformed rows).
- `private.coin_purchases` has one row per store transaction, keyed by the transaction id across all accounts. A transaction pays once, as ledger row `iap:<transaction>` with kind `iap`, to the first account that reports it. The webhook and the app's sync can both pass it; a restore or a RevenueCat transfer to another account pays nothing there. A package taken off sale (`active` false) still pays purchases made while it was on sale.
- Merge moves the purchase records with the coins. "Delete my data" removes the coins and keeps the transaction without its owner, so a later sync cannot pay the same purchase again. Sandbox purchases (TestFlight, Google license testers) pay too and are marked `sandbox`.
- Refunds: see E14.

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

No migration is applied anywhere. The production audit found only the `boards` and `backups` tables and no migration history, so every migration from `20261103000000_init.sql` on is still to be applied, in file-name order (26 files). Phase 5 adds the last five; each needs the ones before it:

| Migration | Needs | Rollback |
| --- | --- | --- |
| `20261223000000_achievement_progress.sql` | `20261210000000_verified_sessions.sql` (plays, achievements) | `_down.sql` restores the old progress function |
| `20261224000000_dice_coins.sql` | verified sessions; `20261218000000_accounts.sql` and `20261221000000_account_sync.sql` (it redefines `account_merge` and `private.delete_data` to call the economy hooks) | removes wallets and ledger, restores both functions |
| `20261225000000_shop.sql` | Dice Coins | removes the shop tables and the shop and refund rows of the ledger, so spent coins come back; wallets summed again |
| `20261226000000_rewarded_ads.sql` | Dice Coins, shop (redefines the economy hooks and `coins_for_play`) | removes ad and wheel rows, wallets summed again |
| `20261227000000_coin_purchases.sql` | rewarded ads (redefines the economy hooks again) | removes bought coins: only before packages are on sale |

A rollback undoes the newest migration only; to go further back, roll back in reverse order. The PGlite rollback tests do exactly that. `supabase/seeds/season-1.sql` is run after the migrations, once the season's start (E9) is set.

### Edge Functions and their order

None is deployed. `admob-ssv` (new, `--no-verify-jwt`) needs `20261226000000_rewarded_ads.sql`. `revenuecat-webhook` and `sync-entitlements` now pay coin packages and need `20261227000000_coin_purchases.sql` before they are deployed with this code (see `docs/PREMIUM_BILLING_SETUP.md`). `delete-account` is unchanged.

### Security review

- New `supabase/tests/grants.test.ts` checks the database after all 26 migrations: a signed-out caller can run only `get_content` and `load_backup` (the two loaders by code that existed before Phase 5); the `private` schema, its tables and functions are out of reach for phones; every public table has row level security; every function pins `search_path`; `ad_reward`, `coin_purchases_record`, `set_entitlements` and `claim_entitlement_sync` are service role only. A temporary bad grant and a table without row level security made it fail, as intended.
- Attack tests per system (PGlite): XP from a modified phone, replayed sessions and two phones (5.1); claims twice, Premium claims without the entitlement, season boundaries (5.2, 5.3); coins set by the phone, double spending, prices sent by the phone, inventory written directly (5.5, 5.6); replayed and forged ad callbacks, another account's ticket, rerolls and stacked multipliers (5.7); replayed purchases, one receipt on two accounts, a purchase paid again after "Delete my data" (5.8).
- Races on a real PostgreSQL 16 server (`supabase/concurrency/run.sh`, throwaway local cluster): 49 of 49, including the same report, claim, buy, ad callback and purchase sent 20 times at once.
- Edge Function handlers (Vitest in Node): RevenueCat webhook authorization, bounded bodies, sync rate limit, AdMob signatures against a generated key. The Deno runtime itself was not run.
- Found and fixed in Phase 5: a release build without ad unit ids showed Google's test ads (5.7); the Premium sheet would have listed coin packages and read a coin purchase as "Premium is on" (5.8). Found and left open as decisions: refunds of coin packages (E14), sandbox purchases pay coins (TestFlight and license testers only).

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

- Supabase: apply all 26 migrations to a staging project in order, run the season seed, check the security advisors, and repeat the attack tests there; check that `delete_my_data` and account deletion leave no economy rows except the owner-less purchase records.
- Edge Functions: `deno check` and a deploy to staging of `admob-ssv`, `revenuecat-webhook` and `sync-entitlements`.
- RevenueCat: sandbox purchases of each coin package on iOS and Android, the real `non_subscriptions` answer, a restore on a second account, Google Play consumption, a refund (E14).
- AdMob: rewarded units with server-side verification against staging, Google's real callback and key rotation, no fill, an ad closed early, Premium and No Ads users watching by choice, and a release build without unit ids showing no ads.
- Store app: simulator and device runs of the Season Pass swipe, the shop, the wheel and coin purchases, English and German.
- From Phase 4, still open: Apple and Google sign-in on real devices, the Deno checks, staging migration and security checks, sync conflicts and deletions on two phones, account linking and recovery against the real Auth server.

### Open decisions

E1 to E14 above. While they are open: no rewarded ads and no wheel (E1 to E4), no coins for the three session-length games (E5), no challenges (E6), no daily coin cap (E7), nothing for sale in the shop (E8), no season (E9), the 500 and 1,000 game stages blocked (E10), the strong-achievement rule unchanged (E11), coin packages need their store products (E12), no coins for achievements (E13), refunds leave the coins (E14). Crepet's layout and the Summit proposal stay blocked as before.
