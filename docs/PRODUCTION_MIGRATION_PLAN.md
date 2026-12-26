# Production migration plan

How the production Supabase project `prost` (`tjvbycnhkilhvvgmnfki`) gets from its one migration to the others in this repository, 44 in all, and what else the backend needs before the website and the store apps built from this code may use it.

**Status: written and rehearsed locally on 2026-12-22. Nothing here has been run against production.** Every step marked "Approval" needs the owner's explicit go-ahead at that time. This plan replaces the apply orders in `docs/PREMIUM_MIGRATION_REVIEW.md` and the "applied" or "not applied" notes in older documents: production has the first migration only, `prost-hub-staging` has all but numbers 42 to 44 (`docs/STAGING_SETUP.md`).

**That all files are here does not mean that all of them go to production.** Which ones run is decided together with the scope of the public launch, with the classification below, and needs its own approval. Until then this is the complete chain, kept ready and rehearsed.

## Production today

Read on 2026-12-22 with read-only queries (catalogs and counts, no user content):

| | |
| --- | --- |
| Server | eu-west-1, PostgreSQL 17.12, 12 MB |
| Tables | `public.boards` (1 row), `public.backups` (0 rows) |
| Users | 6, all guests without an e-mail address, made between 2026-12-09 and 2026-12-19 |
| Migration history | none: `20261103000000_init.sql` was run by hand in the SQL editor. Its tables, policies, functions and grants are exactly those of the file |
| Not from the repository | `public.rls_auto_enable()` with its event trigger, Supabase's "automatic RLS" for new tables |
| Edge Functions | none |

Older documents say that production is empty. It is not any more: the six guests and the board have to survive. Who they are is not known here.

The dashboard's Auth, Realtime and network settings cannot be read with SQL and were not checked.

**Read all of this again right before the migration** (step 4). If it differs, stop and rehearse again.

## Before the day

Each line is a reason not to start.

| | Needed | Who |
| --- | --- | --- |
| 1 | The scope of the first release is decided, with it which migrations run (see "What each migration is for") and which backend steps below are needed. Hiding a feature is a code change that has to be done and tested first | Owner |
| 2 | The commit to release is fixed, CI is green on it, and it has been tried on staging on real phones | Owner, engineering |
| 3 | `supabase/rehearsal/run.sh` passes on that commit | Engineering |
| 4 | The backup question is settled: the free plan has no automatic backups. Either the Pro plan (daily backups) or the manual dump in step 5, which is needed in both cases | Owner |
| 5 | The legal page is complete if real users will be invited | Owner |
| 6 | One person runs the steps, on a computer with the Supabase CLI, PostgreSQL 17's `psql` and Docker (the CLI's `db dump` runs inside it), and can open the production dashboard | Owner |
| 7 | Nobody merges to `main` until step 11: every push to `main` publishes the website | Everybody |

The order is database, then functions, then settings, then website, then store apps. The new website against the old database would show errors for progress, Dice, friends and shared content. The other way round is safe: the website that is live now keeps working on the new database, because every function that production has today stays, with the same arguments and answers. Two differences are intended:

- Opening or sharing a Party board needs Premium and a signed-in guest from `20261202000000_party_premium.sql` on.
- Dice from games played on the old website wait on the server until the new website or app collects them (`20270107000000_reward_claims.sql`).

## The migrations, in order

The CLI applies them in file-name order, each in its own transaction. Never rename, edit or reorder a file, and never leave one out in the middle without the steps under "If not all of them are wanted".

| # | File | Adds | Rollback file |
| --- | --- | --- | --- |
| 1 | `20261103000000_init.sql` | Boards and backups. **Already in production, only marked (step 6)** | no |
| 2 | `20261201000000_premium.sql` | Entitlements, shared content, the `private` schema | yes |
| 3 | `20261202000000_party_premium.sql` | Boards need Premium | yes |
| 4 | `20261203000000_sync_rate_limit.sql` | Limit for `sync-entitlements` | yes |
| 5 | `20261208000000_social.sql` | Friends, groups, feed | yes |
| 6 | `20261208000100_backup_sync.sql` | Backup kept up to date | yes |
| 7 | `20261208000200_progress.sql` | Seasons, first XP | yes |
| 8 | `20261209000000_hub_hardening.sql` | Limits and race fixes | yes |
| 9 | `20261210000000_verified_sessions.sql` | Game sessions, verified XP, achievements, game catalogue | yes |
| 10 to 16 | `20261211000000_new_games.sql`, `20261212000000_cross_out.sql`, `20261213000000_phase3_dice_games.sql`, `20261214000000_phase3_open_card_games.sql`, `20261215000000_phase3_word_party_games.sql`, `20261216000000_phase3_hand_games.sql`, `20261217000000_phase3_live_games.sql` | Catalogue rows for new games | no, they go with number 9 |
| 17 | `20261218000000_accounts.sql` | Usernames, merging a guest, account deletion | yes |
| 18 | `20261219000000_social_accounts.sql` | Friends by username, active now | yes |
| 19 | `20261220000000_stories.sql` | Stories | yes |
| 20 | `20261221000000_account_sync.sql` | Sync per account | yes |
| 21 | `20261222000000_accounts_only_social.sql` | Friends for accounts only | yes |
| 22 | `20261223000000_achievement_progress.sql` | Achievement progress | yes |
| 23 | `20261224000000_dice_coins.sql` | Wallet and ledger | yes |
| 24 | `20261225000000_shop.sql` | Shop | yes |
| 25 | `20261226000000_rewarded_ads.sql` | Rewarded ads, switched off | yes |
| 26 | `20261227000000_coin_purchases.sql` | Bought Dice | yes |
| 27 | `20261228000000_economy_corrections.sql` | Refunds, sandbox kept apart | yes |
| 28 | `20261229000000_achievement_rewards.sql` | Achievement rewards | yes |
| 29 | `20261230000000_season_published.sql` | Seasons hidden until published | yes |
| 30 | `20261231000000_challenges.sql` | Challenges, switched off | yes |
| 31 | `20270101000000_owner_decisions.sql` | Wheel odds, review screens, sandbox guard | yes |
| 32 | `20270102000000_standalone_ad_reward.sql` | 5 Dice for the shop's ad | yes |
| 33 | `20270103000000_standalone_ad_verified.sql` | That ad for confirmed accounts only | yes |
| 34 | `20270104000000_achievement_game_cap.sql` | Daily counting cap | yes |
| 35 | `20270105000000_achievement_games_uncapped.sql` | Removes that cap | yes |
| 36 | `20270106000000_games_10000.sql` | Achievement for 10,000 games | yes |
| 37 | `20270107000000_reward_claims.sql` | Rewards wait until collected | yes |
| 38 | `20270108000000_session_seat_codes.sql` | A room's winner is named by a seat code. | yes |
| 39 | `20270109000000_room_challenge_participants.sql` | Room challenges need a second player, and a claim waits for a merge. | yes |
| 40 | `20270110000000_late_calls.sql` | Purchases reported late for a merged guest reach the account; buying, refunds, sync and deletion wait for a merge or a game that is ending. | yes |
| 41 | `20270112000000_store_goods.sql` | Looks and games' modes on sale for Dice. On staging since 2026-12-25, **not in production**, prices partly proposed (`docs/PHASE5_ECONOMY.md`). `20270111000000` comes before it: decide on that one first. | yes |
| 42 | `20270113000000_low_tide.sql` | Low Tide in the list of counted games. **Not applied anywhere**, not on staging either. | yes |
| 43 | `20270114000000_who_am_i.sql` | The same for Who am I? **Not applied anywhere** either. | yes |
| 44 | `20270115000000_story_media.sql` | Stories with a picture or video and texts on it: two columns, and in Supabase Storage the private bucket `stories` (50 MB a file) with three policies. **Not applied anywhere** either. Deploy `delete-account` right after it: the older one cannot delete an account that still has files. | yes |

None of them changes or deletes a row in `boards`, `backups` or `auth.users`. They need no extension, no scheduled job, no storage bucket and no Realtime publication.

## What each migration is for

"Switch" says what keeps the feature away from players on the server although its migration is applied. "none" means that every signed-in player who calls the server directly can use it, whether the app shows it or not.

| Group | Files | Needed when the launch has | Switch |
| --- | --- | --- | --- |
| A. Base | 1, 2 | anything of the backend beyond backups by code | |
| Hardening | 8 | always with 5, 6 or 7, whose gaps it closes | |
| B. Verified games and achievements | 7, 9, 22, 28, 34 to 36, 38 | achievements, XP, room results | none |
| C. Game catalogue | 10 to 16, 42, 43 | the games named in them. Without its row a game is not counted and earns nothing | none |
| D. Dice | 23, 37 | Dice from games and collecting them | none |
| E. Shop | 24, 41 | the shop | empty without the items of 41 |
| F. Rewarded ads | 25, 32, 33 | the wheel's or the shop's advertisement | `private.ad_rules.enabled`, off |
| G. Bought Dice | 26, 27 | selling Dice | nothing is paid without a verified purchase |
| H. Challenges | 30, 39 | daily and weekly challenges | `private.challenge_rules.enabled`, off |
| I. Seasons | 29 (7 and 9 hold the tables) | Season Pass | `public.seasons.published`, no season exists |
| J. Premium | 2, 3, 4 | Premium, shared content, party boards. Without 4 the Edge Function `sync-entitlements` answers 503 | needs an entitlement |
| K. Accounts | 17, 20 | accounts, merging, deletion, sync | none; an account needs a sign-in provider |
| L. Friends and stories | 5, 18, 19, 21, 44 | friends, groups, stories | **none.** From 21 on they need an account |
| M. Backup kept up to date | 6 | that, not the backup by code | none |
| Owner decisions | 31 | D, F, G and H, which it changes together | |

### What depends on what

Measured on 2026-12-22 on a local PostgreSQL 17: each file was left out once and all the others applied, then the files were searched for the names of each other's tables and functions. "Stops" means the later file fails to apply. "Breaks" means it applies, but its functions use something that is missing and fail when they are called.

| Left out | These stop | These break |
| --- | --- | --- |
| 2 premium | nearly all | |
| 5 social | 18, 19 | 7, 8, 9, 17, 20, 21, 23, 28, 34 to 36 |
| 6 backup sync | none | 8 |
| 7 progress, 9 verified sessions | nearly all from 9 on | |
| 8 hub hardening | none | 17, 18, 20, 21, 23. It also closes gaps of 5 to 7 |
| 17 accounts | 18, 28, 31, 32, 33, 37 | 20, 21, 23 |
| 19 stories | 44 (it alters the table) | 21 |
| 20 account sync | none | 23 |
| 23 dice | 24 to 28, 30 to 33, 37 | |
| 24 shop, 25 ads, 26 bought Dice, 27 corrections | the later ones of 27, 31, 32, 33, 37 | |
| 28 achievement rewards | 31, 32, 33, 37 | 34 to 36 |
| 30 challenges, 31 owner decisions | the later ones of 31, 32, 33, 37 | |
| 3, 4, 10 to 16, 18, 21, 22, 29, 32 to 43, each alone | none | nothing found |

So the parts cannot be picked one by one:

- **Collecting Dice (37) needs the files of the shop, ads, bought Dice and challenges (24 to 27, 30, 31).** Their features stay empty or switched off.
- **Achievements and Dice need the tables of friends (5) and accounts (17),** because merging and deleting an account cover everything.
- 34 and 35 cancel each other out. Leave both in: the chain was tested with them.

### If not all of them are wanted

| Launch scope | Smallest chain that applies in order | What stays reachable but unused |
| --- | --- | --- |
| Games only, one phone and rooms, nothing counted | 1, as production is today | The app from this branch would still ask for the rest and show errors. It needs a build without these pages first |
| That, with counted games and achievements, no accounts and no Dice | 1 to 16, 22 | Friends and groups (5) for guests, since 21 is missing |
| With Dice from games | 1 to 40 | Usernames, friends, stories, sync for whoever has an account |
| Everything | 1 to 44 | |

- **Recommended whatever the scope: the whole chain, once,** with every switch off and the app without the unfinished features. It is the only state that was rehearsed and that staging tests. Every shorter chain is a new state that needs its own rehearsal and its own test on staging.
- What speaks against it is group L: friends and stories have no switch on the server. If they are not part of the launch, no account can use them as long as no sign-in provider is on. If accounts launch without them, close them with a new small migration first (`revoke execute` on their functions). It does not exist yet.
- A shorter chain is made by moving the files that are not wanted out of a separate branch, never by pushing and rolling back. Files that come later must keep their names. If a file is added later that is older than the newest one applied, `supabase db push` refuses it unless `--include-all` is given, so this has to be rehearsed as well.
- The second row of the table applied in order on a local database, where a guest could finish a game, get achievements and delete their data. It was not rehearsed further, and the app was not run against it.

## The steps

### 1. Fetch the exact commit

A fresh clone in a new folder, never one that was linked to a Supabase project:

```bash
git clone https://github.com/moritzherb/prost.git prost-release
```

```bash
cd prost-release && git checkout <approved commit>
```

```bash
ls supabase/migrations/*.sql | wc -l
```

With the whole chain, the last command must print 43. If the CLI asks for a `config.toml`, run `supabase init` and do not commit the result.

### 2. Set the connection

In the production dashboard: Connect, "Session pooler" (the direct host is reachable over IPv6 only). Replace the password placeholder with the password, percent-encoded. Paste the string at the prompt of this command, so that it is neither shown nor kept in the shell history:

```bash
read -rs PROD_DB_URL && export PROD_DB_URL
```

### 3. Check the project

```bash
[[ "$PROD_DB_URL" == *tjvbycnhkilhvvgmnfki* ]] && echo "This is production" || echo "STOP: another project"
```

This plan is the only place where that answer is the wanted one. Every staging instruction says the opposite.

### 4. Compare production with the rehearsal

```bash
psql "$PROD_DB_URL" -X -At -f supabase/rehearsal/fingerprint.sql | diff - supabase/rehearsal/production_fingerprint.txt && echo "As rehearsed"
```

```bash
psql "$PROD_DB_URL" -X -c "select (select count(*) from auth.users) as users, (select count(*) from auth.users where not is_anonymous) as accounts, (select count(*) from public.boards) as boards, (select count(*) from public.backups) as backups, to_regclass('supabase_migrations.schema_migrations') as history"
```

Go on only with "As rehearsed", 0 accounts and an empty `history`. More guests, boards or backups are fine. Write the counts down.

### 5. Back up

```bash
umask 077 && mkdir -p ~/prost-backup && supabase db dump --db-url "$PROD_DB_URL" -f ~/prost-backup/roles.sql --role-only
```

```bash
supabase db dump --db-url "$PROD_DB_URL" -f ~/prost-backup/schema.sql
```

```bash
supabase db dump --db-url "$PROD_DB_URL" -f ~/prost-backup/data.sql --use-copy --data-only
```

```bash
grep -c '^COPY "auth"."users"\|^COPY "public"."boards"' ~/prost-backup/data.sql
```

The last command must print 2. The files hold personal data: keep them encrypted, outside the repository, and delete them once they are no longer needed. On the Pro plan also check that Database, Backups shows a backup from today.

### 6. Mark the first migration as applied. Approval

From here on production is changed.

```bash
supabase migration repair --status applied 20261103000000 --db-url "$PROD_DB_URL"
```

It creates the history table and writes one row. Without it `db push` runs the first file again, fails on the existing table and changes nothing.

### 7. Dry run

```bash
supabase db push --dry-run --db-url "$PROD_DB_URL"
```

With the whole chain it must list exactly the 43 files from `20261201000000_premium.sql` to `20270115000000_story_media.sql`. Anything else: stop.

### 8. Apply. Approval

```bash
supabase db push --db-url "$PROD_DB_URL"
```

If it stops at a file, that file has left nothing behind and the ones before it are complete. Do not repair, edit or roll back in a hurry: the live website keeps working in between. Keep the error text, find the cause and run the same command again, which carries on with the file that failed.

### 9. Check

Run `supabase db push --dry-run` once more: it must say that the database is up to date. Then:

```bash
psql "$PROD_DB_URL" -X -At -f supabase/rehearsal/fingerprint.sql
```

For the whole chain:

| Kind | Objects | Checksum |
| --- | --- | --- |
| con | 203 | `eb4218f7d24561ae60958fb6505f18ff` |
| fn | 126 | `47379b4cf856b3cbfccbedb7990340f7` |
| idx | 84 | `714dc699b99f695c37e5a784dc95db98` |
| pol | 4 | `4426d3d54d32f10b4e7928bfaedb7453` |
| rel | 52 | `7c6d47ffbf262708c50bd30611bf5cfc` |
| trg | 2 | `1511c550cc4d97fa11acdeed8659efc0` |

Staging shows other checksums for `fn` and `rel`, and that is right: its newer project gives `service_role` more rights by default. What `anon` and `authenticated` may do is the same in both, object by object.

```bash
psql "$PROD_DB_URL" -X -c "select (select enabled from private.ad_rules) as ads, (select enabled from private.challenge_rules) as challenges, (select environment from private.purchase_settings) as environment, (select credit_sandbox from private.purchase_settings) as sandbox_coins, (select count(*) from public.seasons) as seasons, (select count(*) from private.admins) as admins"
```

Expected: `f`, `f`, `production`, `f`, `0`, `0`. Leave all of them as they are.

Run the count query of step 4 again: the numbers must not be smaller. Open Advisors, Security in the dashboard: notices that signed-in users can execute `security definer` functions are intended, a table without row level security is not.

### 10. Edge Functions and settings. Approval

What is needed depends on the scope of the first release:

| | Guests, games, rooms, earned Dice | Also accounts | Also purchases | Also rewarded ads |
| --- | --- | --- | --- | --- |
| Anonymous sign-ins, Realtime | yes | yes | yes | yes |
| `delete-account`, manual linking, e-mail with SMTP, Apple, Google | | yes | yes | yes |
| `sync-entitlements`, `revenuecat-webhook`, the two secrets, RevenueCat | | | yes | |
| `admob-ssv`, AdMob units, switching `private.ad_rules` on | | | | yes |

**Edge Functions**, always after the migrations, because they call functions from them:

```bash
supabase functions deploy delete-account --project-ref tjvbycnhkilhvvgmnfki
```

```bash
supabase functions deploy sync-entitlements --project-ref tjvbycnhkilhvvgmnfki
```

```bash
supabase functions deploy revenuecat-webhook --no-verify-jwt --project-ref tjvbycnhkilhvvgmnfki
```

```bash
supabase functions deploy admob-ssv --no-verify-jwt --project-ref tjvbycnhkilhvvgmnfki
```

The last two check their caller themselves (Authorization value, Google's signature). The other two must keep the JWT check.

**Secrets**, only with purchases: `REVENUECAT_WEBHOOK_AUTH` (a new random value, not the staging one) and `REVENUECAT_SECRET_API_KEY`. Enter them under Edge Functions, Secrets in the dashboard. Supabase provides the others. Only with Apple sign-in: `APPLE_TEAM_ID`, `APPLE_KEY_ID`, `APPLE_PRIVATE_KEY` and `APPLE_CLIENT_ID` (`com.moritzherb.prost`), so that `delete-account` can revoke Apple's access (`docs/PHASE4_ACCOUNTS.md`, "Deleting an Apple account"). Without them an account is deleted all the same and the app tells the player how to remove prost at Apple. The RevenueCat side is in `docs/PREMIUM_BILLING_SETUP.md`.

**Authentication:**

| Setting | Value | Why |
| --- | --- | --- |
| Anonymous sign-ins | on | Every player starts as a guest |
| Rate limit for anonymous sign-ins | checked, not raised without a reason | The only brake on scripts that make guests |
| CAPTCHA | **off** | The app sends no token. Switching it on stops new guests. Separate decision, `docs/CAPTCHA.md` |
| Manual linking | on | Turns a guest into an account and keeps its id |
| E-mail provider, "Confirm email" | on | Accounts. Do not switch confirmation off to save the SMTP setup |
| Templates for sign-up, sign-in, e-mail change and recovery | contain `{{ .Token }}` | The app asks for six-digit codes, not links |
| SMTP | own sender on the owner's domain | Supabase's built-in sender allows a few e-mails an hour. Postponed until the domain exists |
| Leaked password protection | on, if the plan offers it | |
| Apple provider | on, client id `com.moritzherb.prost` | Native sign-in |
| Google provider | on, web and iOS client ids, **"Skip nonce check" on** | The app cannot give Supabase a nonce for Google, `docs/PHASE4_ACCOUNTS.md` 4.3 |

"Skip nonce check" weakens the protection against a stolen Google token being used a second time. The alternative is another sign-in library or a browser flow, which would be a code change.

**Realtime:** "Allow public access" on. Rooms run over this project's Realtime in every build that has `VITE_SUPABASE_URL`, unless `VITE_RELAY_SERVERS` names other servers. The free plan's limits count (`docs/STORE.md`, section 6).

**An administrator**, only with purchases: `insert into private.admins (user_id) values ('<id>');` for the person who reviews refunds, once that account exists.

Not part of this plan, each with its own decision: the Season 1 seed and publishing it, switching challenges on, live ads, CAPTCHA.

### 11. The website. Approval

1. In GitHub, Settings, Secrets and variables, Actions, Variables: `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` are production's, the two `VITE_CAPTCHA_…` variables are not set.
2. Merge the approved commit to `main` in one go. Every push to `main` publishes, so merging the stacked pull requests one at a time would publish every state in between.
3. Wait for "Deploy website" to finish.
4. Try it on a phone: finish a game as a new guest, collect the Dice, close and open the app, and check that the balance stays. Open a room with a second phone. Use "Delete my data" at the end.
5. Look at the API, Postgres and Auth logs for errors, then again after a day.

### 12. The store apps

Only now. The variables of the EAS environment `production` are listed in `docs/STORE.md`. Building and submitting have their own approvals.

## Going back

| When | What to do |
| --- | --- |
| A file fails in step 8 | Nothing to undo. Fix the cause and push again |
| The check in step 9 fails, and nobody has used the new functions | The rollback files, below, or stay and correct with a new migration |
| The new website is broken | Publish the previous `main` again (revert the merge). It works on the new database |
| Players have progress, Dice or purchases on the new database | **No rollback.** It would delete ledgers and purchase records for good. Correct with a new migration |
| The project itself is lost or damaged | Restore the dump of step 5, or Pro's backup, into a project. Everything after the backup is lost |

The rollback files are run by hand, newest first, down to `20261201000000_premium_down.sql`. Right after each one its version is taken out of the history, before the next one runs: the rollback of number 37 refuses while a newer version is still recorded.

```bash
psql "$PROD_DB_URL" -X -v ON_ERROR_STOP=1 -f supabase/rollbacks/20270115000000_story_media_down.sql
```

```bash
supabase migration repair --status reverted 20270115000000 --db-url "$PROD_DB_URL"
```

Numbers 44 to 37 open their own transaction. Number 44's rollback leaves the bucket and its files: empty and delete it in the dashboard, never by SQL. Number 43 the same way with `20270114000000_who_am_i_down.sql` and its version. Number 42 the same way with `20270113000000_low_tide_down.sql` and its version. Number 41 the same way with `20270112000000_store_goods_down.sql` and its version. Number 40 the same way with `20270110000000_late_calls_down.sql` and its version. Number 39 the same way with `20270109000000_room_challenge_participants_down.sql` and its version, number 38 with `20270108000000_session_seat_codes_down.sql` and its version, then number 37:

```bash
psql "$PROD_DB_URL" -X -v ON_ERROR_STOP=1 -f supabase/rollbacks/20270107000000_reward_claims_down.sql
```

```bash
supabase migration repair --status reverted 20270107000000 --db-url "$PROD_DB_URL"
```

The older ones the same way; a file without its own `begin` also gets `--single-transaction`. Numbers 10 to 16 have no file, only their versions are taken out. Rolling back is deleting: it needs its own approval, a fresh backup, and has been tested locally only, never on a hosted project.

## The rehearsal

`supabase/rehearsal/run.sh` starts its own PostgreSQL 17 on localhost, builds production's starting state in it, runs the CLI commands above and removes everything again. It accepts no other server.

```bash
PG_BIN=/usr/lib/postgresql/17/bin supabase/rehearsal/run.sh
```

Result on 2026-12-22 with PostgreSQL 17.12 and Supabase CLI 2.122.1 for all 40 files: 32 of 32 checks passed. On 2026-12-25 the same with `20270112000000_store_goods.sql`, 41 files: 32 of 32, and the races on PostgreSQL 16 passed. On 2026-12-26 the same with all 44 files: 32 of 32, races passed.

- The local starting state has the same fingerprint as production, over every table, function, grant, policy, index and constraint. The rows are invented: six guests, one board.
- The first run with number 38 found that the rollbacks have to unmark each version at once, see "Going back". The script does it that way now.
- Without step 6 the push is refused and changes nothing.
- With it, the dry run lists 39 files, the push applies them in about two seconds, and a second push has nothing to do.
- Guests and board are the same rows afterwards.
- An old guest can save and load a backup, finish a game, collect the reward (twice, paid once) and delete their data. Their old board opens with Premium only.
- A push that breaks off at number 23 leaves the first 22 complete and nothing of the broken file. The next push finishes with the same result as an undisturbed one.
- The rollback files bring back exactly the starting state, users and board included.

Checked once by hand on the same day, not part of the script: the dump of step 5, made with PostgreSQL 17.12's `pg_dump` and the CLI's own dump commands, restores the same schema and the same rows into an emptied database.

What a local rehearsal cannot show:

- Supabase's own parts: the pooler, the API's schema cache, Auth, Realtime, Edge Functions, and the event triggers that belong to Supabase. All 40 files run on the hosted staging project, but staging was empty when it got them, and they were uploaded there in another way than with `db push`.
- How long the push takes over a network, and phones playing during it.
- The dump through Docker and the pooler.
- Storage: PostgreSQL alone has none, so number 44's bucket and policies are left out there. They were tried against stand-in tables only.
- A rollback or a restore on a hosted project.
