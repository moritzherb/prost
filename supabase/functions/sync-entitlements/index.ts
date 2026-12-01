// The app asks: "re-read my purchases from RevenueCat". Needed after a purchase made before the
// store app knew the user (it moves to the user on RevenueCat logIn, which sends no webhook), and
// after a restore. Only for the signed-in caller: the user comes from the verified JWT, never
// from the request body. Deployed with JWT checks on (the default).
//
// Secret: REVENUECAT_SECRET_API_KEY (as for revenuecat-webhook).
import { syncUser } from '../_shared/revenuecat.ts';
import { env, serviceClient } from '../_shared/supabase.ts';

// The app calls from its own origin (the website, or the store app's page under it).
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const reply = (body: string | null, status = 200) => new Response(body, { status, headers: CORS });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return reply(null, 204);
  if (req.method !== 'POST') return reply('method not allowed', 405);
  const jwt = req.headers.get('Authorization')?.replace(/^Bearer /, '') ?? '';
  const db = serviceClient();
  const { data, error } = await db.auth.getUser(jwt);
  if (error || !data.user) return reply('unauthorized', 401);
  try {
    await syncUser(db, data.user.id, env('REVENUECAT_SECRET_API_KEY'));
    return reply('ok');
  } catch {
    return reply('sync failed', 500);
  }
});
