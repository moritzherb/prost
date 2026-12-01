// RevenueCat webhook: RevenueCat calls this whenever a customer's purchases change. It checks the
// shared Authorization value, reads each named user's current state from RevenueCat's REST API
// (the source of truth; the event itself is only the trigger) and replaces their rows in
// public.entitlements. Any failure answers 500, so RevenueCat sends it again.
//
// Secrets (supabase secrets set …, never in the repo):
//   REVENUECAT_WEBHOOK_AUTH      the exact Authorization header value configured in RevenueCat
//   REVENUECAT_SECRET_API_KEY    RevenueCat secret API key (v1), read-only use
// SUPABASE_URL and SUPABASE_SECRET_KEYS (or the legacy SUPABASE_SERVICE_ROLE_KEY, retired end of 2026)
// are provided by Supabase.
// Deploy without JWT checks (RevenueCat has no Supabase token): see docs/PREMIUM_BILLING_SETUP.md.
import { createClient } from 'npm:@supabase/supabase-js@2.118.0';
import { activeRows, authorized, userIdsOf } from './sync.ts';

const env = (name: string) => Deno.env.get(name) ?? '';

/** The project's secret key (acts as service_role): the new `default` secret key, else the legacy one. */
function secretKey() {
  try {
    return JSON.parse(env('SUPABASE_SECRET_KEYS'))['default'] ?? env('SUPABASE_SERVICE_ROLE_KEY');
  } catch {
    return env('SUPABASE_SERVICE_ROLE_KEY');
  }
}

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

  const db = createClient(env('SUPABASE_URL'), secretKey(), { auth: { persistSession: false } });
  for (const user of users) {
    const res = await fetch(`https://api.revenuecat.com/v1/subscribers/${encodeURIComponent(user)}`, {
      headers: { Authorization: `Bearer ${env('REVENUECAT_SECRET_API_KEY')}` },
    });
    // No details in the log: they may hold purchase data.
    if (!res.ok) return new Response('revenuecat unavailable', { status: 500 });
    const { error } = await db.rpc('set_entitlements', { p_user: user, p_rows: activeRows(await res.json(), new Date()) });
    if (error) return new Response('sync failed', { status: 500 });
  }
  return new Response('ok');
});
