/*
 * RevenueCat entitlement identifiers, as set up in its dashboard, to the app's own ids
 * (src/premium/entitlements.ts): `season_pass__2027-1` is `season_pass:2027-1`, `item__x` is `item:x`.
 * Anything else is dropped. No React Native here: root vitest tests it.
 * The same mapping lives in supabase/functions/revenuecat-webhook/sync.ts (deployed on its own).
 */
const SHAPE = /^(premium|no_ads|(season_pass|item):[a-z0-9][a-z0-9._-]{0,63})$/;

export const fromRevenueCat = (ids: string[]) => ids.map((id) => id.replace('__', ':')).filter((id) => SHAPE.test(id));
