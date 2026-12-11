# Premium Phase 2 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Real purchases through RevenueCat. A server-side entitlement table synced by a webhook. Versioned presets with Premium-only sharing that the server enforces. A cosmetic inventory, starting with card backs for every card game.

**Architecture:**
- The store app talks to RevenueCat (`react-native-purchases@11.0.3`, pinned: the newest release at least 2 weeks old).
- The page sends the Supabase anonymous user id, and the app calls `logIn` with it, so RevenueCat's `app_user_id` equals `auth.uid()`.
- A Supabase Edge Function receives RevenueCat webhooks and checks the shared Authorization header. It then re-reads the subscriber from RevenueCat's REST API, the one source of truth, and replaces that user's rows in `public.entitlements`. Replaying a webhook therefore just re-syncs.
- Server functions that need Premium call `private.has_entitlement`.
- Presets are versioned JSON with a client and server shape check. Cosmetic ownership is never stored: it comes from entitlements. Only the selection is stored.

**Tech Stack:** React 19/Vite/Vitest, Expo 58/RN 0.88, Supabase Postgres (PGlite in tests), Supabase Edge Functions (Deno), RevenueCat.

**Spec:** master spec §3.2, §5.3, §5.6, §11, §12; owner decisions of 2026-12-01 (RevenueCat approved; Pub Quiz Free subset).

## Global Constraints

- Never trust a client claim of Premium for a server action. Server checks read `public.entitlements` only. Only `service_role` writes that table, from the webhook.
- No secrets in the repo or in `EXPO_PUBLIC_` / `VITE_` variables. RevenueCat **public** SDK keys may go in `EXPO_PUBLIC_REVENUECAT_IOS_KEY` / `EXPO_PUBLIC_REVENUECAT_ANDROID_KEY`. The secret API key and the webhook auth value go only in Edge Function secrets.
- No key set: the app stays `notConfigured` (no products, nothing owned). Development builds use the same rule. Never mock a purchase.
- Forward-only migration `supabase/migrations/20261201000000_premium.sql`. Never edit `20261103000000_init.sql`. No remote apply without the owner's go-ahead.
- RLS on every new table; `(select auth.uid())` in policies; `security definer` only with `set search_path = ''` and EXECUTE revoked from `public, anon, authenticated` unless granted on purpose.
- Never log purchase tokens or RevenueCat responses.
- Entitlement ids as in Phase 1. RevenueCat entitlement identifiers are mapped `premium`, `no_ads`, `season_pass__<id>`, `item__<id>` (double underscore becomes `:`), because the docs host was unreachable here and `:` support could not be confirmed.

## Review Focus

1. A webhook with a wrong or missing Authorization header: 401, no database write. (Task 3 test.)
2. A webhook for an anonymous RevenueCat id (`$RCAnonymousID:…`): no write, 200 (nothing to sync). (Task 3 test.)
3. An expired entitlement row: `has_entitlement` is false, and `share_content` refuses. (Task 2 and Task 4 tests.)
4. A stored cosmetic selection the user no longer owns (subscription lapsed): falls back to the free default. (Task 5 test.)
5. A shared preset with an unknown schema version or the wrong game: rejected on import with a clear error, never a crash. (Task 4 test.)

---

### Task 1: RevenueCat provider in the store app

**Files:** Create `mobile/src/revenuecat.ts`, `mobile/src/entitlementIds.ts`, `mobile/src/entitlementIds.test.ts`. Modify `mobile/src/purchases.ts`, `mobile/src/bridge.ts`, `mobile/App.tsx`, `src/lib/native.ts`, `src/lib/native.test.ts`, `src/premium/Paywall.tsx`, `src/premium/Paywall.test.tsx`, `src/net/cloud.ts`.

**Interfaces:**
- `fromRevenueCat(ids: string[]): string[]`: maps `__` to `:` once and keeps only ids matching the Phase 1 pattern. It is RN-free, so root vitest can run it.
- `Purchases.manageUrl(): Promise<string | null>`. Changed to async: the URL comes from `CustomerInfo.managementURL`.
- `revenueCat(apiKey: string): Purchases`:
  - `entitlements` = `fromRevenueCat(Object.keys(customerInfo.entitlements.active))`.
  - `products` comes from `getOfferings().current.availablePackages`: `{ id: product.identifier, title, price: priceString, period: subscriptionPeriod ?? undefined }`.
  - `buy` maps error code `"1"` to `cancelled` and `"20"` to `pending`.
  - `restore` returns `restored` or `error`.
- `purchases` is `revenueCat(key)` when the platform key env var is set, else `notConfigured`.
- Bridge page to app: `{ type: 'identity'; userId: string }`. The app calls `logIn(userId)` only for a UUID-shaped id, when configured.
- `StoreProduct` loses `entitlement` (unused by the UI). Ruling.
- `cloudUserId(): Promise<string | null>` in `cloud.ts`: null when cloud is off or the device is offline.

- [ ] Write the test `fromRevenueCat(['premium','no_ads','season_pass__s1','item__quiz-movies','junk id','item__'])`. Expected: `['premium','no_ads','season_pass:s1','item:quiz-movies']`. Run it; expect FAIL. Implement; expect PASS.
- [ ] Update the `productsFrom` tests: a product without `entitlement` is valid. Run them, expect FAIL, implement, expect PASS.
- [ ] Implement the provider, identity and listener. `addCustomerInfoUpdateListener` calls `refreshOwned`.
- [ ] Run `npm run build:app && cd mobile && npx tsc --noEmit`. Expected: clean.

### Task 2: Server entitlements

**Files:** Create `supabase/migrations/20261201000000_premium.sql` (entitlements part), `supabase/tests/premium.test.ts`.

**Interfaces:**
- `public.entitlements(user_id uuid, entitlement text check(pattern), expires_at timestamptz null, updated_at timestamptz, pk(user_id, entitlement))`. RLS: authenticated users select their own rows.
- `private.has_entitlement(p_user uuid, p_required text) returns boolean`: active means `expires_at is null or > now()`. Premium implies `no_ads`, `season_pass:*` and `item:*`, mirroring `grants()`.
- `public.set_entitlements(p_user uuid, p_rows jsonb) returns void`: executable by service_role only. Replaces the user's rows and validates each `{id, expires_at}`.
- `public.my_entitlements()`: security invoker, own active rows.
- `public.delete_my_data()` is replaced to also delete entitlements, shared content and reports.

- [ ] Write the tests (PGlite, both migrations):
  - anon and authenticated can't call `set_entitlements`; service_role can.
  - A user sees only their own rows and cannot insert.
  - `has_entitlement`: Premium implies `no_ads`, `season_pass:x` and `item:y`; an expired row grants nothing; `no_ads` doesn't imply `premium`.
  - `set_entitlements` replaces the set.
  - The existing init tests still pass.
- [ ] Run, expect FAIL; write the migration; expect PASS.

### Task 3: RevenueCat webhook Edge Function

**Files:** Create `supabase/functions/revenuecat-webhook/index.ts` (Deno entry), `supabase/functions/revenuecat-webhook/sync.ts` (pure), `supabase/functions/revenuecat-webhook/sync.test.ts`.

**Interfaces:**
- `authorized(header: string | null, secret: string): boolean`: constant-time compare, false for an empty secret.
- `userIdsOf(event: unknown): string[]`: the UUIDs among `app_user_id`, `original_app_user_id`, `aliases[]`, `transferred_from[]` and `transferred_to[]`, deduplicated.
- `activeRows(subscriber: unknown, now: Date): { id: string; expires_at: string | null }[]`: from `subscriber.entitlements[rcId]`. The expiry is the later of `expires_date` and `grace_period_expires_date`; rows with null expiry are kept; rows expired before `now` are dropped; ids go through `fromRevenueCat`.
- `index.ts` flow:
  - 401 when not authorized, and 200 when the body has no UUID.
  - For each UUID: `GET https://api.revenuecat.com/v1/subscribers/{id}` with `Authorization: Bearer ${REVENUECAT_SECRET_API_KEY}`, then `rpc('set_entitlements')` with the service-role client.
  - 500 on any failure, so RevenueCat retries.

- [ ] Write the tests:
  - `authorized('Bearer x','Bearer x')` is true; `authorized(null,'x')` and `authorized('x','')` are false.
  - `userIdsOf({event:{app_user_id:'$RCAnonymousID:1', aliases:[ALICE]}})` gives `[ALICE]`.
  - `activeRows`: one expired, one active, one lifetime, one in grace. Expected: 3 rows with mapped ids.
- [ ] Run, expect FAIL; implement; expect PASS.

### Task 4: Versioned presets and sharing

**Files:** Create `src/premium/presets.ts`, `src/premium/presets.test.ts`. Modify the migration (shared content), `supabase/tests/premium.test.ts`, `src/net/cloud.ts`, `src/net/cloud.test.ts`.

**Interfaces:**
- `interface Preset<T> { v: 1; id: string; game: string; kind: string; name: string; data: T; updatedAt: number }`.
- `cleanPreset<T>(raw: unknown, expect: { game: string; kind: string; data: (d: unknown) => T | null }): Preset<T> | null`.
- `listPresets(game, kind)`, `savePreset(p)` (max 50 per game and kind), `renamePreset(id, name)`, `deletePreset(id)`, stored under `prost:presets` as `{ v: 1, items: Preset[] }`.
- `PresetError` kinds `'version' | 'game' | 'shape'` from `importPreset(raw, expect)`.
- Server:
  - `public.shared_content(code, owner, game, kind, version, name, data, created_at)`.
  - `share_content(p_game, p_kind, p_version, p_name, p_data)` requires `private.has_entitlement(auth.uid(),'premium')`, at most 200 per owner, data at most 64 KB, game and kind matching `^[a-z0-9-]{1,32}$`.
  - `get_content(p_code)` works for anyone with the code.
  - `unshare_content(p_code)` deletes the owner's row.
  - `report_content(p_code, p_reason)` writes to `content_reports`, at most 20 per reporter per day.
- `cloud.ts`: `shareContent`, `fetchContent`, `unshareContent`, `reportContent`. A CloudError kind `'premium'` maps the server's `42501`.

- [ ] Write the tests:
  - `cleanPreset` rejects v2, the wrong game, a name over 40 characters (trimmed), and bad data.
  - The CRUD round trip works.
  - Server: a free user's share fails, a Premium user's share works, an expired Premium share fails, size and count limits hold, only the owner can unshare, and a report works for a signed-in user.
- [ ] Run, expect FAIL; implement; expect PASS.

### Task 5: Cosmetic inventory, starting with card backs

**Files:** Create `src/premium/cosmetics.ts`, `src/premium/cosmetics.test.ts`, `src/premium/Collection.tsx`. Modify `src/styles/premium.css`, `src/premium/catalog.ts` (`cosmetics.card-backs`, `preview: true`), `src/screens/Settings.tsx`, `src/main.tsx` (apply on start), and the German strings.

**Interfaces:**
- `COSMETICS: { id; category: 'card-back'; name; requires: Entitlement | null }[]`. Free: `classic`. Premium: four pattern backs.
- `selectedCosmetic(category, owned, stored = load('cosmetics')): id`: falls back to the free default when the item is not owned.
- `selectCosmetic(category, id, owned): boolean`: refuses an unowned item.
- `applyCosmetics(owned)`: sets `document.documentElement.dataset.cardBack`.
- Collection sheet: a preview card per back. Locked backs can be previewed; tapping one shows it on the preview card and opens the paywall for `cosmetics.card-backs`.

- [ ] Write the tests:
  - The stored selection `'neon'` with nothing owned gives `'classic'`; with Premium it gives `'neon'`.
  - A junk stored value gives `'classic'`.
  - `selectCosmetic` of a locked item returns false and stores nothing.
- [ ] Run, expect FAIL; implement; expect PASS.
- [ ] Do a design pass with `frontend-design` and take a screenshot.

### Task 6: Docs, verification, review, commit

- [ ] Update `PREMIUM_BILLING_SETUP.md`: RevenueCat steps, entitlement identifiers, keys, the webhook URL and secrets, deploying with `--no-verify-jwt`, and a list of facts to verify against RevenueCat's docs.
- [ ] Update `PREMIUM_SECURITY_AND_DATA.md` with the tables and RLS, and the matrix, including the Pub Quiz Free subset decision recorded for Phase 3.
- [ ] Run `npm test && npm run typecheck && npm run build && npm run build:app && (cd mobile && npm run check)`. Expected: all pass.
- [ ] Run the final reviewer, then commit `feat(premium): RevenueCat, server entitlements, presets, cosmetics` and push.
