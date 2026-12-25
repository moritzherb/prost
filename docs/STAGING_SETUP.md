# Staging setup (Supabase, RevenueCat, AdMob, EAS)

The owner decided on 2026-12-21 to run all integration and device testing of Prost Hub against a new, dedicated Supabase staging project. This file is the plan for it and records what has been done ("Status"). Every step that creates or changes something outside the repository needs the owner's go-ahead first.

## Ground rules

- The production project `prost` (ref `tjvbycnhkilhvvgmnfki`, eu-west-1, Postgres 17) is never touched: no migration, no setting, no secret, no Edge Function, no SQL. Its migration history stays empty until the production plan in `docs/PRODUCTION_MIGRATION_PLAN.md` is approved.
- Staging has its own project ref, database password, anon key, service role key, Edge Function secrets and Auth settings. Nothing is copied from production.
- Every Supabase CLI command names the staging project explicitly (`--project-ref ogbcrkazhvsjiiuxuiay` or `--db-url` with the staging host). Before each command, check that the ref is not `tjvbycnhkilhvvgmnfki`. Do not run `supabase link` in a checkout that is or was linked to production.
- Rewarded ads and Season 1 stay off in staging. Challenges are switched on there only while they are being tested, then off again (see "Decisions").
- Purchases are RevenueCat sandbox only (TestFlight, Apple sandbox testers, Google license testers). Ads are Google test ads only. No live monetization.
- The EAS `production` environment, the GitHub Actions variables of the website deploy and the production RevenueCat and AdMob configuration are not changed.

## What exists today

Checked read-only through the Supabase connection on 2026-12-21: one organization with two projects, `prost` (production) and `prost-hub-staging` (ref `ogbcrkazhvsjiiuxuiay`, eu-central-2, Postgres 17), which the owner created that day. The owner confirmed the staging ref against the dashboard.

The apply procedure was rehearsed on a throwaway local PostgreSQL database with the Supabase CLI 2.122.1 (`supabase db push --db-url ...`): all 36 migrations applied in file-name order and were recorded in `supabase_migrations.schema_migrations`, a second push reported "Remote database is up to date", and after the seed `public.seasons` held `s1` with `published = false`, `private.ad_rules.enabled` and `private.challenge_rules.enabled` were false, and `private.purchase_settings` was `production` / `credit_sandbox = false`. Setting `credit_sandbox = true` there failed with `purchase_settings_no_sandbox_in_production`, as intended. The local server was Postgres 16; staging will be Postgres 17 like production.

## Status (2026-12-21)

Done in staging, setup steps 1, 3, 4, 7 and the first statement of step 5:

- `20270108000000_session_seat_codes.sql` and `20270109000000_room_challenge_participants.sql` on 2026-12-22, the 38th and 39th migration, see "Fourth round".
- `20270107000000_reward_claims.sql` on 2026-12-22, the 37th migration, applied unchanged in one transaction (MD5 checked by the database) after a backup that was restored and compared locally.
- The first 36 migrations, recorded under their file versions. The files were uploaded unchanged and applied in file-name order in one transaction, after the database had checked their MD5 sums, because the cloud session cannot open a Postgres connection for `supabase db push`. Tables, columns, constraints, indexes, policies, functions and grants match a local database built with `supabase db push`. The only difference is `public.rls_auto_enable()` and its event trigger, which Supabase adds when "automatic RLS" is chosen for a new project.
- Season 1 seed, unpublished. Rewarded ads and challenges are off.
- `private.purchase_settings` is `staging` with sandbox credit on.
- `admob-ssv`, `delete-account`, `revenuecat-webhook` and `sync-entitlements` are deployed and refuse calls without a valid signature, token or Authorization value. A successful call has not been tested.
- `admob-ssv` and `revenuecat-webhook` were deployed again on 2026-12-23 (version 2, corrections AD-1 to AD-3 and DB-6 of `docs/AUDIT.md`). The downloaded files matched the local ones byte for byte, forged calls were refused, and wallets, ledger, tickets, purchases and refunds were unchanged. No setting was added or changed: ads stay off, and without `ADMOB_SSV_UNITS` no ad callback pays (whether it exists cannot be listed from here; nobody has recorded setting it). `delete-account` and `sync-entitlements` were left as they were.

- Auth settings read on 2026-12-21, 22:20 UTC: anonymous sign-ins on, manual linking on (the link endpoint refuses only because Google is not configured), "Confirm email" on. The owner had set them; nothing had to be changed.
- First test round, see "Test results".

Open: the e-mail templates and SMTP (postponed until the owner buys the domain, before launch), Apple and Google providers, the administrator row (step 5), the RevenueCat project and secrets (steps 6 and 8, not started), EAS variables (step 10), and the unticked checklist items.

Production was read again afterwards: no migration history, only `boards` and `backups`, no Edge Functions.

## What the owner provides

| Item | Why | Where it goes |
| --- | --- | --- |
| Staging database password | `supabase db push` | Owner's password manager only, never the repository or a chat |
| A RevenueCat project for staging, with the iOS and Android apps added and sandbox purchases on | Keeps sandbox purchases and the staging webhook away from production | RevenueCat |
| The staging RevenueCat public SDK keys (iOS, Android) | The store app's purchases | EAS `preview` and `development` environments |
| The staging RevenueCat secret API key (v1) and a new random webhook Authorization value | `sync-entitlements` and `revenuecat-webhook` | Staging Edge Function secrets |
| Google OAuth client ids (web client id, iOS client id, iOS URL scheme) | Google sign-in; the existing clients can be reused, they hold no secret here | Staging Auth provider and EAS `preview` / `development` |
| Apple bundle id `com.moritzherb.prost` with the Sign in with Apple capability | Native Apple sign-in; the bundle id is the token audience | Staging Auth provider |
| Optional: an SMTP sender for staging | Supabase's built-in sender allows only a few e-mails an hour, which limits sign-up tests | Staging Auth settings |
| The App Store Connect and Play Console coin products `dice_coins_500`, `dice_coins_1500`, `dice_coins_4000` (and any further package rows) in a sandbox-testable state | Coin purchase tests | Stores and the staging RevenueCat offering |
| Sandbox tester accounts (Apple) and license testers (Google) | Purchases without real money | Stores |

## Setup steps, in order

1. **Project (created by the owner).** `prost-hub-staging`, ref `ogbcrkazhvsjiiuxuiay`. Compare the ref with the dashboard, and before every operation confirm that it is not `tjvbycnhkilhvvgmnfki`.
2. **Auth settings (staging only).** The list follows `docs/PHASE4_ACCOUNTS.md`, "What the project owner has to set in Supabase":
   - Anonymous sign-ins on. The app makes the guest with the first game, or when a page that needs the server is opened before that, not on the first start.
   - E-mail provider on, "Confirm email" on; the sign-up, magic link / sign-in, e-mail change and recovery templates contain `{{ .Token }}` (the app uses six-digit codes, not links).
   - "Enable manual linking" on (needed for `linkIdentity`).
   - Apple provider on, client id `com.moritzherb.prost` (native sign-in, no web flow).
   - Google provider on, with the web client id and the iOS client id as authorized client ids, and "Skip nonce check" on: the app cannot give Supabase a nonce for Google (`docs/PHASE4_ACCOUNTS.md`, 4.3).
   - Custom SMTP and the four templates: later. The owner buys a domain and sets up a transactional e-mail service before launch.
3. **Migrations.** From a clean checkout of `claude/dice-rewards` (or main once the stack is merged):

   ```bash
   supabase db push --db-url "postgresql://postgres:<staging-db-password>@db.ogbcrkazhvsjiiuxuiay.supabase.co:5432/postgres"
   ```

   The direct host is IPv6 only by default. On an IPv4 network, use the "Session pooler" connection string from the dashboard instead.

   On an empty project the CLI lists the 37 files from `20261103000000_init.sql` to `20270107000000_reward_claims.sql` and applies them in that order. Running it a second time must say the database is up to date. (This repository has no `supabase/config.toml`; `supabase init` creates one locally if the CLI asks for it. Do not commit it with a project ref in it.)
4. **Season 1 seed.** Run `supabase/seeds/season-1.sql` once in the staging SQL editor (or with `psql` against the same URL). It inserts `s1` without `published`, so it stays unpublished. Do not run `update public.seasons set published = true`.
5. **Staging-only database settings.**

   ```sql
   -- Sandbox coin packages pay coins in staging only (E15). The database refuses this while environment is 'production'.
   update private.purchase_settings set environment = 'staging', credit_sandbox = true;
   -- The tester's staging account, for the refund and merge review screens (after it has signed up in a staging build).
   insert into private.admins (user_id) values ('<staging user id>');
   ```

   Leave `private.ad_rules.enabled`, `private.challenge_rules.enabled` and `public.seasons.published` false.
6. **Edge Function secrets (staging).** `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` and `SUPABASE_SECRET_KEYS` are provided by Supabase. Set only:

   ```bash
   supabase secrets set --project-ref ogbcrkazhvsjiiuxuiay REVENUECAT_WEBHOOK_AUTH='Bearer <new random value>' REVENUECAT_SECRET_API_KEY='<staging RevenueCat secret key>'
   ```

7. **Edge Functions (staging), after step 3.**

   ```bash
   supabase functions deploy sync-entitlements --project-ref ogbcrkazhvsjiiuxuiay
   ```

   ```bash
   supabase functions deploy delete-account --project-ref ogbcrkazhvsjiiuxuiay
   ```

   ```bash
   supabase functions deploy revenuecat-webhook --no-verify-jwt --project-ref ogbcrkazhvsjiiuxuiay
   ```

   ```bash
   supabase functions deploy admob-ssv --no-verify-jwt --project-ref ogbcrkazhvsjiiuxuiay
   ```

   `revenuecat-webhook` and `admob-ssv` check their own Authorization value or Google signature, so JWT checks are off for them only.
8. **RevenueCat (staging project).** Entitlements and products as in `docs/PREMIUM_BILLING_SETUP.md`. Webhook URL `https://ogbcrkazhvsjiiuxuiay.supabase.co/functions/v1/revenuecat-webhook`, Authorization exactly the `REVENUECAT_WEBHOOK_AUTH` value. No webhook from the production RevenueCat project points at staging, and none from staging points at production.
9. **AdMob.** No change. A development build (`__DEV__`) uses Google's test units. A preview build is a release build and shows no ads unless `EXPO_PUBLIC_ADMOB_*` is set, so those stay unset in the preview environment. Google's test units have no server-side verification URL, so the `admob-ssv` payout path can only be checked with AdMob's "Verify URL" test callback or with a staging-only ad unit (see "Decisions").
10. **EAS environments `preview` and `development`.** `preview` needs nothing: its address and key are in `mobile/eas.json`. For `development`, set the variables in the next section. Check first that nothing in these two environments is used by a production build: the `production` profile in `mobile/eas.json` reads only the `production` environment.
11. **Web (staging).** Build locally with the staging values and serve it locally; the website deploy (`.github/workflows/deploy.yml`) and its GitHub variables stay on production.

## Environment variables

### Web (local staging build)

| Variable | Staging value |
| --- | --- |
| `VITE_SUPABASE_URL` | `https://ogbcrkazhvsjiiuxuiay.supabase.co` |
| `VITE_SUPABASE_ANON_KEY` | staging anon (publishable) key |
| `VITE_RELAY_SERVERS` | unset: rooms then run over the staging project's Realtime (`src/net/RoomProvider.tsx`), so "Allow public access" has to be on there |
| `VITE_CAPTCHA_PROVIDER`, `VITE_CAPTCHA_SITE_KEY` | unset: no CAPTCHA in staging until it is tested before launch (`docs/CAPTCHA.md`) |

```bash
VITE_SUPABASE_URL=https://ogbcrkazhvsjiiuxuiay.supabase.co VITE_SUPABASE_ANON_KEY=<staging anon key> npx vite build --outDir dist-staging
```

### iOS and Android (EAS `preview` and `development` environments)

`eas-build-post-install` runs `npm run build:app` inside the EAS build, so the web variables must be in the EAS environment too.

**`preview` is the test app for both phones.** `mobile/eas.json` holds its address and public key, and they win over values stored at Expo. `vite.config.ts` (`previewProblems`) stops the build if they are not staging's, or if any other `VITE_*`, `EXPO_PUBLIC_*` or `ADMOB_*` value is set: CAPTCHA, other room servers, advertisements and RevenueCat too. When the staging RevenueCat project exists, its two keys have to be allowed there first. The table is for `development`, which is not checked.

**`testflight` is the same test app for TestFlight** (iPhone only). It extends `preview`, so it has the same address, key and check; only the way to the phone and its own build number differ. The check covers every EAS profile except `production` and `development`, also one that is added later.

**Sign-ins stay apart.** The staging app replaces the store app on a phone and may find its data, or the other way round. Staging keeps its sign-in in `prost:cloud-auth-staging`, production in `prost:cloud-auth`, and neither goes into a backup or the account sync (`src/net/stagingSession.test.ts`). Players, settings and local stats stay apart too: each app's page has its own address and so its own storage, and the copy the app keeps of it is a file per environment (`mobile/src/storage.ts`, `mobile/src/storage.test.ts`).

| Variable | Staging value |
| --- | --- |
| `VITE_SUPABASE_URL` | `https://ogbcrkazhvsjiiuxuiay.supabase.co` |
| `VITE_SUPABASE_ANON_KEY` | staging anon key |
| `VITE_CAPTCHA_PROVIDER`, `VITE_CAPTCHA_SITE_KEY` | unset |
| `EXPO_PUBLIC_REVENUECAT_IOS_KEY` | staging RevenueCat iOS public key (`preview`: refused for now) |
| `EXPO_PUBLIC_REVENUECAT_ANDROID_KEY` | staging RevenueCat Android public key (`preview`: refused for now) |
| `GOOGLE_WEB_CLIENT_ID` | Google web client id |
| `GOOGLE_IOS_CLIENT_ID` | Google iOS client id |
| `GOOGLE_IOS_URL_SCHEME` | reversed iOS client id |
| `ADMOB_IOS_APP_ID`, `ADMOB_ANDROID_APP_ID` | unset: `app.config.ts` then uses Google's test app ids |
| `EXPO_PUBLIC_ADMOB_*` (4) | unset |
| `IOS_BUNDLE_ID`, `ANDROID_PACKAGE` | unset (the store products and Sign in with Apple belong to `com.moritzherb.prost`) |
| `EXPO_PUBLIC_APP_STORE_ID` | unset or the production id (only opens the store page; `preview`: unset) |

No variable is needed for the room links, they follow `VITE_SUPABASE_URL`. In a staging build "Invite friends" and the link to the privacy policy show the address that does not exist; that is intended.

A staging build installed on a phone replaces a store install of Prost with the same bundle id. Use test phones.

### Edge Functions (staging secrets)

| Secret | Value |
| --- | --- |
| `REVENUECAT_WEBHOOK_AUTH` | `Bearer <new random value>`, different from any production value |
| `REVENUECAT_SECRET_API_KEY` | staging RevenueCat secret key (v1) |
| `APPLE_TEAM_ID`, `APPLE_KEY_ID`, `APPLE_PRIVATE_KEY`, `APPLE_CLIENT_ID` | only with Apple sign-in, all four or none: team id, id and text of a "Sign in with Apple" key (.p8), and `com.moritzherb.prost`. `delete-account` uses them to revoke Apple's access |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_SECRET_KEYS` | set by Supabase, not by hand |

## Verification checklist (staging)

Each item needs a staging build on a test phone or the local staging web build. SQL checks run in the staging SQL editor.

**Accounts and authentication**

- [x] The first game, or opening Achievements before it, creates an anonymous user (`auth.users.is_anonymous = true`); the first start alone does not. The guest survives a reload and a browser restart.
- [ ] E-mail sign-up with a code turns the guest into an account with the same id; a password can be set and used.
- [ ] Forgot password sends a code and sets a new password.
- [ ] Sign in with Apple (iPhone) and Google (iPhone, Android) link to the guest; the same identity on a second phone signs in and merges the second guest (`private.merge_tickets` used once).
- [ ] Username: availability check, set, rejection of a taken or reserved name.
- [ ] Logout starts a new guest; "Delete my data" and account deletion (`delete-account`) leave no rows for the user except owner-less purchase records.

**Achievements and XP**

- [x] A finished game opens and closes a session (`session_open`, `session_finish`) and adds a row to `private.plays`.
- [x] `first-game` unlocks once with its XP in `private.xp_ledger`; replaying the same session adds nothing.
- [ ] A guest's progress follows the account after an upgrade and after a merge.

**Dice economy and shop**

- [x] A game pays its game coins once (`private.coin_ledger`), and `private.coin_wallets` equals the ledger sum.
- [x] `coins_mine` and the coin history screen show the same balance.
- [x] Shop: `shop_items` is empty (E8), so the app says that nothing is on sale. No test item is added (see "Decisions").

**Challenges**

- [x] With `challenge_rules.enabled = false`, `challenges_mine` offers nothing.
- [ ] Challenge test, staging only: `update private.challenge_rules set enabled = true;`, then finish games, claim a daily (done) and a weekly challenge (so far only with fixtures) once each (a second claim pays nothing) and check that the reward is in `private.coin_ledger`.
- [ ] Daily and weekly resets: check on the phone after the period ends in UTC.
- [x] After the test: `update private.challenge_rules set enabled = false;`, then confirm that it is false and that `challenges_mine` offers nothing.

**Purchases (RevenueCat sandbox)**

- [ ] Premium and No Ads: buy, restore on a second phone (TRANSFER), cancel, expiry; `public.entitlements` follows RevenueCat.
- [ ] A coin package pays once (`private.coin_purchases.credited_at` set, ledger row `iap:<transaction>`), a restore on another account pays nothing, a refund shows in `private.coin_refunds`.
- [ ] A webhook call with a wrong Authorization value gets 401.

**Sync**

- [ ] Two phones on the same account: settings and counters merge (`sync_push`, `sync_pull`, `private.account_data`), nothing is counted twice.
- [x] Backup code save and restore (`save_backup`, `load_backup`).

**Still off**

- [x] `20270107000000_reward_claims.sql` (2026-12-22): finish a game, restart the app before collecting, collect on the home screen; two clients of one player at once; collecting while offline. Results below.
- [ ] The same with a real rewarded ad and AdMob's signed callback, on phones, once a staging ad unit exists.
- [ ] With the staging ad unit, on both phones: wheel, ad to the end, total paid by AdMob's real callback; ad closed early; no ad available; app sent to the background and restarted during the ad; Collect while the callback is on its way.
- [ ] No rewarded ad offer, no wheel, no standalone ad in the shop (`ad_rules.enabled = false`).
- [ ] No Season Pass screen with an active season (`s1` unpublished, `season_current` returns nothing).

## Test results (2026-12-21, 22:20 to 22:40 UTC)

**Real staging, over HTTPS with the app's public key**

- Guests: sign-in, saved sign-in read back, token refresh. Guests are refused friends, stories, account sync and usernames (`P0003`). A merge ticket can be made, and a guest cannot redeem one.
- Sessions: a game under the minimum length, an unknown game and a second report of the same game pay nothing. A 15-minute Quiz Board paid 15 + 5 coins.
- A room session with three guests (join, begin only by the host, no late join, 126 seconds, finish) gave each `first-game`, `room-first` and 5 + 5 coins.
- Challenges, switched on for under a minute: the daily challenge was claimed with the button in the web app (+15); a second claim and six at once paid nothing; an unfinished weekly one and another player's claim were refused.
- Backup save, load by code, the limit of one sync a minute, and "Delete my data".
- Other users' rows, the `private` schema and the server-only functions are closed to a guest. `delete-account` accepts a real token and refuses a guest (403), so deletion of a real account is still untested.
- The real web app, built with the staging values, in Chromium in English and German: guest, a full game of War, coins on the end screen, Dice Coins, Achievements, shop and profile pages, reload and restart. It contacted only the staging project.

**Real staging database, invented rows, rolled back at the end.** These facts take weeks or need confirmed accounts.

- All eight game-count achievements (1, 10, 50, 100, 250, 500, 1000, 10000 games): locked one game short, unlocked at the count, XP granted once, 500 XP for `games-10000`. The wallet equalled the ledger.
- `weekly-wins-2`: refused with one win, 50 coins with two, once only. With the claim and the plays moved back a day or a week, the challenge is open again at 0.
- Friends (request, accept), account sync with an outdated second phone, the 100 coins for a confirmed account, a guest merged into an account (coins, plays, ticket valid once), username.

**Found and fixed:** at the end of a game the app sent "finish this session" and "open the next one" at the same time. When the second arrived first, the server gave up the finished game and it paid no coins, XP or progress. This happened in one of the first two browser runs. The report now goes first (`src/progress/sessions.ts`); the repeated runs passed, one of them with the report held back by 1.5 seconds.

**Known limits of the app, not changed**

- (Changed since: the first game now makes the guest, see the second round below.)
- (Changed since: rooms open one session for all phones, see "Outstanding before launch".) Room games are reported as one-phone games on each phone (in the first round they were not reported at all, found later), so room achievements and the challenges `daily-room-1`, `weekly-room-5` and `weekly-wins-2` cannot be finished in the app. Do not switch challenges on for players before the app opens room sessions.

**Not tested:** e-mail codes, confirmation, password reset and e-mail change (need SMTP); Apple and Google; purchases and `sync-entitlements` or `revenuecat-webhook` with a valid call (need RevenueCat); ad callback and payout; rooms between phones (the relays are not reachable from the cloud session); a real change of day or week; anything on a phone.

## Second round: the automatic guest (2026-12-21, evening, UTC)

**Real staging, the real web app in Chromium, English and German, a new installation each time**

- Opening the app and a game's setup make no guest. The first game (War) makes exactly one and opens its session; no other page was opened. After about five minutes it paid 10 + 5 Dice Coins and the wallet shows 15.
- Sign-in refused for the first seconds of the game: tried again in the background, one guest, the game paid.
- Offline for the whole game: the player is told that it was not counted, no guest is made.
- Two tabs starting a game at the same moment: one guest.
- A saved sign-in that cannot be refreshed (503): no second guest, the sign-in is kept and works again afterwards.
- A room game of Speed on two phones (two browser contexts; the messages between them went through a relay in the test, not a public one): no guest in the lobby, then one guest and one session on each phone, and each was paid 5 + 5 Dice Coins.
- Read-only check afterwards: one anonymous user per test installation, wallets equal the ledger, challenges and ads off.

**Fake backend, Chromium:** each of the 31 one-phone games, clicked through at random, makes one guest and opens one session per game. The reward, wheel, shop, achievement and challenge pages passed as before.

**PGlite only:** the cleanup of abandoned guests. It has not been run on staging.

**Not tested:** a phone, the store app's WebView, Supabase's own limit on anonymous sign-ins, and the upgrade by e-mail, Apple or Google end to end.

## Third round: collecting rewards (2026-12-22, 05:10 to 05:20 UTC)

Migration `20270107000000_reward_claims.sql`, applied with the owner's approval for staging only.

Before: 36 migrations, functions identical to the repository, ads, challenges and Season 1 off. The Free plan has no downloadable backups, so every row of the 50 `public` and `private` tables, the auth users' ids, the sequences and the old functions were exported. Loaded into a local database, all 50 tables matched by checksum. The owner has the file; it is not in the repository.

After: 37 migrations; the ten intended functions changed or were added and no other; the wallets and the ledger were unchanged. `private.game_rewards` has no row level security, like the 36 private tables in all: `anon`, `authenticated` and `service_role` have no right on the table and no use of the schema. The new functions are closed to `anon`, `ad_reward` answers only the service role, the helpers nobody but the owner role. The security advisors report two more entries, `rewards_waiting` and `rewards_collect`, for signed-in players, as for every function of the app.

| Check | How | Result |
| --- | --- | --- |
| Whole War game, app closed before collecting, reload, collect offline, collect with a double tap | Browser with the real app, English and German | 15 waiting, 15 paid once, nothing left. The first panel check failed in both languages because it looked for the button inside the wrong element; the button was there and worked |
| Collect: one, again, all, another player's, none, 51, not signed in | API as test guests | 23 of 23 checks, with the ones for permissions and a forged AdMob callback (403) |
| Real Speed game, second client of the same player | API | Waiting on both, both collect at once, paid once |
| 12 rewards, 20 collects of each at once | API, two clients | Each paid once |
| Multiplier: 31 confirmed tickets (x2, x3 and x5 all present) | `ad_reward` as the service role | Base x multiplier each time, 60 of 60 replays refused |
| Late, reused, foreign and unknown callbacks; a callback after collecting | The same | Nothing paid, the uncollected reward stays |
| 12 rewards, 4 collects against the callback at the same moment | API against committed callbacks | 6 won by collecting, 6 by the ad, never both, balance exact |
| Merge and deletion with waiting rewards | Rolled back | 1060 + 80 waiting = 1140; nothing left after a deletion |

The ad callbacks were simulated: no ad was shown and AdMob signed nothing. `ad_rules.enabled` was true only inside one transaction that set it back before it was committed. The finished games of three test guests were inserted by SQL; their rewards came from the real trigger. Test data left behind: six guests, 73 test games (70 inserted, 3 played), seven waiting rewards.

### Rollback, not run on staging

The first version of the file was rehearsed on the local copy of staging: it paid the 35 rewards waiting there and restored the old functions exactly, but it could lose the reward of a game that finished while it ran. The file has changed twice since. The present version has run on local test databases only (PostgreSQL 16 and 17), not on a copy of staging's data.

What it does now:

- It takes its locks on `private.plays`, `coin_wallets`, `coin_ledger`, `ad_tickets` and `game_rewards` before it reads the first reward. It takes all five without waiting, or lets go and tries again for up to 10 s, because a plain `lock table` deadlocked with players' calls in the test.
- After that every step has a limit, 2 s for any other lock and 5 s for any statement, because the API ends a player's call after 8 s. 20,000 rewards of 5,000 players took about 2 s on a local server; 100,000 went over the limit, and nothing was changed.
- It refuses (55000) while `supabase_migrations.schema_migrations` holds a newer version. A change made outside the migrations is not noticed, and a database without that table only gets a notice.
- Any error undoes everything.

What it does not bring back: a ticket refused as `collected` becomes `expired` (staging has seven), because the old rules do not know the first word. The rewards themselves become ledger rows and are not offered again if the migration is applied once more.

What players notice:

- A finish, sign-in merge, deletion or purchase that arrives meanwhile waits and then goes through. The app keeps a finish that failed and sends it again.
- A collect that arrives meanwhile gets an error; the rollback has already paid that reward.
- An ad confirmation that arrives meanwhile fails and is answered with 500. Google documents up to five more tries, one second apart. If none of them gets through, the player keeps the game's coins and loses the wheel's part.
- A player who collected without the ad and whose ad is confirmed only after the rollback gets the wheel's part as well: the old rules pay it. Never more than base x multiplier.
- Afterwards the current app finds no `rewards_waiting` and shows no panel; games are paid at once, as before.
- Games that were collected together before the rollback keep one common time in the ledger, so `game_reward` can show one day bonus for several of them. That comes from the migration, not from the rollback, and no balance is affected.

Regression tests: `supabase/concurrency/run.sh`, scenarios 33 to 39. The first version fails scenario 33. The second (`679a042`) fails 33 for the day bonus shown and 37 because it waited for `coin_ledger` while it held the other locks.

### Running the reward claims rollback

Only with the owner's approval for that one project, and with a backup of the `private` tables that has been restored somewhere and compared.

1. Check the project ref in the connection against the approved one. Put the connection in a `pg_service.conf` entry or type the password when asked; never write it into a command. Use a direct or session mode connection (port 5432) as `postgres`, the owner of the tables.

2. If ads are on, switch `private.ad_rules.enabled` off and wait `ticket_minutes`: no confirmation is then under way.

3. Look first. `waiting` should be well below 20,000 (above that, ask for a maintenance window and a higher limit in the file), `newer` must be 0:

   ```sql
   select (select count(*) from private.game_rewards) as waiting,
          (select coalesce(sum(coins + day), 0) from private.game_rewards) as coins_waiting,
          (select coalesce(sum(balance), 0) from private.coin_wallets) as coins_in_wallets,
          (select count(*) from supabase_migrations.schema_migrations where version > '20270107000000') as newer;
   ```

4. Run the file. `ON_ERROR_STOP` matters: without it `psql` ends with exit code 0 even when the rollback failed.

   ```bash
   psql "service=<the approved project>" -X -v ON_ERROR_STOP=1 -f supabase/rollbacks/20270107000000_reward_claims_down.sql && echo "rollback committed"
   ```

   Without the last line it did not happen and nothing has changed. "rewards are in use" or a timeout: run it again, at a quieter time. If the connection broke, step 5 tells whether it was committed.

5. Verify before touching the history. `rolled_back` must be true, `uneven` 0, and `coins_in_wallets` the two sums from step 3 together, plus what players earned and minus what they spent since:

   ```sql
   select to_regclass('private.game_rewards') is null and to_regprocedure('public.rewards_collect(uuid[])') is null as rolled_back,
          (select coalesce(sum(balance), 0) from private.coin_wallets) as coins_in_wallets,
          (select count(*) from private.coin_wallets w where balance <> (select coalesce(sum(amount), 0) from private.coin_ledger l where l.owner = w.owner)) as uneven;
   ```

6. Decide what `supabase db push` should do next, then remove the history row. It removes nothing while the rollback has not happened, and must answer `DELETE 1`:

   ```sql
   delete from supabase_migrations.schema_migrations where version = '20270107000000' and to_regclass('private.game_rewards') is null;
   ```

   - Row removed, migration file still in `supabase/migrations`: the next `supabase db push` applies the migration again and rewards wait again. To stay rolled back, take the file out of the branch that is pushed first.
   - Row kept: `supabase db push` reports the database as up to date although the migration is undone, and later migrations build on something that is not there.
   - Row removed before a successful rollback: the next push tries the migration again and stops at the table that already exists. The condition above prevents this.

7. Supabase tells its API about dropped functions by itself. If calls still fail after a minute, run `notify pgrst, 'reload schema';`. Switch ads on again if step 2 switched them off.

## Fourth round: room sessions and room challenges (2026-12-22, 08:45 to 08:58 UTC)

Migrations `20270108000000_session_seat_codes.sql` (38) and `20270109000000_room_challenge_participants.sql` (39). Applied with the owner's approval for staging only.

| | 38 | 39 |
| --- | --- | --- |
| Does | Adds a random code to every seat, `public.session_seat` and a trigger that turns a code into its account | Replaces `private.challenge_progress` (only the room metric changes) and `public.challenge_claim` (one line: it takes the player's lock) |
| Needs | 9 (`session_seats`) | 9 (`real_participants`) and 31 (the present challenge functions). Not 38 |
| Changes rows | Fills the new column of `private.session_seats` | None |
| Locks | `private.session_seats` for the moment of the change | None that players notice |
| Rollback | Removes the three things again. Winners already stored are accounts and stay. The app then names no winner | Brings back the earlier two functions. No data. Challenges must stay off afterwards |

MD5 sums of the files: 38 `21e8b5634ebbc712d46af3a7a013179d`, rollback `f0a816a8769fa89a6d0c14997b3b1988`; 39 `07d066554a3b69715a2fc7d1cec0dbe1`, rollback `dd5bcabd3d47164beaa1c581422485b3`.

Before: 37 migrations, all 123 functions identical to the repository, ads, challenges and Season 1 off, wallets equal to their ledgers. The 54 seats and the two functions that change were exported; the copy's checksum matches the server's.

Each file was applied unchanged in one transaction that first checked the environment, the switches, the migration history and the file's MD5 sum. After 38: 125 functions as in the repository, 54 different codes, every other column of the seats unchanged. After 39: the two functions as in the repository, nothing else. Old seats, games and the ledger have the same checksums before and after everything below.

| Check | How | Result |
| --- | --- | --- |
| A room of two and one of four, 125 s of real time, winner named by code | API, eight new test guests | 22 of 22. The five seats that named the winner hold the winner's account, one of them sent the account id as an older app does. The sixth sent a code of the other room, which names nobody |
| Outsider, late join, forged room id, tables over the API, not signed in | The same | Refused, no game, no reward |
| Challenges for players | The same | Empty list, claim refused |
| Real room of two claims 15 each, once; weekly refused after one room; outsider and latecomer refused; five rooms alone count as games but not as room games; guest and account that both claimed keep one reward after the merge; a room with one's own guest stops counting | SQL with the players' database role, in one transaction that ends in an error on purpose | 19 of 19. The same test without 39 fails for the rooms alone and for the own guest (local) |
| Nothing kept from that transaction | Read afterwards | Challenges off, the same nine challenges active, no ledger row, no user |
| Security advisors | | One new entry, `session_seat`, for signed-in players, as for every function of the app |

Challenges were on only inside that transaction, so no player could see them. In it, the games' start was set 20 minutes back. No win was paid: that needs three accounts that are at least seven days old. Test data left behind: eight guests, two rooms with six seats, six games, six waiting rewards of 10 Dice.

Not tested here: a phone, the app itself against these two migrations on staging, and claims and merges at the same moment (locally only, `supabase/concurrency/run.sh`).

Going back: the rollback file, newest first, then its version out of `supabase_migrations.schema_migrations`. That is a separate approval. The rollback of 37 refuses while 38 or 39 are recorded.

## Fifth round: late calls (2026-12-22, 10:04 to 10:12 UTC)

`20270110000000_late_calls.sql` applied unchanged in one transaction (MD5 checked by the database) as the 40th migration. Afterwards the eight functions, their rights and `private.merged_guests` matched a local database built from the files, and no existing row and no other function had changed.

| What | How | Result |
| --- | --- | --- |
| Shop, merge ticket, sync: 20, 10 and 20 identical requests at once, 40 changes while a phone keeps pulling, retries, refusals, closed functions and table | API, ten new test users | 14 of 14 |
| Purchase, shop purchase and refund during a merge; two syncs at once; both deletions while a game ends; retries | API clients against one SQL session that held the locks until the clients waited | All as intended, no deadlock, every wallet equals its ledger |

The accounts were guests whose `is_anonymous` was switched off by SQL, and purchases and refunds were recorded by SQL as the database owner.

**Not tested here:** RevenueCat and the Edge Functions, two purchase or refund reports at the same instant (one SQL session at a time from the cloud container; tested locally), a purchase for a merged guest after its account was deleted, the retry of a half-finished account deletion with the e-mail address, the rollback, a phone.

Left behind: ten test users, their rows (transactions `lc40-...`) and the shop item `test-late-calls`, which is not for sale. The one old merge ticket on staging, long expired, is gone: making a ticket has always removed expired ones.

## Sixth round: goods for the Store (2026-12-25)

`20270112000000_store_goods.sql` applied unchanged in one transaction (MD5 checked by the database) as the 41st migration, with the owner's approval for this one. `20270111000000` is not on staging: it comes later out of order, which `supabase db push` only does with `--include-all`.

Read before and after: 77 goods and the category `look` are new, `share_content` is the file's and kept its rights. Every other row in `public`, `private` and `auth.users` and the other 125 functions are the same. `shop_catalog()` returns the 77 goods with their prices, without `test-late-calls`.

**Not tested here:** buying with a real account and on a phone (locally: `supabase/tests/storeGoods.test.ts` and `supabase/concurrency/run.sh`).

Going back: the rollback file refuses here, because the fifth round left one bought test item (`test-late-calls`). To stop selling, set `private.shop_items.active` to false. That is a separate approval.

## Isolation checks (staging cannot reach production)

- [x] Before and after setup and the test round, the production project is read-only checked: migration history still empty, tables still only `boards` and `backups`, no Edge Functions. (Secrets cannot be listed from here.)
- [ ] The staging build's bundled page contains the staging ref and not `tjvbycnhkilhvvgmnfki` (search `mobile/web/html.js` of that build, or the EAS build log of `build:app`).
- [ ] The staging RevenueCat webhook URL points at the staging ref; the production RevenueCat project has no webhook to staging and staging none to production.
- [ ] User ids differ between projects, so a staging account or purchase cannot match a production row.
- [ ] Room links and QR codes of a staging build open the app (`prost://join/<code>`) and never the public website. The build takes the address of the website from the backend it is made for (`webUrl` in `vite.config.ts`): production's address only with production's Supabase, otherwise `https://staging.prost.invalid/`, which can never exist. Checked in a browser with the store app's page in English and German: no request to a production address. Scanning a code with a phone's camera is untested. The staging web build served on `localhost` links to itself.

## Decisions (owner, 2026-12-21)

1. **Challenges.** Switched on in staging only, temporarily, to test claims, rewards and resets, then off again.
2. **Rewarded ads.** Stay off until a dedicated staging AdMob ad unit is configured.
3. **Shop.** No test item. The real inventory and artwork are reviewed separately after testing.
4. **Room links.** Rooms are tested in the app between staging phones. (Changed on 2026-12-22: staging links open the app, see above.)

## Outstanding before launch

- **Mandatory: real AdMob SSV callback and payout.** Not verified. It needs a staging-only rewarded ad unit whose server-side verification URL is the staging `admob-ssv` function, shown only to registered test devices, with `private.ad_rules.enabled` true for the test. Check the signed callback, one payout per ticket, a replayed callback, the wheel, and the limit of 3 standalone ads per UTC day.
- **CAPTCHA: mandatory before it is activated.** Built, approved as a preparation only, and off everywhere. Provider and activation are decided separately before launch; until then none of these may start. Details in `docs/CAPTCHA.md`.
  - [ ] **Real provider:** with the chosen provider's own widget and script (not the fake one): passes unseen, a question answered, a question closed, a failed and an expired challenge, on the website in English and German.
  - [ ] **Hosted Supabase staging:** CAPTCHA protection switched on in `ogbcrkazhvsjiiuxuiay` only. With a token: new guest, sign-in code, password reset, password sign-in, signing out, deleting an account. Without one: the first four are refused with `captcha_failed`; renewing a sign-in, Apple, Google and typing in a code still work.
  - [ ] **Physical iPhone and Android phone:** the same in the store app. The question opens inside the app, can be answered and closed, its links open the browser, and the provider's frame addresses match `mobile/src/bridge.ts`.
  - [ ] **Provider outage:** with the provider's hosts blocked, on the website and both phones: the game runs to its end, no guest is made, the player is told that it did not count, players who have a guest notice nothing, and a guest is made once the provider is back. Every message in `docs/CAPTCHA.md`, "Outage" shows, in English and German. New guests stay blocked meanwhile (owner decision, 2026-12-21: fail closed).
  - [ ] **Rollback:** on staging, switch CAPTCHA protection off while the app still sends tokens: new guests and sign-ins work at once. Then a build without the two variables: no request to the provider, guest as before. Do it with the provider's hosts blocked as well. Record how long both steps take.
  - [ ] **Release without the CAPTCHA ready:** uploaded for iOS and Android with a higher build number, tested on both phones, and the website deploy tried with empty variables (`docs/CAPTCHA.md`, "Ready before activation").
  - [ ] Staging is switched off again after the tests, and that is confirmed.
- **E-mail, once the domain and SMTP exist:** sign-up code, confirmation, password reset, e-mail change, with `{{ .Token }}` in the four templates.
- **RevenueCat:** staging project, webhook, two secrets, products, sandbox testers, then the "Purchases" checklist. Nothing has been set up.
- **Room sessions:** both migrations are on staging and tested over the API. Still to do with phones: R1 to R12 in `docs/PREMIUM_ROOM_TEST_PLAN.md`.
- **`delete-account` on staging is the version from before 2026-12-22.** The app then deletes an Apple account but says that one step is left. Deploy the new one and set the four Apple secrets when Apple sign-in is set up.
- Buying a shop item in the app, once real items exist.
