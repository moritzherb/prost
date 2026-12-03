// The app asks: "re-read my purchases from RevenueCat". Needed after a purchase made before the
// store app knew the user (it moves to the user on RevenueCat logIn, which sends no webhook), and
// after a restore. Only for the signed-in caller: the user comes from the verified JWT, never
// from the request. Rate-limited per user in the database (claim_entitlement_sync, migration
// 20261203000000). Deployed with JWT checks on (the default). The handling is _shared/handlers.ts.
//
// Secret: REVENUECAT_SECRET_API_KEY (as for revenuecat-webhook).
import { handleSync, type SyncDb } from '../_shared/handlers.ts';
import { env, serviceClient } from '../_shared/supabase.ts';

Deno.serve((req) =>
  handleSync(req, {
    revenueCatKey: env('REVENUECAT_SECRET_API_KEY'),
    db: () => serviceClient() as unknown as SyncDb,
  }),
);
