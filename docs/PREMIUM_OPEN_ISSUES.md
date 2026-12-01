# Premium: open issues from Phases 1–2

Fix anything marked **before billing** before live purchases are switched on.

## Fixed

- `set_entitlements` with null input wiped a user's rows. It now refuses, and this is tested.
- Two RevenueCat ids mapping to one entitlement failed the whole sync. The longer one now wins, and this is tested.
- Two webhooks for one user at the same moment could interleave. There is now a per-user advisory lock.
- Reopening the paywall during a purchase re-enabled Buy. It now stays busy until the store answers (`Paywall.tsx`; no component test, because the repo has no DOM test setup).
- A `Purchases.configure` error would have crashed the store app shell. The app now falls back to selling nothing (`mobile/App.tsx`).

## Open

| # | Issue | Where | Severity |
|---|---|---|---|
| 1 | Check the RevenueCat webhook and REST fields, the entitlement id characters and the pricing against current docs (host blocked here) | `PREMIUM_BILLING_SETUP.md` | **before billing** |
| 2 | The store app trusts any UUID the page sends as identity | `mobile/App.tsx` (`shortcut:` comment) | low while the page renders no untrusted HTML |
| 3 | `sync-entitlements` has no per-user rate limit | `supabase/functions/sync-entitlements` | before billing (it costs RevenueCat API calls) |
| 4 | `has_entitlement` ignores `SOLD_SEPARATELY` (empty today) | migration and `src/premium/entitlements.ts` | change both together when the list is used |
| 5 | The RevenueCat customer-info listener is never removed. Harmless, because the app shell never remounts. | `mobile/src/revenuecat.ts` | low |
| 6 | Restore failure shows the purchase-failure text | `src/premium/Paywall.tsx` | low |
| 7 | "Manage subscription" is shown while there is no management URL | `src/premium/Paywall.tsx` | low |
| 9 | Locked Number Flip modes and card backs sit inside radiogroups without the radio role, and there is no arrow-key navigation | `NumberFlip.tsx`, `Collection.tsx` | accessibility |
| 10 | `get_content` and `get_board` have no rate limit against guessing codes | migration | low (887 million codes) |
| 11 | The 200-per-owner share cap is not serialized | migration | low |
| 12 | `revenuecat-webhook` and `sync-entitlements` were never type-checked or run in Deno | `supabase/functions` | before deploy (`supabase functions serve` locally) |
