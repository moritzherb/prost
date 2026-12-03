# Premium Foundation (Phase 1) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** One entitlement source of truth, a typed feature catalog, a reusable lock and paywall, bridge messages for purchases, ads switched off by entitlement, and a first real gate (Number Flip modes).

**Architecture:** Entitlements live in memory on the page. Only the native app's `entitlements` message, or the dev-only simulator, sets them. `localStorage` is never used, because backups copy it and users can edit it. Pure logic sits in `src/premium/*.ts` with vitest tests. UI is checked with `react-dom/server` markup tests (the repo has no jsdom). The native purchase provider is an interface. Its only implementation in Phase 1 is "not configured", until the owner authorizes a provider.

**Tech Stack:** React 19, TypeScript, Vite, Vitest; Expo 58 / RN 0.88 WebView bridge.

**Spec:** `PROST_PREMIUM_MASTER_PROMPT.md` §3, §4, §5.1; roadmap `docs/PREMIUM_IMPLEMENTATION_PLAN.md`.

## Global Constraints

- Free users have no Premium by default. Cancelled, failed or pending purchases grant nothing.
- A `localStorage` value must never grant an entitlement. The dev simulator must be impossible to use in production builds.
- Prices and products come from store metadata only. If there are none, show "not available yet". Never show a made-up price.
- Locked look: muted but legible, a small closed lock plus a "Premium" label, tappable, opens a paywall for that feature. Accessible label: "Premium feature, locked. Tap to learn more."
- Never lock a Free feature or the base game. Never interrupt a running game.
- Every new visible string has German in `src/i18n/de/*.ts` (`i18n.test.ts` enforces this) and passes the store-safe tests.
- Never log purchase tokens or billing errors.

## Review Focus

1. A saved Number Flip setup with a Premium mode, opened by a Free user (old installs): falls back to Classic, no crash. Tested in Task 6.
2. Entitlements message with junk (non-array, unknown ids, non-strings) from the native side: ignored, user stays Free. Tested in Task 2.
3. A backup restore that contains a forged `prost:premium` key: no effect, because nothing reads it. Tested in Task 2 ("ignores localStorage").
4. A subscription expires mid-session (native sends a shorter list): locks come back. A running game is not interrupted, because the gate checks only at setup or start. Tested in Task 2 + Task 6.
5. The paywall opens with products `null` (provider not configured): shows the unavailable state and Restore, with no price. Tested in Task 5.

---

### Task 1: Entitlement logic and product config

**Files:**
- Create: `src/premium/entitlements.ts`, `src/premium/products.ts`
- Test: `src/premium/entitlements.test.ts`

**Interfaces:**
- Produces: `type Entitlement = 'premium' | 'no_ads' | \`season_pass:${string}\` | \`item:${string}\``; `isEntitlement(x: unknown): x is Entitlement`; `grants(owned: ReadonlySet<Entitlement>, required: Entitlement): boolean`.
- `products.ts`: `PRODUCTS: ProductConfig[]` with `{ id: string; kind: 'subscription' | 'no_ads' | 'season_pass' | 'item'; entitlement: Entitlement; includedInPremium: boolean }`. Product ids are placeholders, documented in `PREMIUM_BILLING_SETUP.md`.

- [ ] Write the tests:
  - `grants(new Set(), 'premium') === false`
  - `premium` grants `no_ads`, `season_pass:s1`, and `item:quiz-movies` (`includedInPremium: true`)
  - `premium` does not grant an item with `includedInPremium: false`
  - `no_ads` grants only `no_ads`, not `premium`
  - `season_pass:s1` grants `season_pass:s1` but not `season_pass:s2` or `premium`
  - `isEntitlement('premium')` is true; `isEntitlement('admin')`, `isEntitlement(1)` and `isEntitlement('item:')` are false
- [ ] Run `npx vitest run src/premium/entitlements.test.ts`. Expected: FAIL.
- [ ] Implement. Run again. Expected: PASS.

### Task 2: Entitlement store and dev simulator

**Files:**
- Create: `src/premium/store.ts`
- Test: `src/premium/store.test.ts`

**Interfaces:**
- Consumes: Task 1.
- Produces:
  - `getEntitlements(): ReadonlySet<Entitlement>`
  - `useEntitlements(): ReadonlySet<Entitlement>` (`useSyncExternalStore`)
  - `applyNative(msg: unknown): void`: takes the `entitlements` message payload `{ active: unknown }`, keeps only valid ids, and replaces the set.
  - `setDevEntitlements(list: Entitlement[], dev = import.meta.env.DEV): void`: throws `Error('dev only')` when `dev` is false.
  - `has(required: Entitlement): boolean`
- `native.ts` calls `applyNative` on `type === 'entitlements'`.

- [ ] Write the tests:
  - The default is an empty set.
  - `applyNative({ active: ['premium', 'bogus', 3] })` gives `{premium}`.
  - `applyNative({ active: 'premium' })` gives an empty set.
  - A shorter list replaces the set; it does not merge.
  - `localStorage.setItem('prost:premium', 'true')` (stub) leaves `has('premium')` false.
  - `setDevEntitlements(['premium'], false)` throws.
  - `setDevEntitlements(['premium'], true)` grants.
- [ ] Run, expect FAIL; implement; run, expect PASS.

### Task 3: Feature catalog and gate hook

**Files:**
- Create: `src/premium/catalog.ts`, `src/premium/useFeature.ts`
- Test: `src/premium/catalog.test.ts`

**Interfaces:**
- Produces:
  - `FEATURES` (`as const` record). Entries: `{ area: string; name: string (tx); description: string (tx); requires: Entitlement; preview: boolean; offline: boolean; cloud: boolean }`.
  - `type FeatureId = keyof typeof FEATURES`.
  - `unlocked(id: FeatureId, owned = getEntitlements()): boolean`.
  - `useFeature(id)` returns `{ unlocked: boolean; gate: <A extends unknown[]>(fn: (...a: A) => void) => (...a: A) => void }`. When locked, `gate` calls `openPaywall(id)` and does not call `fn`.
- Phase 1 entries: `number-flip.tournament`, `number-flip.survival`, `number-flip.daily`, `number-flip.time-attack`, all `requires: 'premium'`, `offline: true`, `cloud: false`.

- [ ] Write the tests:
  - Every entry's `requires` passes `isEntitlement`.
  - Every `name` and `description` is non-empty.
  - `unlocked('number-flip.survival', new Set())` is false; with `premium` it is true.
- [ ] Run, expect FAIL; implement; run, expect PASS.

### Task 4: Bridge and native side

**Files:**
- Modify: `src/lib/native.ts` (ToNative: `products`, `buy {product}`, `restore`, `manage`; FromNative: `entitlements {active}`, `products {items: StoreProduct[] | null}`, `purchase {product, result: 'ok'|'cancelled'|'pending'|'error'|'restored'}`)
- Modify: `mobile/src/bridge.ts` (the same union members)
- Create: `mobile/src/purchases.ts`. Interface `Purchases { entitlements(): Promise<string[]>; products(): Promise<StoreProduct[] | null>; buy(id): Promise<PurchaseResult>; restore(): Promise<string[]>; manageUrl(): string | null }`, plus `notConfigured`: empty entitlements, null products, buy returns `'error'`.
- Modify: `mobile/App.tsx`:
  - On `ready`, send `entitlements`.
  - Handle `products` / `buy` / `restore` / `manage`.
  - `adsOff = active includes 'premium' or 'no_ads'`. When true: no banner, `adBreak` skipped, and the `startAds` consent flow still runs, because a consent choice may already exist and privacy options stay reachable.
- Test: `src/lib/native.test.ts`. A FromNative `entitlements` message reaches `getEntitlements()`.

- [ ] Write the test. Run, expect FAIL. Implement. Run, expect PASS.
- [ ] `cd mobile && npx tsc --noEmit`. Expected: clean.

### Task 5: Lock UI, paywall, Settings entry

**Files:**
- Create: `src/premium/PremiumLock.tsx` (`LockBadge`, `Locked` wrapper: adds `premium-locked`, `aria-label`, and `onClick → openPaywall(id)`)
- Create: `src/premium/Paywall.tsx` (the `Sheet`, mounted once in `App.tsx`; `openPaywall(id?: FeatureId)` through a tiny store)
- Create: `src/premium/premium.css`, imported from the existing global styles.
- Modify: `src/lib/glyphs.ts` (add Lucide `Lock`), `src/screens/Settings.tsx` (row "prost! Premium" that opens the paywall, plus "Restore purchases")
- Modify: `src/i18n/de/app.ts` (German for every new string)
- Test: `src/premium/Paywall.test.tsx`, using `renderToStaticMarkup` on a pure `PaywallBody`.

**Interfaces:**
- `PaywallBody({ feature?: FeatureId; products: StoreProduct[] | null; state: 'idle'|'loading'|'pending'|'ok'|'cancelled'|'error'|'restored'; native: boolean; onBuy; onRestore; onManage })`.

- [ ] Write the tests:
  - `products: null` renders "Not available yet" and no currency.
  - With a feature, renders that feature's name and description.
  - In a browser (`native: false`), renders "Available in the prost! app" and no buy button.
  - The `restored` state renders the restored message.
  - The `LockBadge` markup contains `aria-label="Premium feature, locked. Tap to learn more."`.
- [ ] Run, expect FAIL; implement; run, expect PASS (includes `i18n.test.ts` and `store.test.ts`).
- [ ] Design pass: use `frontend-design:frontend-design` for the paywall and lock look, with the existing tokens in `src/styles`.

### Task 6: Pilot gate, Number Flip

**Files:**
- Modify: `src/games/number-flip/NumberFlip.tsx` (mode buttons wrapped in `Locked` when locked; `onStart` through `gate`)
- Modify: `src/games/number-flip/logic.ts`, adding `allowedMode(mode: Mode, unlocked: (id: FeatureId) => boolean): Mode`.
- Test: `src/games/number-flip/logic.test.ts`

- [ ] Write the tests:
  - `allowedMode('survival', () => false) === 'classic'`.
  - `allowedMode('survival', () => true) === 'survival'`.
  - `allowedMode('classic', () => false) === 'classic'`.
- [ ] Run, expect FAIL; implement; run, expect PASS.
- [ ] The saved setup goes through `allowedMode` on load. Box sizes 9/12, Normal/Hard and the 4-player box stay ungated.

### Task 7: Docs, verification, commit

- [ ] Write `docs/PREMIUM_BILLING_SETUP.md` (product ids, entitlement ids, provider choice pending, manual console steps, restore testing) and `docs/PREMIUM_SECURITY_AND_DATA.md` (why entitlements are not in localStorage or backups, the server-side plan).
- [ ] Run `npm test && npm run typecheck && npm run build && npm run build:app`. Expected: all pass.
- [ ] Run `grep -r "dev only" dist/` after `npm run build`. Expected: no simulator code in the bundle.
- [ ] Run `cd mobile && npm ci && npm run check`. Expected: export succeeds, or a documented environment limit.
- [ ] Update the progress table in `PREMIUM_IMPLEMENTATION_PLAN.md` and the matrix rows. Commit `feat(premium): entitlement foundation, lock UI, paywall`.
