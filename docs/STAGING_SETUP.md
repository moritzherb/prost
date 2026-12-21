# Staging setup (Supabase, RevenueCat, AdMob, EAS)

The owner decided on 2026-12-21 to run all integration and device testing of Prost Hub against a new, dedicated Supabase staging project. This file is the plan for it and records what has been done ("Status"). Every step that creates or changes something outside the repository needs the owner's go-ahead first.

## Ground rules

- The production project `prost` (ref `tjvbycnhkilhvvgmnfki`, eu-west-1, Postgres 17) is never touched: no migration, no setting, no secret, no Edge Function, no SQL. Its migration history stays empty until the production plan in `docs/PREMIUM_MIGRATION_REVIEW.md` is approved.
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

- All 36 migrations, recorded under their file versions. The files were uploaded unchanged and applied in file-name order in one transaction, after the database had checked their MD5 sums, because the cloud session cannot open a Postgres connection for `supabase db push`. Tables, columns, constraints, indexes, policies, functions and grants match a local database built with `supabase db push`. The only difference is `public.rls_auto_enable()` and its event trigger, which Supabase adds when "automatic RLS" is chosen for a new project.
- Season 1 seed, unpublished. Rewarded ads and challenges are off.
- `private.purchase_settings` is `staging` with sandbox credit on.
- `admob-ssv`, `delete-account`, `revenuecat-webhook` and `sync-entitlements` are deployed and refuse calls without a valid signature, token or Authorization value. A successful call has not been tested.

Open: Auth settings (step 2: anonymous sign-ins, Apple and Google are off, so the app cannot sign in yet), the administrator row (step 5), the RevenueCat secrets and project (steps 6 and 8), EAS variables (step 10), and the whole verification checklist.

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
   - Anonymous sign-ins on (every install starts as a guest).
   - E-mail provider on, "Confirm email" on; the sign-up, magic link / sign-in, e-mail change and recovery templates contain `{{ .Token }}` (the app uses six-digit codes, not links).
   - "Enable manual linking" on (needed for `linkIdentity`).
   - Apple provider on, client id `com.moritzherb.prost` (native sign-in, no web flow).
   - Google provider on, with the web client id and the iOS client id as authorized client ids, and "Skip nonce checks" on: the Google SDK in this app version sends no nonce (`docs/PHASE4_ACCOUNTS.md`, 4.3).
   - Optional custom SMTP.
3. **Migrations.** From a clean checkout of the integration state (`claude/integration-audit`, or main once the stack is merged):

   ```bash
   supabase db push --db-url "postgresql://postgres:<staging-db-password>@db.ogbcrkazhvsjiiuxuiay.supabase.co:5432/postgres"
   ```

   The direct host is IPv6 only by default. On an IPv4 network, use the "Session pooler" connection string from the dashboard instead.

   The CLI lists the 36 files from `20261103000000_init.sql` to `20270106000000_games_10000.sql` and applies them in that order. Running it a second time must say the database is up to date. (This repository has no `supabase/config.toml`; `supabase init` creates one locally if the CLI asks for it. Do not commit it with a project ref in it.)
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
10. **EAS environments `preview` and `development`.** Set the variables in the next section. Check first that nothing in these two environments is used by a production build: the `production` profile in `mobile/eas.json` reads only the `production` environment.
11. **Web (staging).** Build locally with the staging values and serve it locally; the website deploy (`.github/workflows/deploy.yml`) and its GitHub variables stay on production.

## Environment variables

### Web (local staging build)

| Variable | Staging value |
| --- | --- |
| `VITE_SUPABASE_URL` | `https://ogbcrkazhvsjiiuxuiay.supabase.co` |
| `VITE_SUPABASE_ANON_KEY` | staging anon (publishable) key |
| `VITE_RELAY_SERVERS` | unset (same relays as always; rooms do not use Supabase) |

```bash
VITE_SUPABASE_URL=https://ogbcrkazhvsjiiuxuiay.supabase.co VITE_SUPABASE_ANON_KEY=<staging anon key> npx vite build --outDir dist-staging
```

### iOS and Android (EAS `preview` and `development` environments)

`eas-build-post-install` runs `npm run build:app` inside the EAS build, so the web variables must be in the EAS environment too.

| Variable | Staging value |
| --- | --- |
| `VITE_SUPABASE_URL` | `https://ogbcrkazhvsjiiuxuiay.supabase.co` |
| `VITE_SUPABASE_ANON_KEY` | staging anon key |
| `EXPO_PUBLIC_REVENUECAT_IOS_KEY` | staging RevenueCat iOS public key |
| `EXPO_PUBLIC_REVENUECAT_ANDROID_KEY` | staging RevenueCat Android public key |
| `GOOGLE_WEB_CLIENT_ID` | Google web client id |
| `GOOGLE_IOS_CLIENT_ID` | Google iOS client id |
| `GOOGLE_IOS_URL_SCHEME` | reversed iOS client id |
| `ADMOB_IOS_APP_ID`, `ADMOB_ANDROID_APP_ID` | unset: `app.config.ts` then uses Google's test app ids |
| `EXPO_PUBLIC_ADMOB_*` (4) | unset |
| `IOS_BUNDLE_ID`, `ANDROID_PACKAGE` | unset (the store products and Sign in with Apple belong to `com.moritzherb.prost`) |
| `EXPO_PUBLIC_APP_STORE_ID` | unset or the production id (only opens the store page) |

A staging build installed on a phone replaces a store install of Prost with the same bundle id. Use test phones.

### Edge Functions (staging secrets)

| Secret | Value |
| --- | --- |
| `REVENUECAT_WEBHOOK_AUTH` | `Bearer <new random value>`, different from any production value |
| `REVENUECAT_SECRET_API_KEY` | staging RevenueCat secret key (v1) |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_SECRET_KEYS` | set by Supabase, not by hand |

## Verification checklist (staging)

Each item needs a staging build on a test phone or the local staging web build. SQL checks run in the staging SQL editor.

**Accounts and authentication**

- [ ] First start creates an anonymous user (`auth.users.is_anonymous = true`).
- [ ] E-mail sign-up with a code turns the guest into an account with the same id; a password can be set and used.
- [ ] Forgot password sends a code and sets a new password.
- [ ] Sign in with Apple (iPhone) and Google (iPhone, Android) link to the guest; the same identity on a second phone signs in and merges the second guest (`private.merge_tickets` used once).
- [ ] Username: availability check, set, rejection of a taken or reserved name.
- [ ] Logout starts a new guest; "Delete my data" and account deletion (`delete-account`) leave no rows for the user except owner-less purchase records.

**Achievements and XP**

- [ ] A finished game opens and closes a session (`session_open`, `session_finish`) and adds a row to `private.plays`.
- [ ] `first-game` unlocks once with its XP in `private.xp_ledger`; replaying the same session adds nothing.
- [ ] A guest's progress follows the account after an upgrade and after a merge.

**Dice economy and shop**

- [ ] A game pays its game coins once (`private.coin_ledger`), and `private.coin_wallets` equals the ledger sum.
- [ ] `coins_mine` and the coin history screen show the same balance.
- [ ] Shop: `shop_items` is empty (E8), so the app says that nothing is on sale. No test item is added (see "Decisions").

**Challenges**

- [ ] With `challenge_rules.enabled = false`, `challenges_mine` offers nothing and the app shows no challenge card.

- [ ] Challenge test, staging only: `update private.challenge_rules set enabled = true;`, then finish games, claim a daily and a weekly challenge once each (a second claim pays nothing) and check that the reward is in `private.coin_ledger`.
- [ ] Daily and weekly resets: check on the phone after the period ends in UTC.
- [ ] After the test: `update private.challenge_rules set enabled = false;`, then confirm that it is false and that the app shows no challenges.

**Purchases (RevenueCat sandbox)**

- [ ] Premium and No Ads: buy, restore on a second phone (TRANSFER), cancel, expiry; `public.entitlements` follows RevenueCat.
- [ ] A coin package pays once (`private.coin_purchases.credited_at` set, ledger row `iap:<transaction>`), a restore on another account pays nothing, a refund shows in `private.coin_refunds`.
- [ ] A webhook call with a wrong Authorization value gets 401.

**Sync**

- [ ] Two phones on the same account: settings and counters merge (`sync_push`, `sync_pull`, `private.account_data`), nothing is counted twice.
- [ ] Backup code save and restore (`save_backup`, `load_backup`).

**Still off**

- [ ] No rewarded ad offer, no wheel, no standalone ad in the shop (`ad_rules.enabled = false`).
- [ ] No Season Pass screen with an active season (`s1` unpublished, `season_current` returns nothing).

## Isolation checks (staging cannot reach production)

- [ ] Before and after setup, the production project is read-only checked: migration history still empty, tables still only `boards` and `backups`, no Edge Functions, no new secrets.
- [ ] The staging build's bundled page contains the staging ref and not `tjvbycnhkilhvvgmnfki` (search `mobile/web/html.js` of that build, or the EAS build log of `build:app`).
- [ ] The staging RevenueCat webhook URL points at the staging ref; the production RevenueCat project has no webhook to staging and staging none to production.
- [ ] User ids differ between projects, so a staging account or purchase cannot match a production row.
- [ ] Known limit: room links and QR codes in the store app point at the production website (`WEB_URL` in `mobile/src/config.ts`). Do not open them in a browser during staging tests: the website uses production Supabase. Test rooms inside the app between staging phones. Rooms themselves run over the relays, not Supabase.

## Decisions (owner, 2026-12-21)

1. **Challenges.** Switched on in staging only, temporarily, to test claims, rewards and resets, then off again.
2. **Rewarded ads.** Stay off until a dedicated staging AdMob ad unit is configured.
3. **Shop.** No test item. The real inventory and artwork are reviewed separately after testing.
4. **Room links.** Rooms are tested in the app between staging phones. Staging room links and QR codes are not opened in a browser while they lead to production.

## Outstanding before launch

- **Mandatory: real AdMob SSV callback and payout.** Not verified. It needs a staging-only rewarded ad unit whose server-side verification URL is the staging `admob-ssv` function, shown only to registered test devices, with `private.ad_rules.enabled` true for the test. Check the signed callback, one payout per ticket, a replayed callback, the wheel, and the limit of 3 standalone ads per UTC day.
- Buying a shop item in the app, once real items exist.
