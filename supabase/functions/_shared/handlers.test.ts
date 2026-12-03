import { describe, expect, it } from 'vitest';
import { bearer, handleSync, handleWebhook, MAX_BODY_BYTES, MAX_USERS_PER_EVENT, type SyncDb } from './handlers';
import { syncUser, type Db } from './revenuecat';

const ALICE = '11111111-1111-4111-8111-111111111111';
const BOB = '22222222-2222-4222-8222-222222222222';
const AUTH = 'Bearer webhook-secret';
const JWT = 'aaa.bbb.ccc';

const post = (body: unknown, headers: Record<string, string> = {}) => new Request('http://x/fn', { method: 'POST', headers, body: typeof body === 'string' ? body : JSON.stringify(body) });

/** A fake sync that records whom it was asked about. */
const recorder = (fail: string[] = []) => {
  const seen: string[] = [];
  const sync = (async (_db: Db, user: string) => {
    seen.push(user);
    if (fail.includes(user)) throw new Error('x');
  }) as typeof syncUser;
  return { seen, sync };
};
const noDb = () => ({ rpc: async () => ({ error: null }) });

describe('revenuecat-webhook', () => {
  const deps = (sync: typeof syncUser) => ({ webhookAuth: AUTH, revenueCatKey: 'rc', db: noDb, sync });

  it('refuses anything but a POST with the exact shared Authorization value, before reading the body', async () => {
    const { seen, sync } = recorder();
    expect((await handleWebhook(new Request('http://x', { method: 'GET' }), deps(sync))).status).toBe(405);
    expect((await handleWebhook(post({ event: { app_user_id: ALICE } }), deps(sync))).status).toBe(401);
    expect((await handleWebhook(post({ event: { app_user_id: ALICE } }, { Authorization: 'Bearer webhook-secreT' }), deps(sync))).status).toBe(401);
    // Not set up (no secret): nobody gets in.
    expect((await handleWebhook(post({ event: { app_user_id: ALICE } }, { Authorization: '' }), { ...deps(sync), webhookAuth: '' })).status).toBe(401);
    expect(seen).toEqual([]);
  });

  it('re-reads every backend user the event names (the event is only the trigger)', async () => {
    const { seen, sync } = recorder();
    const res = await handleWebhook(post({ event: { type: 'TRANSFER', transferred_from: [ALICE], transferred_to: [BOB], entitlement_ids: ['premium'] } }, { Authorization: AUTH }), deps(sync));
    expect(res.status).toBe(200);
    expect(seen).toEqual([ALICE, BOB]);
  });

  it('a failed sync answers 500 so RevenueCat sends the event again', async () => {
    const { sync } = recorder([BOB]);
    expect((await handleWebhook(post({ event: { app_user_id: ALICE, aliases: [BOB] } }, { Authorization: AUTH }), deps(sync))).status).toBe(500);
  });

  it('bad JSON, an oversized body, no backend user, or no RevenueCat key: refused or nothing done', async () => {
    const { seen, sync } = recorder();
    expect((await handleWebhook(post('{nope', { Authorization: AUTH }), deps(sync))).status).toBe(400);
    expect((await handleWebhook(post('x'.repeat(MAX_BODY_BYTES + 1), { Authorization: AUTH }), deps(sync))).status).toBe(413);
    expect((await handleWebhook(post({ event: { app_user_id: '$RCAnonymousID:1' } }, { Authorization: AUTH }), deps(sync))).status).toBe(200);
    expect((await handleWebhook(post({ event: { app_user_id: ALICE } }, { Authorization: AUTH }), { ...deps(sync), revenueCatKey: '' })).status).toBe(500);
    expect(seen).toEqual([]);
  });

  it('syncs at most a handful of users for one event', async () => {
    const { seen, sync } = recorder();
    const many = Array.from({ length: 30 }, (_, i) => `${String(i).padStart(8, '0')}-1111-4111-8111-111111111111`);
    await handleWebhook(post({ event: { aliases: many } }, { Authorization: AUTH }), deps(sync));
    expect(seen).toHaveLength(MAX_USERS_PER_EVENT);
  });

  it('a transfer reaches both sides even with many aliases', async () => {
    const { seen, sync } = recorder();
    const many = Array.from({ length: 30 }, (_, i) => `${String(i).padStart(8, '0')}-1111-4111-8111-111111111111`);
    await handleWebhook(post({ event: { type: 'TRANSFER', aliases: many, transferred_from: [ALICE], transferred_to: [BOB] } }, { Authorization: AUTH }), deps(sync));
    expect(seen).toContain(ALICE);
    expect(seen).toContain(BOB);
  });
});

describe('sync-entitlements', () => {
  /** A fake service client: who the token belongs to, and what the limiter says. */
  const db = (user: string | null, claim: { data?: unknown; error?: unknown } = { data: true }) => {
    const calls: { fn: string; args: Record<string, unknown> }[] = [];
    const tokens: string[] = [];
    const client: SyncDb = {
      auth: { getUser: async (jwt) => (tokens.push(jwt), user ? { data: { user: { id: user } }, error: null } : { data: { user: null }, error: new Error('bad jwt') }) },
      rpc: async (fn, args) => (calls.push({ fn, args }), { data: claim.data, error: claim.error ?? null }),
    };
    return { client, calls, tokens };
  };
  const run = (req: Request, d: ReturnType<typeof db>, sync: typeof syncUser) => handleSync(req, { revenueCatKey: 'rc', db: () => d.client, sync });

  it('without a token shaped like a JWT: 401, and the auth server is not even asked', async () => {
    const d = db(ALICE);
    const { seen, sync } = recorder();
    expect((await run(post({}), d, sync)).status).toBe(401);
    expect((await run(post({}, { Authorization: 'Bearer not-a-jwt' }), d, sync)).status).toBe(401);
    expect(d.tokens).toEqual([]);
    expect(seen).toEqual([]);
    expect(bearer(`Bearer ${JWT}`)).toBe(JWT);
  });

  it('an invalid or expired token: 401, nothing counted or synced', async () => {
    const d = db(null);
    const { seen, sync } = recorder();
    expect((await run(post({}, { Authorization: `Bearer ${JWT}` }), d, sync)).status).toBe(401);
    expect(d.calls).toEqual([]);
    expect(seen).toEqual([]);
  });

  it('syncs the token’s user only; a user id in the request is ignored', async () => {
    const d = db(ALICE);
    const { seen, sync } = recorder();
    const res = await run(post({ user: BOB, p_user: BOB, userId: BOB }, { Authorization: `Bearer ${JWT}` }), d, sync);
    expect(res.status).toBe(200);
    expect(d.calls).toEqual([{ fn: 'claim_entitlement_sync', args: { p_user: ALICE } }]);
    expect(seen).toEqual([ALICE]);
  });

  it('over the limit: 429 with Retry-After, and RevenueCat is not asked', async () => {
    const d = db(ALICE, { data: false });
    const { seen, sync } = recorder();
    const res = await run(post({}, { Authorization: `Bearer ${JWT}` }), d, sync);
    expect(res.status).toBe(429);
    expect(res.headers.get('Retry-After')).toBe('600');
    expect(seen).toEqual([]);
  });

  it('a limiter that can’t be asked refuses (503) rather than letting calls through', async () => {
    const d = db(ALICE, { error: new Error('db down') });
    const { seen, sync } = recorder();
    expect((await run(post({}, { Authorization: `Bearer ${JWT}` }), d, sync)).status).toBe(503);
    expect(seen).toEqual([]);
  });

  it('CORS preflight, other methods, a failed sync', async () => {
    const d = db(ALICE);
    expect((await run(new Request('http://x', { method: 'OPTIONS' }), d, recorder().sync)).status).toBe(204);
    expect((await run(new Request('http://x', { method: 'GET' }), d, recorder().sync)).status).toBe(405);
    expect((await run(post({}, { Authorization: `Bearer ${JWT}` }), d, recorder([ALICE]).sync)).status).toBe(500);
  });
});

describe('syncUser', () => {
  const rc = (status: number, body: unknown) => (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;
  const store = () => {
    const writes: unknown[] = [];
    return { writes, db: { rpc: async (_fn: string, args: Record<string, unknown>) => (writes.push(args), { error: null }) } };
  };

  it('stores what RevenueCat says the user owns', async () => {
    const s = store();
    await syncUser(s.db, ALICE, 'rc', new Date('2027-01-01T00:00:00Z'), rc(200, { subscriber: { entitlements: { premium: { expires_date: '2027-02-01T00:00:00Z' } } } }));
    expect(s.writes).toEqual([{ p_user: ALICE, p_rows: [{ id: 'premium', expires_at: '2027-02-01T00:00:00.000Z' }] }]);
  });

  it('never wipes what a user owns on an error or a malformed answer', async () => {
    const s = store();
    await expect(syncUser(s.db, ALICE, 'rc', new Date(), rc(500, {}))).rejects.toThrow();
    await expect(syncUser(s.db, ALICE, 'rc', new Date(), rc(200, { error: 'x' }))).rejects.toThrow('malformed');
    await expect(syncUser(s.db, ALICE, 'rc', new Date(), rc(200, { subscriber: { entitlements: [] } }))).rejects.toThrow('malformed');
    expect(s.writes).toEqual([]);
  });

  it('only a backend user id, and only with a key', async () => {
    const s = store();
    await expect(syncUser(s.db, '../admin', 'rc', new Date(), rc(200, { subscriber: { entitlements: {} } }))).rejects.toThrow('bad user');
    await expect(syncUser(s.db, ALICE, '', new Date(), rc(200, { subscriber: { entitlements: {} } }))).rejects.toThrow('not configured');
    expect(s.writes).toEqual([]);
  });
});
