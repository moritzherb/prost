# Migration safety review: `20261201000000_premium.sql`

Reviewed 2026-12-01. **Not applied.** Production is applied only after the owner's explicit approval.

## The file under review

| File | sha256 |
|---|---|
| `supabase/migrations/20261201000000_premium.sql` (211 lines) | `18f2077c065e633ff212f807903370729996cb2982e0f8e0e19374e7efe5dc0d` |
| `supabase/rollbacks/20261201000000_premium_down.sql` | `d24edfa1dbd7d29e2d7a02803b111606257c1a60c6e773e2ea1ee652a2020b90` |

Before applying, check that the committed file is still this one:

```bash
git show HEAD:supabase/migrations/20261201000000_premium.sql | sha256sum
```

## Production as found (read-only queries, project `prost`, `tjvbycnhkilhvvgmnfki`)

- Project created 2026-12-01 10:37 UTC, Postgres 17.
- No branches, and no separate development or staging project exists. I did not create one, because that needs authorization.
- `public.boards`: 0 rows. `public.backups`: 0 rows. `auth.users`: 0 rows. **There is no user data yet.**
- **Migration history is empty.** The first migration's objects exist, so it was applied outside the CLI (SQL editor). Its functions, policies and grants match `20261103000000_init.sql`. `delete_my_data` is byte-for-byte the init version.
- Supabase also provides `public.rls_auto_enable()`, an event-trigger function that anyone can execute according to the advisors. It is not ours, and the migration doesn't touch it.
- Default privileges for objects created by `postgres` in `public`:
  - Functions: no EXECUTE for anon or authenticated.
  - Tables: anon and authenticated get `TRUNCATE, REFERENCES, TRIGGER, MAINTAIN` (`Dxtm`).
  - Objects created by `supabase_admin` get everything.
  - The migration revokes **all** table privileges from anon and authenticated on each new table, which also removes TRUNCATE, so it is safe under either owner.

## 1. `delete_my_data`: old and new

| | Production now (init) | After migration |
|---|---|---|
| `backups` (own) | deleted | deleted |
| `boards` (own) | deleted | deleted |
| `shared_content` (own) | – | deleted |
| `content_reports` (filed by me) | – | deleted |
| `entitlements` | – | **kept** |

Signature, security definer, `search_path = ''` and grants (authenticated only) are unchanged.

## 2. Purchases survive "delete my data"

- `delete_my_data` never touches `public.entitlements`. Tested: a user with Premium calls it and still has the row, and `has_entitlement` is still true.
- Purchases live in the stores and in RevenueCat. The table is a mirror that the webhook and `sync-entitlements` rewrite. Lifetime purchases (`expires_at null`) are never re-sent by RevenueCat, which is why the rows are kept.

## 3. Objects created

| Kind | Object | Notes |
|---|---|---|
| schema | `private` | Not exposed by the Data API. Usage revoked from public, anon and authenticated. |
| table | `public.entitlements` | PK `(user_id, entitlement)`; check on the entitlement id shape; RLS on; policy: select own rows; grants: authenticated `select`, service_role `select, insert, delete`. |
| table | `public.shared_content` | PK `code` with a check on its shape; checks on `game`, `kind`, `version`, `name` and `data` (object, under 64 KB); index on `owner`; RLS on; policy: select own; grant: authenticated `select`. |
| table | `public.content_reports` | Identity PK; FK `code` to `shared_content(code)` **on delete cascade**; index on `code` (the FK) and on `(reporter, created_at)` (the rate limit); RLS on, no policy, no grants to phones. |
| function | `private.has_entitlement` | Invoker; EXECUTE revoked from public, anon and authenticated. Only definer functions use it. |
| function | `public.my_entitlements` | **Invoker** (RLS applies); authenticated only. |
| function | `public.set_entitlements` | Invoker; **service_role only**. Refuses null or a non-list. Takes a per-user advisory lock. Duplicate ids keep the longest expiry. Replaces the user's set. |
| function | `public.share_content` | Definer; checks `auth.uid()` and **server-side `has_entitlement(…, 'premium')`**; 200 per owner; authenticated only. |
| function | `public.get_content` | Definer, read by code; anon and authenticated, as with `get_board`. |
| function | `public.unshare_content` | Definer; deletes only `owner = auth.uid()`; authenticated. |
| function | `public.report_content` | Definer; signed in; 20 per day per reporter; authenticated. |
| function | `public.delete_my_data` | Replaced, see section 1. |

The tables have no foreign keys to `auth.users`, the same as `boards` and `backups` in the first migration. If an auth user is deleted from the dashboard, their rows stay behind as orphans.

## 4. Users cannot give themselves Premium

There are no insert, update or delete grants and no write policies on `entitlements`, and `set_entitlements` and `has_entitlement` can't be executed by anon or authenticated. Tested in `supabase/tests/premium.test.ts`:
- insert as a user fails, and so does update;
- calling `set_entitlements` as authenticated or anon fails;
- calling `private.has_entitlement` as a user fails;
- `share_content` without a current Premium row fails, and with an expired one it also fails.

The test database grants everything to anon and authenticated by default, which is stricter than production, so the revokes are tested in the worst case.

## 5. Effect on existing data

- The migration creates objects and replaces only `delete_my_data`. It runs no `drop`, `alter`, `update` or `delete` against `boards`, `backups` or `auth`.
- Tested: a board and a backup created before the migration are byte-for-byte identical afterwards.

## 6. Rollback

`supabase/rollbacks/20261201000000_premium_down.sql` is run by hand. Tested in order: init, data, migration, rollback, then the migration again. The old `delete_my_data` comes back identical, the old data is kept, and the migration can be re-applied.

What a rollback cannot undo:
- Rows in `entitlements` are dropped. They come back by re-applying the migration and syncing from RevenueCat, either with `sync-entitlements` or with a webhook "test event" per user.
- Rows in `shared_content` and `content_reports` are dropped **for good**. Export them first if they matter.
- `drop schema private` fails on purpose if anything else has been put in that schema.

## Applying (after approval)

- Production has no migration history. **Do not run `supabase db push` as-is.** It would try to run `20261103000000_init.sql` again and fail on the existing tables. Use one of these:
  - Supabase MCP `apply_migration` with this file's exact contents, name `premium`. This records only this migration.
  - Or first `supabase migration repair --status applied 20261103000000`, then `supabase db push`.
- Afterwards:
  - run the security advisors. Expected: new "authenticated can execute security definer" notices for `share_content`, `unshare_content`, `report_content` and `get_content` (anon too); these are intended.
  - check `select count(*) from public.boards` and `public.backups`, which should be unchanged.

## Backup

I could not confirm a database backup: the MCP tools here don't show backups or the plan's backup settings. Check under Dashboard → Database → Backups. Production holds **0 rows** in `boards`, `backups` and `auth.users` as of this review, so nothing is at risk today. Re-check the counts right before applying.

## Remaining risks

- RevenueCat webhook and REST field names were not checked against current docs, because the host was blocked. See `PREMIUM_BILLING_SETUP.md`.
- `get_content` has no rate limit against guessing codes. There are 31⁶ ≈ 887 million codes, and the same holds for `get_board`.
- The 200-per-owner cap in `share_content` is not serialized, so a burst can go slightly over.
- `sync-entitlements` has no per-user rate limit. Each call reads RevenueCat once.

## Phases 4–5 migrations (2026-12-08)

**Not applied.** Written and tested in PGlite only (`supabase/tests/social.test.ts`, 23 tests: closed tables, every RPC's checks, rate limits, Premium checks on the server, `delete_my_data`, and the rollbacks down and forward again).

| File | sha256 |
|---|---|
| `supabase/migrations/20261208000000_social.sql` | `8fde1a515a924ab5ce4d14c75e615c674ad6de12c2a61b45726ceb19b4ce9c44` |
| `supabase/migrations/20261208000100_backup_sync.sql` | `7de442643f80521b971144f994130a97aa7245dac287210fa67be14d298ddbcc` |
| `supabase/migrations/20261208000200_progress.sql` | `289189d76d115630a207cb99bf9ecc619b8a51b7c39a9b4384e6217c2e18e0eb` |
| `supabase/rollbacks/20261208000000_social_down.sql` | `5779f32bd12357b2f686b4185582c102f129c70a06dfa1282a2d038d85253eef` |
| `supabase/rollbacks/20261208000100_backup_sync_down.sql` | `90b3d5ba5803ade1aae8032beee7a9089dd3b43da4e7cd97d1fee6ecc4161c35` |
| `supabase/rollbacks/20261208000200_progress_down.sql` | `d7e844d1e49f9c136a73d1980cbff3d3f42b28cecd7bae1096318447e7945928` |

What they change, in order:

1. **`20261208000000_social.sql`**: new tables (`social_profiles`, `friend_requests`, `friendships`, `blocks`, `social_groups`, `group_members`, `social_activity`, `private.friend_request_log`), RLS on, all table privileges revoked from `anon` and `authenticated`; every access through `security definer` functions with `search_path = ''`, executable by `authenticated` only. Leaderboards check `private.has_entitlement(…, 'premium')`. `delete_my_data` also leaves groups (ownership passes on) and deletes the social profile (everything else cascades).
2. **`20261208000100_backup_sync.sql`**: one function, `sync_backup(jsonb)`, which replaces the caller's own backup data under the same code. No table change.
3. **`20261208000200_progress.sql`**: `seasons` (written only by the service role), `xp_events` (one row per event, so a repeat counts once; 60 a day), `season_claims`; functions `season_current`, `xp_game`, `season_claim` (Premium track checks `season_pass:<id>`, which Premium covers), `season_rewards`. `delete_my_data` also deletes XP and claims.

Before applying, check the hashes above, then apply in this order after the batch-9 migrations. Production has no user data (see above), so nothing existing is rewritten.

## Release audit: corrective migration `20261209000000_hub_hardening.sql` (2026-12-08)

**Not applied.** The audit found problems in the three 2026-12-08 migrations. None of them has been applied anywhere, but they are not rewritten: the fixes are a new migration that replaces the affected functions. Tested in PGlite (`supabase/tests/social.test.ts`, describe "hardening (20261209)", plus the rollback chain down and forward again).

| File | sha256 |
|---|---|
| `supabase/migrations/20261209000000_hub_hardening.sql` | `e5d228d201a8bb32d80f96685dcffe8c54d52d41b42aa2282e6e865f6d22b8c5` |
| `supabase/rollbacks/20261209000000_hub_hardening_down.sql` | `55b49583ab6bd874563d4a1bc6255ee712208112637ea150a0852b99b098e644` |

What it fixes:

| Function | Problem found | Fix |
|---|---|---|
| `social_join` | Two concurrent first calls of the same user could hit the primary key, and the old retry loop treated any unique violation as a code clash, so it could loop forever. | Selects the existing profile first; inserts with `on conflict (user_id) do nothing`; only a clash on the code draws a new one. |
| `friend_add`, `group_join` | Codes could be guessed without limit (no per-user cap on lookups). | `private.lookup()`: at most 100 code lookups per user per 24 h, counted in `private.code_lookups` under a per-user advisory lock; over the limit it raises `54000`. |
| `friend_add`, `friend_answer` | The 200-friend limit was checked only for the caller. | Checked for both people, before anything changes. |
| `group_join` | Two joins at once could pass the 30-member check together. | The group row is locked (`for update`) while counting. |
| `xp_game` | Concurrent calls could pass the 60-a-day cap together; an event already counted was refused once the cap was hit. | Per-user advisory lock; the cap applies only to new events. A repeat still returns the total. |
| `sync_backup` | No rate limit: a phone could rewrite its backup in a tight loop. | At most once a minute per backup (`54000`). |

The client maps `54000` to its "too many" message, and stops sending XP quietly when it gets one.

### Full apply order (none applied anywhere yet)

1. `20261103000000_init.sql` (already in production)
2. `20261201000000_premium.sql`
3. `20261202000000_party_premium.sql`
4. `20261203000000_sync_rate_limit.sql`
5. `20261208000000_social.sql`
6. `20261208000100_backup_sync.sql`
7. `20261208000200_progress.sql`
8. `20261209000000_hub_hardening.sql`

Roll back in reverse order with the matching `supabase/rollbacks/*_down.sql`. Check every hash in this document before applying.

### Known weaknesses that remain (documented, not fixed by a migration)

- **Anonymous identity:** every social and season limit is per user, and the app signs in anonymously. A script can make new anonymous users to get round per-user limits. The defence is Supabase Auth's per-IP rate limit for anonymous sign-ins (and optionally a captcha). Check it in the dashboard before release.
- **One phone, one identity:** a friend code, friendships, groups and season XP belong to the anonymous user of one install. Reinstalling, or restoring a backup on a new phone, does not bring them along. Purchases are different: they come back through RevenueCat's restore and transfer.
- **Blocks and groups:** blocking someone stops friend requests and hides them from friend lists. It does not remove them from a shared group, where both still see each other's name and board entries.
- **Deleting a season** cascades its claims away. Let seasons end; never delete one (`SEASON_PASS_PROPOSAL.md`).
- **Overlapping seasons:** `season_current` shows only the one with the latest start.
