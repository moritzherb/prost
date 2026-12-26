import { describe, expect, it, vi } from 'vitest';
import { bearer, handleDeleteAccount, handleSync, handleWebhook, MAX_BODY_BYTES, MAX_DELETE_BODY_BYTES, MAX_USERS_PER_EVENT, type DeleteDb, type SyncDb } from './handlers';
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

  describe('refunds (E14)', () => {
    /** A fake sync that answers with what RevenueCat still lists, and a database that records calls. */
    const setup = (listed: Record<string, string[]>, refundError: unknown = null) => {
      const calls: Record<string, unknown>[] = [];
      const db = () => ({ rpc: async (fn: string, args: Record<string, unknown>) => (calls.push({ fn, ...args }), { error: fn === 'coin_refund_record' ? refundError : null }) });
      const sync = (async (_db: Db, user: string) => new Set(listed[user] ?? [])) as typeof syncUser;
      return { calls, deps: { webhookAuth: AUTH, revenueCatKey: 'rc', db, sync } };
    };
    const cancel = (extra: Record<string, unknown> = {}) => ({ event: { type: 'CANCELLATION', app_user_id: ALICE, transaction_id: 'GPA.7', cancel_reason: 'CUSTOMER_SUPPORT', ...extra } });

    it('records a refund the event names and RevenueCat no longer lists', async () => {
      const { calls, deps } = setup({ [ALICE]: ['GPA.1'] });
      expect((await handleWebhook(post(cancel(), { Authorization: AUTH }), deps)).status).toBe(200);
      expect(calls).toEqual([{ fn: 'coin_refund_record', p_transaction: 'GPA.7', p_reason: 'CUSTOMER_SUPPORT' }]);
    });

    it('records nothing while RevenueCat still lists the purchase, for this user or another one in the event', async () => {
      const a = setup({ [ALICE]: ['GPA.7'] });
      await handleWebhook(post(cancel(), { Authorization: AUTH }), a.deps);
      const b = setup({ [BOB]: ['GPA.7'] });
      await handleWebhook(post(cancel({ aliases: [BOB] }), { Authorization: AUTH }), b.deps);
      expect([...a.calls, ...b.calls]).toEqual([]);
    });

    it('asks for the event again while the purchase is still listed, and then records the refund', async () => {
      const early = setup({ [ALICE]: ['GPA.7'] });
      expect((await handleWebhook(post(cancel(), { Authorization: AUTH }), early.deps)).status).toBe(500);
      const later = setup({ [ALICE]: [] });
      expect((await handleWebhook(post(cancel(), { Authorization: AUTH }), later.deps)).status).toBe(200);
      expect(later.calls).toHaveLength(1);
    });

    it('records nothing for other events, and without a valid Authorization', async () => {
      const { calls, deps } = setup({});
      await handleWebhook(post({ event: { type: 'NON_RENEWING_PURCHASE', app_user_id: ALICE, transaction_id: 'GPA.7' } }, { Authorization: AUTH }), deps);
      expect((await handleWebhook(post(cancel(), { Authorization: 'Bearer nope' }), deps)).status).toBe(401);
      expect(calls).toEqual([]);
    });

    it('answers 500 when the refund cannot be stored, so RevenueCat sends it again', async () => {
      const { deps } = setup({}, { message: 'x' });
      expect((await handleWebhook(post(cancel(), { Authorization: AUTH }), deps)).status).toBe(500);
    });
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

describe('delete-account', () => {
  /** A fake service client: who the token belongs to, what account_delete answers, whether deleteUser works, and the stories' files. */
  const db = (user: { id: string; is_anonymous?: boolean; identities?: { provider: string; identity_data?: Record<string, unknown> }[] } | null, answer: { data?: unknown; error?: unknown } = { data: true }, deleteFails = false, files: { names?: string[]; listFails?: boolean; removeFails?: boolean } = {}) => {
    const calls: { fn: string; args: Record<string, unknown> }[] = [];
    const deleted: string[] = [];
    const removed: string[] = [];
    const client: DeleteDb = {
      auth: {
        getUser: async () => (user ? { data: { user }, error: null } : { data: { user: null }, error: new Error('bad jwt') }),
        // As Supabase: a user who still has files cannot be deleted.
        admin: { deleteUser: async (id) => (deleteFails || removed.length < (files.names?.length ?? 0) ? { error: new Error('x') } : (deleted.push(id), { error: null })) },
      },
      storage: {
        from: (bucket) => ({
          list: async (folder) => (files.listFails ? { data: null, error: new Error('x') } : { data: bucket === 'stories' && folder === user?.id ? (files.names ?? []).map((name) => ({ name })) : [], error: null }),
          remove: async (paths) => (files.removeFails ? { error: new Error('x') } : (removed.push(...paths), { error: null })),
        }),
      },
      rpc: async (fn, args) => (calls.push({ fn, args }), { data: answer.data, error: answer.error ?? null }),
    };
    return { client, calls, deleted, removed };
  };
  const run = (req: Request, d: ReturnType<typeof db>, revoke?: (code: string, subject: string) => Promise<void>) => handleDeleteAccount(req, { db: () => d.client, revoke });
  const signed = (body: unknown) => post(body, { Authorization: `Bearer ${JWT}` });

  it('deletes the token’s user only, after the database confirms the typed name', async () => {
    const d = db({ id: ALICE });
    const res = await run(signed({ confirm: 'alice_1', user: BOB, p_user: BOB }), d);
    expect(res.status).toBe(200);
    expect(d.calls).toEqual([{ fn: 'account_delete', args: { p_user: ALICE, p_confirm: 'alice_1' } }]);
    expect(d.deleted).toEqual([ALICE]);
  });

  it('a wrong confirmation: 403 and the auth user stays', async () => {
    const d = db({ id: ALICE }, { data: false });
    expect((await run(signed({ confirm: 'nope' }), d)).status).toBe(403);
    expect(d.deleted).toEqual([]);
  });

  it('no token, a bad token, a guest, no confirmation or an oversized body: refused before anything is deleted', async () => {
    expect((await run(post({ confirm: 'x' }), db({ id: ALICE }))).status).toBe(401);
    const bad = db(null);
    expect((await run(signed({ confirm: 'x' }), bad)).status).toBe(401);
    const guest = db({ id: ALICE, is_anonymous: true });
    expect((await run(signed({ confirm: 'x' }), guest)).status).toBe(403);
    expect(guest.calls).toEqual([]);
    const d = db({ id: ALICE });
    expect((await run(signed({}), d)).status).toBe(400);
    expect((await run(signed({ confirm: '   ' }), d)).status).toBe(400);
    expect((await run(signed('{nope'), d)).status).toBe(400);
    expect((await run(signed({ confirm: 'x'.repeat(MAX_DELETE_BODY_BYTES) }), d)).status).toBe(413);
    expect(d.calls).toEqual([]);
    expect(d.deleted).toEqual([]);
  });

  it('a failed database call or auth delete answers 500, so the app can send the same request again', async () => {
    const down = db({ id: ALICE }, { error: new Error('down') });
    expect((await run(signed({ confirm: 'a' }), down)).status).toBe(500);
    expect(down.deleted).toEqual([]);
    expect((await run(signed({ confirm: 'a' }), db({ id: ALICE }, { data: true }, true))).status).toBe(500);
  });

  it('takes the pictures and videos of their stories off first, and only after the typed name was right', async () => {
    const d = db({ id: ALICE }, { data: true }, false, { names: ['a.jpg', 'b.mp4'] });
    expect((await run(signed({ confirm: 'a' }), d)).status).toBe(200);
    expect(d.removed).toEqual([`${ALICE}/a.jpg`, `${ALICE}/b.mp4`]);
    expect(d.deleted).toEqual([ALICE]);
    const wrong = db({ id: ALICE }, { data: false }, false, { names: ['a.jpg'] });
    expect((await run(signed({ confirm: 'nope' }), wrong)).status).toBe(403);
    expect(wrong.removed).toEqual([]);
  });

  it('files that cannot be listed or removed: 500, and the auth user stays for the next try', async () => {
    for (const files of [{ names: ['a.jpg'], removeFails: true }, { names: ['a.jpg'], listFails: true }]) {
      const d = db({ id: ALICE }, { data: true }, false, files);
      expect((await run(signed({ confirm: 'a' }), d)).status).toBe(500);
      expect(d.deleted).toEqual([]);
    }
  });

  describe('an account with Sign in with Apple', () => {
    const apple = { id: ALICE, identities: [{ provider: 'email', identity_data: { sub: ALICE } }, { provider: 'apple', identity_data: { sub: '001.a' } }] };
    const body = { confirm: 'a', apple: 'one-time' };

    it('is revoked at Apple once the account is gone, for its own Apple user', async () => {
      const d = db(apple);
      const seen: unknown[] = [];
      const res = await run(signed(body), d, async (...a) => void seen.push([...a, d.deleted.length]));
      expect(seen).toEqual([['one-time', '001.a', 1]]);
      expect(await res.json()).toEqual({ apple: 'revoked' });
    });

    it('is deleted all the same, and says so, without a code, without our Apple key or when Apple refuses', async () => {
      const log = vi.spyOn(console, 'error').mockImplementation(() => {});
      const no = async () => Promise.reject(new Error('apple /auth/token 400'));
      const cases: [unknown, typeof no | undefined][] = [[{ confirm: 'a' }, no], [{ confirm: 'a', apple: 7 }, no], [body, undefined], [body, no]];
      for (const [b, revoke] of cases) {
        const d = db(apple);
        const res = await run(signed(b), d, revoke);
        expect([res.status, await res.json()]).toEqual([200, { apple: 'manual' }]);
        expect(d.deleted).toEqual([ALICE]);
      }
      expect(log.mock.calls).toEqual([['apple revocation failed:', 'apple /auth/token 400']]);
      log.mockRestore();
    });

    it('is never revoked when nothing was deleted, nor for an account without Apple', async () => {
      const revoke = vi.fn(async () => {});
      await run(signed(body), db(apple, { data: false }), revoke);
      await run(signed(body), db(apple, { data: true }, true), revoke);
      expect(await (await run(signed(body), db({ id: ALICE, identities: [{ provider: 'google', identity_data: { sub: '1' } }] }), revoke)).text()).toBe('deleted');
      expect(revoke).not.toHaveBeenCalled();
    });
  });

  it('CORS preflight and other methods', async () => {
    expect((await run(new Request('http://x', { method: 'OPTIONS' }), db({ id: ALICE }))).status).toBe(204);
    expect((await run(new Request('http://x', { method: 'GET' }), db({ id: ALICE }))).status).toBe(405);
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

  it('passes bought coin packages on after the entitlements, and fails when they cannot be stored', async () => {
    const s = store();
    const body = { subscriber: { entitlements: {}, non_subscriptions: { dice_coins_500: [{ store_transaction_id: '2000000123', store: 'app_store', is_sandbox: false }] } } };
    // It answers with what RevenueCat lists, for the webhook's refund check.
    expect(await syncUser(s.db, ALICE, 'rc', new Date(), rc(200, body))).toEqual(new Set(['2000000123']));
    expect(s.writes).toEqual([
      { p_user: ALICE, p_rows: [] },
      { p_user: ALICE, p_rows: [{ product: 'dice_coins_500', transaction: '2000000123', store: 'app_store', sandbox: false, purchased_at: null }] },
    ]);
    const failing = { rpc: async (fn: string) => ({ error: fn === 'coin_purchases_record' ? { message: 'x' } : null }) };
    await expect(syncUser(failing, ALICE, 'rc', new Date(), rc(200, body))).rejects.toThrow('sync failed');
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
