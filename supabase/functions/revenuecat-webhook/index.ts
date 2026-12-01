// RevenueCat webhook: RevenueCat calls this whenever a customer's purchases change. It checks the
// shared Authorization value, then re-reads every named user's state from RevenueCat (the event
// is only the trigger) into public.entitlements. Any failure answers 500, so RevenueCat sends it
// again; users already synced are simply synced once more.
//
// Secrets (supabase secrets set …, never in the repo):
//   REVENUECAT_WEBHOOK_AUTH      the exact Authorization header value configured in RevenueCat
//   REVENUECAT_SECRET_API_KEY    RevenueCat secret API key (v1)
// Deploy without JWT checks (RevenueCat has no Supabase token): see docs/PREMIUM_BILLING_SETUP.md.
import { authorized, syncUser, userIdsOf } from '../_shared/revenuecat.ts';
import { env, serviceClient } from '../_shared/supabase.ts';

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('method not allowed', { status: 405 });
  if (!authorized(req.headers.get('Authorization'), env('REVENUECAT_WEBHOOK_AUTH'))) return new Response('unauthorized', { status: 401 });

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return new Response('bad request', { status: 400 });
  }
  const users = userIdsOf(body);
  if (!users.length) return new Response('nothing to sync');

  const db = serviceClient();
  // Every user gets their sync even if one fails; then the whole event is retried.
  const results = await Promise.allSettled(users.map((user) => syncUser(db, user, env('REVENUECAT_SECRET_API_KEY'))));
  return results.every((r) => r.status === 'fulfilled') ? new Response('ok') : new Response('sync failed', { status: 500 });
});
