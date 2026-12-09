# prost! Premium: implementation plan

Spec: `PROST_PREMIUM_MASTER_PROMPT.md` (uploaded by the owner on 2026-12-01; not in the repo). Feature-by-feature status: `docs/PREMIUM_FEATURE_MATRIX.md`.

This file is the roadmap and the progress log. Each phase gets its own task-level plan in `docs/superpowers/plans/` when it starts. Phase 1's plan is `docs/superpowers/plans/2026-12-01-premium-foundation.md`.

## Progress

| Phase | Scope | Status | Commit |
|---|---|---|---|
| 0 | Audit, plan, feature matrix | done | see git log: `docs: premium audit, plan and feature matrix` |
| 1 | Entitlements, feature catalog, lock UI, paywall, bridge, ads gate, dev simulator; pilot gate on Number Flip | done (real purchases blocked on provider choice) | see git log: `feat(premium): entitlement foundation, lock UI, paywall` |
| 2 | RevenueCat provider, server entitlements + webhook, presets + sharing, cosmetic inventory (card backs) | done in code; remote migration, secrets, deploy and store setup are owner steps | see git log: `feat(premium): RevenueCat, server entitlements, presets, cosmetics` |
| 3 | Per-game Premium features (27 games) | done in code (batches 1–7; batch 8: 5000 rooms, Horse Race finish and labels, Pub Quiz first-release boundaries) | see git log: `Batch …` commits |
| – | Release readiness (batch 8) | audit and real-device room test plan written; **release blocked** on the room test, migrations, function deploy and billing (owner) | `docs/PREMIUM_RELEASE_READINESS.md`, `docs/PREMIUM_ROOM_TEST_PLAN.md` |
| – | Pre-release hardening (batch 9) | billing UX, a11y, identity review, Edge Function hardening and rate limit (migration not applied), Mystery Race safety tests, privacy docs; **release still blocked** on the room test, migrations, deploy, billing and store forms (owner) | `docs/PREMIUM_RELEASE_READINESS.md` |
| 4 | Hub (5 areas), friends, groups, feed, Game Nights, Host Mode, Cloud Sync | done in code except Advanced Host Mode and Premium profile styling; social and cloud sync migrations not applied (owner) | see git log: `Hub (Phase 4…)` commits |
| 5 | Achievements, Season Pass, XP ledger, store items | done in code; progress migration not applied, no season or reward configured (owner content) | see git log: `Progression (Phase 5)…` |
| 6 | iOS WidgetKit, Android widgets and shortcuts, deep links | deep links and Android shortcuts/widget done in code (device check by the owner); iOS Home Screen widget (`expo-widgets`) and Quick Actions done in code, not yet compiled or device-tested (`docs/NATIVE_RELEASE_CHECKS.md`) | see git log: `Native (Phase 6)…` |
| 7 | Final QA and handoff | not started | |

## Audit baseline (2026-12-01, branch `claude/busy-mccarthy-am20vd` at `b148c7d`, clean tree)

- `npm test`: 46 files, 331 tests, all pass. `npm run typecheck`: clean. `npm run build`: passes (chunk-size warning only).
- No lint script exists in `package.json`. The phase gate is therefore test + typecheck + build. Adding a linter is out of scope; it would reformat the codebase.
- `mobile` `npm run check` was not run in the baseline. It needs `mobile/node_modules` and runs `expo export`. It is run at Phase 1 end.

### Game registry: 27, not 28

`src/games/registry.ts` registers 27 games, the same 27 the spec lists. `src/games/solo` and `src/games/vote` are shared UI helpers (patience-game cards, the vote card game shell), not games. Git history (211 commits) shows no removed game `index.ts`. **There is no 28th game.** The matrix covers 27.

### Architecture facts that shape the design

- **Web app in a WebView.** The store app (`mobile/`) renders the web bundle. Messages go through `src/lib/native.ts` (page side) and `mobile/src/bridge.ts` (native side).
- **Storage.** All app data is in `localStorage` under `prost:` keys (`src/lib/storage.ts`). The native app mirrors it. Cloud backup (`src/net/cloud.ts collectBackup`) copies **every** `prost:` key except the auth session.
  - Consequence: entitlement state must **never** live in `localStorage`. It would be editable, and a backup restore would copy it to another phone. Entitlements live in memory on the page and are pushed by the native app on every launch. The native purchase SDK keeps its own offline cache.
- **Supabase.** One migration (`supabase/migrations/20261103000000_init.sql`): `boards` and `backups`, RLS on, closed tables, all access through `security definer` functions. Tests run against PGlite (`supabase/tests/db.test.ts`). The remote project `prost` (`tjvbycnhkilhvvgmnfki`, eu-west-1) is reachable through the Supabase MCP. **No migration is applied remotely without the owner's go-ahead.**
- **Ads.** `mobile/src/ads.ts`: UMP consent, then ATT, then AdMob. Interstitials only at a natural pause (`break` message on leaving a game). A banner is shown on menus.
- **i18n.** `t()` / `tx()` with English keys. German lives in `src/i18n/de/*.ts`. `src/i18n/i18n.test.ts` fails on any string without German. Store-safe wording: `src/i18n/store.ts` with `store.test.ts`.
- **No billing SDK** in `mobile/package.json`. `docs/superpowers/plans/2026-11-18-veroeffentlichung-und-einnahmen.md` Task 9 already planned `isPro / buyPro / restorePurchases` with RevenueCat as the recommendation, but it was not implemented.
- **Deep link scheme** `prost` already exists in `mobile/app.config.ts`. Web routing is hash-based (`src/lib/router.ts`, `paths`).

### Approved Premium features that already exist for free today

The spec moves these behind Premium. Existing users will lose them:

- Number Flip: Tournament, Survival, Daily challenge and Time attack are all live and free (`src/games/number-flip`).
- Bus Driver: Diamond and Zigzag routes are live and free (`src/games/bus-driver/board.ts`).
- Party: the board editor, saved custom boards, and loading shared boards by code are live and free (`src/games/party/Editor.tsx`, `boards.ts`, `cloud.ts`).

Decision, following spec §2.8 "no breaking existing user data": boards a user already saved stay on the phone and stay playable. Only creating and editing new custom boards, and loading friends' boards, are gated. The spec gates the rest as approved.

## Architecture

### Entitlements (Phase 1)

- `src/premium/entitlements.ts` holds the pure logic. It defines entitlement ids (`premium`, `no_ads`, `season_pass:<id>`, `item:<productId>`) and `grants(owned, required)`. `premium` implies `no_ads`. An active subscription unlocks every Premium-track season and every item flagged `includedInPremium` in the product config.
- `src/premium/store.ts` is the in-memory state with `useEntitlements()`. Its source is the native app's `entitlements` message. In a browser it is always Free, because web billing is out of scope (see below).
- Dev simulator: `setDevEntitlements()` works only when `import.meta.env.DEV` is true. Vite strips it from production builds. A test checks that it throws when `DEV` is false.
- `src/premium/catalog.ts` is the typed feature catalog: id, area, name, description, required entitlement, previewable, offline, needs cloud. Entries are added in the phase that ships the feature.
- `src/premium/PremiumLock.tsx`:
  - `useFeature(id)` returns `{ unlocked, gate(fn) }`.
  - `<LockBadge/>` is the lock icon plus the PREMIUM label.
  - `.premium-locked` styling: muted, still legible, still tappable.
  - Tapping a locked feature opens the paywall for that feature.
- `src/premium/Paywall.tsx` is a sheet with these parts:
  - Contextual feature copy.
  - Products from store metadata, or an "unavailable" state. Prices are never invented.
  - Purchase states: loading, pending, success, cancelled, error, restored.
  - Restore Purchases and Manage subscription.
  - Terms and privacy links.
- Bridge, page to app: `products`, `buy`, `restore`, `manage`. App to page: `entitlements`, `products`, `purchase`.
- `mobile/src/purchases.ts` is a provider interface plus a "not configured" implementation. The real provider comes after the owner's decision (see Blockers).
- Ads: the native side skips banners and interstitials when it holds `no_ads` or `premium`.

### Server-side entitlement (Phase 2+)

- Client entitlement state is presentation only.
- Server actions that need Premium (sharing custom content, publishing, Premium social analytics) check `public.entitlements`. That table is written only by a trusted webhook handler, a Supabase Edge Function with the provider's signing secret.
- Until that pipeline exists, server-side Premium actions stay disabled. They do not trust the client.

### Web billing

Out of scope for Phase 1. The browser/PWA build shows Premium as "available in the app". This needs no web payment provider and avoids cross-platform entitlement rules for now. It is documented in `PREMIUM_BILLING_SETUP.md`.

## Blockers and owner decisions

1. ~~Billing provider~~: **RevenueCat approved 2026-12-01.** Pricing must be checked by the owner before launch.
   Original note: **Billing provider (needs authorization, costs money).** RevenueCat (`react-native-purchases`) is the spec's preferred candidate. It is free up to a monthly revenue threshold, then takes a share of revenue. The owner must authorize it, per the "no paid services without authorization" rule. The alternative is `expo-iap` / `react-native-iap`. That is free, but it needs our own receipt validation server: more code and more risk. Phase 1 is provider-agnostic.
2. **Store console setup:** App Store Connect and Play Console products, subscription group and RevenueCat project. These are manual owner steps (`PREMIUM_BILLING_SETUP.md`).
3. **Remote Supabase migrations:** the owner's go-ahead is needed before each one is applied.
4. **Native widgets (Phase 6)** need Xcode or EAS to build and a device to verify. This container cannot build iOS. The code and config plugin can be written here; verification is the owner's job on a device.
5. **Unconfigured product values:** prices, season start dates, XP thresholds, reward lists, the Free Pub Quiz subset, and which purchasable packs Premium includes. These are config with placeholders, never invented.

## Scope reality

The spec is a multi-month programme: 27 games with about 150 game features, a social network, a season system, billing and native widgets. It is executed phase by phase, each phase tested and committed. The matrix states plainly what is done, partial or not started. Nothing is reported as done until it is wired to the UI and tested.
