// RevenueCat webhook: RevenueCat calls this whenever a customer's purchases change. It checks the
// shared Authorization value, then re-reads every named user's state from RevenueCat (the event
// is only the trigger) into public.entitlements, and pays Dice Coin packages bought since (each
// store transaction once, public.coin_purchases_record). A CANCELLATION event for a transaction
// RevenueCat no longer lists is a refund or chargeback of a coin package: public.coin_refund_record
// records it once and takes back the coins still left from it. Any failure answers 500, so
// RevenueCat sends it again; users already synced are simply synced once more. The handling is
// _shared/handlers.ts.
//
// Secrets (supabase secrets set …, never in the repo):
//   REVENUECAT_WEBHOOK_AUTH      the exact Authorization header value configured in RevenueCat
//   REVENUECAT_SECRET_API_KEY    RevenueCat secret API key (v1)
// Deploy without JWT checks (RevenueCat has no Supabase token): see docs/PREMIUM_BILLING_SETUP.md.
import { handleWebhook } from '../_shared/handlers.ts';
import type { Db } from '../_shared/revenuecat.ts';
import { env, serviceClient } from '../_shared/supabase.ts';

Deno.serve((req) =>
  handleWebhook(req, {
    webhookAuth: env('REVENUECAT_WEBHOOK_AUTH'),
    revenueCatKey: env('REVENUECAT_SECRET_API_KEY'),
    db: () => serviceClient() as unknown as Db,
  }),
);
