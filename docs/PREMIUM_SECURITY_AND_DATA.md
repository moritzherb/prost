# Premium: security and data

## Entitlements

- **Source:** the purchase provider in the store app. The app sends `entitlements { active }` to the page on every start, after every purchase and after every restore. The page keeps the list **in memory only** (`src/premium/store.ts`).
- **Never in localStorage.** Users can edit `localStorage`, and cloud backups (`collectBackup`) copy every `prost:` key to another phone. A test sets `prost:premium` in storage and checks that it grants nothing.
- **Validation:** ids from the native side are checked against a strict pattern. A message that isn't a list grants nothing. Each message replaces the whole set, so an expired subscription locks again.
- **Offline:** the provider SDK keeps its own signed cache on the device. If the provider can't answer, the app keeps the last list it had in this session. It never invents one.
- **Gates:** UI (`Locked`) and actions (`gated`, and checks repeated at game start, e.g. Number Flip `allowedMode`).
- **Client state is presentation only.** Server actions that need Premium will check a server-side `entitlements` table written by a signed webhook (Phase 2). Until then, no server action trusts a client claim of Premium.
- **Logs:** no purchase tokens and no store error details are logged or sent to the page. The page sees only `ok | cancelled | pending | error | restored`.

## Backups

- Unchanged format. Entitlements are not in a backup. A restored phone gets its purchases back through Restore Purchases, from the store.
- New Premium data (presets, inventory, Phase 2+) will use versioned `prost:` keys. Each is listed here when it is added.

## Supabase

- No new tables in Phase 1. The existing tables `boards` and `backups` are untouched.
- Planned (Phase 2+), each with RLS deny-by-default and access through `security definer` functions:
  - `entitlements`, written only by the webhook function.
  - Content and presets with share codes.
  - Social tables.
- Remote migrations are applied only after the owner's go-ahead.
