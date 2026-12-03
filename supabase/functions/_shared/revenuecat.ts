/*
 * RevenueCat to public.entitlements, shared by the webhook (revenuecat-webhook) and the app's own
 * request (sync-entitlements). The pure parts are tested by the app's vitest; syncUser does the
 * network: what a user owns is always read again from RevenueCat's REST API, never taken from
 * a request.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ENTITLEMENT = /^(premium|no_ads|(season_pass|item):[a-z0-9][a-z0-9._-]{0,63})$/;

/** Same mapping as mobile/src/entitlementIds.ts: `season_pass__x` is `season_pass:x`. */
const fromRevenueCat = (id: string) => {
  const mapped = id.replace('__', ':');
  return ENTITLEMENT.test(mapped) ? mapped : null;
};

/** The request carries exactly the Authorization value set up in RevenueCat (compared in constant time). */
export function authorized(header: string | null, secret: string): boolean {
  if (!secret || header == null) return false;
  const a = new TextEncoder().encode(header);
  const b = new TextEncoder().encode(secret);
  let diff = a.length ^ b.length;
  for (let i = 0; i < b.length; i++) diff |= (a[i] ?? 0) ^ b[i];
  return diff === 0;
}

/** The backend users (Supabase ids) an event is about. Anonymous RevenueCat ids are skipped. */
export function userIdsOf(body: unknown): string[] {
  const e = (body as { event?: Record<string, unknown> } | null)?.event;
  if (!e || typeof e !== 'object') return [];
  // Transfer ids first: the webhook syncs at most MAX_USERS_PER_EVENT, and a transfer must reach both sides.
  const all = [e.transferred_from, e.transferred_to, e.app_user_id, e.original_app_user_id, e.aliases].flat();
  return [...new Set(all.filter((id): id is string => typeof id === 'string' && UUID.test(id)).map((id) => id.toLowerCase()))];
}

const time = (v: unknown) => (typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? new Date(v) : null);

/** What a subscriber (REST v1 GET /subscribers/{id}) owns now, as rows for public.set_entitlements. */
export function activeRows(body: unknown, now: Date): { id: string; expires_at: string | null }[] {
  const ents = (body as { subscriber?: { entitlements?: unknown } } | null)?.subscriber?.entitlements;
  if (!ents || typeof ents !== 'object' || Array.isArray(ents)) return [];
  const rows: { id: string; expires_at: string | null }[] = [];
  for (const [rcId, raw] of Object.entries(ents as Record<string, { expires_date?: unknown; grace_period_expires_date?: unknown }>)) {
    const id = fromRevenueCat(rcId);
    if (!id || !raw || typeof raw !== 'object') continue;
    if (raw.expires_date == null) {
      rows.push({ id, expires_at: null });
      continue;
    }
    const ends = [time(raw.expires_date), time(raw.grace_period_expires_date)].filter((d): d is Date => d != null);
    if (!ends.length) continue;
    const last = new Date(Math.max(...ends.map((d) => d.getTime())));
    if (last > now) rows.push({ id, expires_at: last.toISOString() });
  }
  return rows;
}

/** Minimal shape of the supabase-js client used here (service role). */
export interface Db {
  rpc(fn: string, args: Record<string, unknown>): PromiseLike<{ data?: unknown; error: unknown }>;
}

/** A REST v1 subscriber answer: anything else (an API change, an error page) is never stored. */
const isSubscriber = (body: unknown) => {
  const ents = (body as { subscriber?: { entitlements?: unknown } } | null)?.subscriber?.entitlements;
  return !!ents && typeof ents === 'object' && !Array.isArray(ents);
};

/** RevenueCat gets this long to answer; then the sync fails (and is retried by its caller). */
export const REVENUECAT_TIMEOUT_MS = 10_000;

/**
 * Read the user's state from RevenueCat and store it; throws on any failure (the caller answers
 * 500). A malformed answer throws too: storing it would wipe what the user owns.
 */
export async function syncUser(db: Db, user: string, revenueCatSecret: string, now = new Date(), fetcher: typeof fetch = fetch) {
  if (!UUID.test(user)) throw new Error('bad user');
  if (!revenueCatSecret) throw new Error('not configured');
  const res = await fetcher(`https://api.revenuecat.com/v1/subscribers/${encodeURIComponent(user)}`, {
    headers: { Authorization: `Bearer ${revenueCatSecret}` },
    signal: AbortSignal.timeout(REVENUECAT_TIMEOUT_MS),
  });
  // No details anywhere: they may hold purchase data.
  if (!res.ok) throw new Error('revenuecat unavailable');
  const body: unknown = await res.json();
  if (!isSubscriber(body)) throw new Error('revenuecat answer malformed');
  const { error } = await db.rpc('set_entitlements', { p_user: user, p_rows: activeRows(body, now) });
  if (error) throw new Error('sync failed');
}
