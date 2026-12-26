/*
 * The two Edge Functions' request handling, apart from Deno.serve and the real clients so it can be
 * tested (supabase/functions/_shared/handlers.test.ts, in the app's vitest). index.ts in each
 * function passes the real environment and clients.
 */
import { authorized, refundsOf, syncUser, userIdsOf, type Db } from './revenuecat.ts';

/** A webhook body larger than this is refused (RevenueCat events are a few KB). */
export const MAX_BODY_BYTES = 64 * 1024;
/** At most this many users are synced for one event (each costs a RevenueCat API call). */
export const MAX_USERS_PER_EVENT = 10;
/** Told to a rate-limited caller (the window in claim_entitlement_sync, migration 20261203000000). */
export const RETRY_AFTER_S = 600;

type Sync = typeof syncUser;

export interface WebhookDeps {
  /** REVENUECAT_WEBHOOK_AUTH: the exact Authorization value set up in RevenueCat. */
  webhookAuth: string;
  /** REVENUECAT_SECRET_API_KEY. */
  revenueCatKey: string;
  db: () => Db;
  sync?: Sync;
}

/** Read a body up to `max` bytes; null when it is larger. */
async function boundedText(req: Request, max: number): Promise<string | null> {
  const declared = Number(req.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > max) return null;
  if (!req.body) return '';
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel().catch(() => {});
      return null;
    }
    chunks.push(value);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) {
    all.set(c, at);
    at += c.byteLength;
  }
  return new TextDecoder().decode(all);
}

/**
 * RevenueCat's webhook: only with the shared Authorization value; the event only says whom to
 * re-read, what they own always comes from RevenueCat's REST API. Any failed sync answers 500, so
 * RevenueCat sends the event again.
 */
export async function handleWebhook(req: Request, deps: WebhookDeps): Promise<Response> {
  if (req.method !== 'POST') return new Response('method not allowed', { status: 405 });
  if (!authorized(req.headers.get('Authorization'), deps.webhookAuth)) return new Response('unauthorized', { status: 401 });
  if (!deps.revenueCatKey) return new Response('not configured', { status: 500 });
  const text = await boundedText(req, MAX_BODY_BYTES);
  if (text == null) return new Response('too large', { status: 413 });
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return new Response('bad request', { status: 400 });
  }
  const users = userIdsOf(body).slice(0, MAX_USERS_PER_EVENT);
  if (!users.length) return new Response('nothing to sync');
  const db = deps.db();
  const sync = deps.sync ?? syncUser;
  // Every user gets their sync even if one fails; then the whole event is retried.
  const results = await Promise.allSettled(users.map((user) => sync(db, user, deps.revenueCatKey)));
  if (!results.every((r) => r.status === 'fulfilled')) return new Response('sync failed', { status: 500 });
  // A refund (E14): the event names the transaction, and RevenueCat no longer lists it for anyone
  // in the event. The database records each refund once, so a resent event changes nothing.
  const listed = new Set(results.flatMap((r) => (r.status === 'fulfilled' && r.value ? [...r.value] : [])));
  const refunds = refundsOf(body);
  for (const txn of refunds.transactions) {
    // Its own event came before RevenueCat's list changed: ask for it again, or the refund is lost.
    if (listed.has(txn)) return new Response('refund not visible yet', { status: 500 });
    const { error } = await db.rpc('coin_refund_record', { p_transaction: txn, p_reason: refunds.reason });
    if (error) return new Response('sync failed', { status: 500 });
  }
  return new Response('ok');
}

export interface SyncDb extends Db {
  auth: { getUser(jwt: string): PromiseLike<{ data: { user: { id: string } | null } | null; error: unknown }> };
}

export interface SyncDeps {
  revenueCatKey: string;
  db: () => SyncDb;
  sync?: Sync;
}

// The app calls from its own origin (the website, or the store app's page under it).
export const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const reply = (body: string | null, status = 200, extra: Record<string, string> = {}) => new Response(body, { status, headers: { ...CORS, ...extra } });

/** A bearer token shaped like a JWT (three base64url parts), else null. */
export const bearer = (header: string | null) => /^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/.exec(header ?? '')?.[1] ?? null;

/**
 * "Re-read my purchases": only for the signed-in caller, whose id comes from the verified token
 * (never from the request, which is not read at all). Each user may ask a few times per window
 * (claim_entitlement_sync, counted in the database, so no other phone, retry or changed request
 * gets around it); a limiter that can't be asked refuses (503) rather than letting calls through.
 */
export async function handleSync(req: Request, deps: SyncDeps): Promise<Response> {
  if (req.method === 'OPTIONS') return reply(null, 204);
  if (req.method !== 'POST') return reply('method not allowed', 405);
  const jwt = bearer(req.headers.get('Authorization'));
  if (!jwt) return reply('unauthorized', 401);
  if (!deps.revenueCatKey) return reply('not configured', 500);
  const db = deps.db();
  const { data, error } = await db.auth.getUser(jwt);
  const user = data?.user?.id;
  if (error || !user) return reply('unauthorized', 401);
  const claim = await db.rpc('claim_entitlement_sync', { p_user: user });
  if (claim.error) return reply('try again later', 503, { 'Retry-After': '60' });
  if (claim.data !== true) return reply('too many requests', 429, { 'Retry-After': String(RETRY_AFTER_S) });
  try {
    await (deps.sync ?? syncUser)(db, user, deps.revenueCatKey);
    return reply('ok');
  } catch {
    return reply('sync failed', 500);
  }
}

/** A delete-account body is one short field; anything larger is refused. */
export const MAX_DELETE_BODY_BYTES = 1024;

export interface DeleteDb {
  auth: {
    getUser(jwt: string): PromiseLike<{ data: { user: { id: string; is_anonymous?: boolean; identities?: { provider: string; identity_data?: Record<string, unknown> }[] } | null } | null; error: unknown }>;
    admin: { deleteUser(id: string): PromiseLike<{ error: unknown }> };
  };
  rpc(fn: 'account_delete', args: { p_user: string; p_confirm: string }): PromiseLike<{ data: unknown; error: unknown }>;
  storage: {
    from(bucket: string): {
      list(folder: string, options: { limit: number }): PromiseLike<{ data: { name: string }[] | null; error: unknown }>;
      remove(paths: string[]): PromiseLike<{ error: unknown }>;
    };
  };
}

export interface DeleteDeps {
  db: () => DeleteDb;
  /** Revokes our access to this Apple user (apple.ts); absent while Apple's key is not set up. */
  revoke?: (code: string, subject: string) => Promise<void>;
}

/**
 * "Delete my account": only for the signed-in caller (the user comes from the verified token, never
 * from the request), and only when they typed their username (or, without one, their email):
 * public.account_delete checks that and removes every row, then their files and the auth user go. A guest
 * has nothing to type and uses delete_my_data instead. Subscriptions are not cancelled here (the
 * stores manage them); the app says so before asking. If deleting the files or the auth user fails after the data
 * is gone, the answer is 500 and the next one takes the e-mail (the username is gone too).
 *
 * An account with an Apple sign-in is also cut loose at Apple, with the one-time code the iPhone app
 * sends (`apple`). That comes last and never stops a deletion: without a code, without our Apple key
 * or when Apple refuses, the answer says `apple: 'manual'` and the app tells the user where to do it.
 */
export async function handleDeleteAccount(req: Request, deps: DeleteDeps): Promise<Response> {
  if (req.method === 'OPTIONS') return reply(null, 204);
  if (req.method !== 'POST') return reply('method not allowed', 405);
  const jwt = bearer(req.headers.get('Authorization'));
  if (!jwt) return reply('unauthorized', 401);
  const text = await boundedText(req, MAX_DELETE_BODY_BYTES);
  if (text == null) return reply('too large', 413);
  let confirm: unknown;
  let code: unknown;
  try {
    ({ confirm, apple: code } = (JSON.parse(text) ?? {}) as { confirm?: unknown; apple?: unknown });
  } catch {
    return reply('bad request', 400);
  }
  if (typeof confirm !== 'string' || !confirm.trim()) return reply('bad request', 400);
  const db = deps.db();
  const { data, error } = await db.auth.getUser(jwt);
  const user = data?.user;
  if (error || !user) return reply('unauthorized', 401);
  if (user.is_anonymous) return reply('not an account', 403);
  const done = await db.rpc('account_delete', { p_user: user.id, p_confirm: confirm });
  if (done.error) return reply('delete failed', 500);
  if (done.data !== true) return reply('confirmation does not match', 403);
  // The pictures and videos of their stories: no row's deletion takes a file along, and Supabase keeps a user who has files.
  const bucket = db.storage.from('stories');
  const files = await bucket.list(user.id, { limit: 1000 });
  if (files.error || !files.data) return reply('delete failed', 500);
  if (files.data.length && (await bucket.remove(files.data.map((f) => `${user.id}/${f.name}`))).error) return reply('delete failed', 500);
  const gone = await db.auth.admin.deleteUser(user.id);
  if (gone.error) return reply('delete failed', 500);
  const subject = user.identities?.find((i) => i.provider === 'apple')?.identity_data?.sub;
  if (typeof subject !== 'string') return reply('deleted');
  let apple = 'manual';
  if (deps.revoke && typeof code === 'string' && code) {
    await deps.revoke(code, subject).then(
      () => (apple = 'revoked'),
      // Apple's status only: neither the code nor a token.
      (e) => console.error('apple revocation failed:', e instanceof Error ? e.message : 'unknown'),
    );
  }
  return reply(JSON.stringify({ apple }), 200, { 'Content-Type': 'application/json' });
}
