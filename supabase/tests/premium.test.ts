import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';

/*
 * The Premium migration on top of the first one, in a real Postgres (PGlite) set up like Supabase:
 * anon / authenticated / service_role, auth.uid() from the token, Supabase's default grants.
 */

const sql = (name: string) => readFileSync(new URL(`../migrations/${name}`, import.meta.url), 'utf8');
const ALICE = '11111111-1111-4111-8111-111111111111';
const BOB = '22222222-2222-4222-8222-222222222222';
let db: PGlite;
let before = '';
const snapshot = async () =>
  JSON.stringify((await db.query(`select (select json_agg(b order by code) from public.boards b) as boards, (select json_agg(k order by owner) from public.backups k) as backups`)).rows);

type Role = 'anon' | 'authenticated' | 'service_role';
async function run<T>(role: Role, user: string | null, query: string, params: unknown[] = []): Promise<T[]> {
  return db.transaction(async (tx) => {
    await tx.query(`select set_config('request.jwt.claim.sub', $1, true)`, [user ?? '']);
    await tx.exec(`set local role ${role}`);
    return (await tx.query<T>(query, params)).rows;
  });
}
const as = <T>(user: string | null, query: string, params: unknown[] = []) => run<T>(user ? 'authenticated' : 'anon', user, query, params);
const service = <T>(query: string, params: unknown[] = []) => run<T>('service_role', null, query, params);
const fails = async (p: Promise<unknown>) => p.then(() => false, () => true);
const setRows = (user: string, rows: { id: string; expires_at: string | null }[]) => service('select public.set_entitlements($1, $2)', [user, JSON.stringify(rows)]);
const has = async (user: string, ent: string) => (await db.query<{ ok: boolean }>('select private.has_entitlement($1, $2) as ok', [user, ent])).rows[0].ok;
const future = new Date(Date.now() + 86_400_000).toISOString();
const past = new Date(Date.now() - 86_400_000).toISOString();

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
    create schema auth;
    create function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema auth to anon, authenticated, service_role;
    grant execute on function auth.uid() to anon, authenticated, service_role;
    grant usage on schema public to anon, authenticated, service_role;
    alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
    alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
  `);
  await db.exec(sql('20261103000000_init.sql'));
  // Existing data from before Premium: it must come through the migration untouched.
  await as(ALICE, 'select public.share_board($1, $2)', ['Old board', JSON.stringify({ id: 'b' })]);
  await as(BOB, 'select public.save_backup($1)', [JSON.stringify({ 'prost:players': '[]' })]);
  before = await snapshot();
  await db.exec(sql('20261201000000_premium.sql'));
  await db.exec(sql('20261202000000_party_premium.sql'));
  await db.exec(sql('20261203000000_sync_rate_limit.sql'));
}, 60_000);

describe('the migration itself', () => {
  it('leaves existing boards and backups exactly as they were', async () => {
    expect(await snapshot()).toBe(before);
  });
});

describe('entitlements', () => {
  it('only the webhook (service_role) writes them', async () => {
    expect(await fails(as(ALICE, 'select public.set_entitlements($1, $2)', [ALICE, '[{"id":"premium","expires_at":null}]']))).toBe(true);
    expect(await fails(as(null, 'select public.set_entitlements($1, $2)', [ALICE, '[]']))).toBe(true);
    await setRows(ALICE, [{ id: 'premium', expires_at: future }]);
    expect(await has(ALICE, 'premium')).toBe(true);
  });

  it('a user sees only their own and cannot write', async () => {
    await setRows(BOB, [{ id: 'no_ads', expires_at: null }]);
    expect(await as<{ entitlement: string }>(ALICE, 'select entitlement from public.entitlements')).toEqual([{ entitlement: 'premium' }]);
    expect(await as<{ entitlement: string }>(ALICE, 'select entitlement from public.my_entitlements()')).toEqual([{ entitlement: 'premium' }]);
    expect(await fails(as(ALICE, `insert into public.entitlements (user_id, entitlement) values ($1, 'premium')`, [BOB]))).toBe(true);
    expect(await fails(as(ALICE, `update public.entitlements set expires_at = null`))).toBe(true);
    expect(await has(ALICE, 'premium')).toBe(true);
    expect(await fails(as(null, 'select * from public.entitlements'))).toBe(true);
  });

  it('Premium covers No Ads, season passes and items; No Ads covers nothing else', async () => {
    expect(await has(ALICE, 'no_ads')).toBe(true);
    expect(await has(ALICE, 'season_pass:s1')).toBe(true);
    expect(await has(ALICE, 'item:quiz-movies')).toBe(true);
    expect(await has(BOB, 'no_ads')).toBe(true);
    expect(await has(BOB, 'premium')).toBe(false);
  });

  it('an expired entitlement grants nothing', async () => {
    await setRows(ALICE, [{ id: 'premium', expires_at: past }]);
    expect(await has(ALICE, 'premium')).toBe(false);
    expect(await has(ALICE, 'no_ads')).toBe(false);
  });

  it('a sync replaces the whole set and rejects bad ids', async () => {
    await setRows(ALICE, [{ id: 'premium', expires_at: future }, { id: 'item:quiz-movies', expires_at: null }]);
    await setRows(ALICE, [{ id: 'item:quiz-movies', expires_at: null }]);
    expect(await has(ALICE, 'premium')).toBe(false);
    expect(await has(ALICE, 'item:quiz-movies')).toBe(true);
    expect(await fails(setRows(ALICE, [{ id: 'admin', expires_at: null }]))).toBe(true);
  });

  it('a missing list changes nothing (never wipes a user)', async () => {
    await setRows(BOB, [{ id: 'premium', expires_at: future }]);
    expect(await fails(service('select public.set_entitlements($1, null)', [BOB]))).toBe(true);
    expect(await has(BOB, 'premium')).toBe(true);
  });

  it('the same entitlement twice keeps the longer one', async () => {
    await setRows(BOB, [{ id: 'item:x', expires_at: future }, { id: 'item:x', expires_at: null }, { id: 'no_ads', expires_at: past }, { id: 'no_ads', expires_at: future }]);
    const rows = await db.query<{ entitlement: string; lifetime: boolean; active: boolean }>(
      `select entitlement, expires_at is null as lifetime, (expires_at is null or expires_at > now()) as active from public.entitlements where user_id = $1 order by 1`,
      [BOB],
    );
    expect(rows.rows).toEqual([
      { entitlement: 'item:x', lifetime: true, active: true },
      { entitlement: 'no_ads', lifetime: false, active: true },
    ]);
  });

  it('nobody but the database calls has_entitlement', async () => {
    expect(await fails(as(ALICE, 'select private.has_entitlement($1, $2)', [ALICE, 'premium']))).toBe(true);
  });
});

describe('shared content', () => {
  const CAROL = '33333333-3333-4333-8333-333333333333';
  const share = (user: string, data: unknown = { rounds: 3 }, game = 'number-flip') =>
    as<{ share_content: string }>(user, 'select public.share_content($1, $2, $3, $4, $5)', [game, 'challenge', 1, 'Mine', JSON.stringify(data)]);
  let code = '';

  it('needs Premium on the server, whatever the phone says', async () => {
    expect(await fails(share(CAROL))).toBe(true);
    await setRows(CAROL, [{ id: 'premium', expires_at: past }]);
    expect(await fails(share(CAROL))).toBe(true);
    await setRows(CAROL, [{ id: 'premium', expires_at: future }]);
    [{ share_content: code }] = await share(CAROL);
    expect(code).toMatch(/^[A-HJKMNP-Z2-9]{6}$/);
  });

  it('anyone with the code loads it', async () => {
    const rows = await as<{ game: string; kind: string; version: number; name: string; data: unknown }>(null, 'select * from public.get_content($1)', [code.toLowerCase()]);
    expect(rows).toEqual([{ game: 'number-flip', kind: 'challenge', version: 1, name: 'Mine', data: { rounds: 3 } }]);
  });

  it('checks the game id and the size', async () => {
    expect(await fails(share(CAROL, {}, 'Bad Game!'))).toBe(true);
    expect(await fails(share(CAROL, { big: 'x'.repeat(70_000) }))).toBe(true);
    expect(await fails(share(CAROL, ['not', 'an', 'object']))).toBe(true);
  });

  it('only the owner unshares; nobody reads the table directly', async () => {
    await as(BOB, 'select public.unshare_content($1)', [code]);
    expect(await as(null, 'select * from public.get_content($1)', [code])).toHaveLength(1);
    expect(await as(BOB, 'select * from public.shared_content')).toEqual([]);
    expect(await fails(as(null, 'select * from public.shared_content'))).toBe(true);
    await as(CAROL, 'select public.unshare_content($1)', [code]);
    expect(await as(null, 'select * from public.get_content($1)', [code])).toEqual([]);
  });

  it('a signed-in user reports shared content, a few times a day at most', async () => {
    const [{ share_content: c }] = await share(CAROL);
    await as(BOB, 'select public.report_content($1, $2)', [c, 'offensive']);
    expect(await fails(as(null, 'select public.report_content($1, $2)', [c, 'x']))).toBe(true);
    for (let i = 0; i < 19; i++) await as(BOB, 'select public.report_content($1, $2)', [c, 'spam']);
    expect(await fails(as(BOB, 'select public.report_content($1, $2)', [c, 'spam']))).toBe(true);
  });

  it('delete my data removes shared content and reports, but keeps purchases (they mirror the store)', async () => {
    await setRows(CAROL, [{ id: 'premium', expires_at: future }]);
    await as(CAROL, 'select public.delete_my_data()');
    const left = await db.query<{ ents: number; shared: number }>(
      `select (select count(*) from public.entitlements where user_id = $1)::int as ents, (select count(*) from public.shared_content where owner = $1)::int as shared`,
      [CAROL],
    );
    expect(left.rows[0]).toEqual({ ents: 1, shared: 0 });
    expect(await has(CAROL, 'premium')).toBe(true);
  });
});

describe('Party boards (Premium on the server)', () => {
  const DAN = '44444444-4444-4444-8444-444444444444';
  const board = JSON.stringify({ id: 'b', name: 'x', cols: 3, rows: 10, path: [], water: [], tunnels: [] });
  let code = '';
  it('only Premium shares a board', async () => {
    expect(await fails(as(DAN, 'select public.share_board($1, $2)', ['Mine', board]))).toBe(true);
    await setRows(DAN, [{ id: 'premium', expires_at: future }]);
    [{ share_board: code }] = await as<{ share_board: string }>(DAN, 'select public.share_board($1, $2)', ['Mine', board]);
    expect(code).toMatch(/^[A-HJKMNP-Z2-9]{6}$/);
  });
  it('only Premium loads a board by its code (signed in)', async () => {
    expect(await fails(as(null, 'select * from public.get_board($1)', [code]))).toBe(true);
    expect(await fails(as(BOB, 'select * from public.get_board($1)', [code]))).toBe(true);
    expect(await as(DAN, 'select name from public.get_board($1)', [code])).toEqual([{ name: 'Mine' }]);
  });
});

describe('sync rate limit (claim_entitlement_sync)', () => {
  const claim = async (user: string) => (await service<{ ok: boolean }>('select public.claim_entitlement_sync($1) as ok', [user]))[0].ok;
  it('lets each user through 6 times in a window, then refuses; other users are counted apart', async () => {
    const CAROL = '33333333-3333-4333-8333-333333333333';
    const DAVE = '44444444-4444-4444-8444-444444444444';
    const got: boolean[] = [];
    for (let i = 0; i < 8; i++) got.push(await claim(CAROL));
    expect(got).toEqual([true, true, true, true, true, true, false, false]);
    expect(await claim(DAVE)).toBe(true);
    // The window ends: allowed again, counting from 1.
    await db.query(`update private.entitlement_syncs set window_start = now() - interval '11 minutes' where user_id = $1`, [CAROL]);
    expect(await claim(CAROL)).toBe(true);
    expect((await db.query<{ calls: number }>('select calls from private.entitlement_syncs where user_id = $1', [CAROL])).rows[0].calls).toBe(1);
  });
  it('no user, no call', async () => {
    expect((await service<{ ok: boolean }>('select public.claim_entitlement_sync(null) as ok'))[0].ok).toBe(false);
  });
  it('phones can neither call it nor read or reset the counters', async () => {
    expect(await fails(as(ALICE, 'select public.claim_entitlement_sync($1)', [ALICE]))).toBe(true);
    expect(await fails(as(null, 'select public.claim_entitlement_sync($1)', [ALICE]))).toBe(true);
    expect(await fails(as(ALICE, 'select * from private.entitlement_syncs'))).toBe(true);
    expect(await fails(as(ALICE, 'delete from private.entitlement_syncs'))).toBe(true);
  });
});

describe('rollback', () => {
  it('undoes the migration and leaves the old data and functions as before', async () => {
    const fresh = new PGlite();
    await fresh.exec(`
      create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
      create schema auth;
      create function auth.uid() returns uuid language sql stable as $$ select '11111111-1111-4111-8111-111111111111'::uuid $$;
      grant usage on schema auth to anon, authenticated, service_role;
      grant execute on function auth.uid() to anon, authenticated, service_role;
    `);
    await fresh.exec(sql('20261103000000_init.sql'));
    const def = async () => (await fresh.query<{ d: string }>(`select pg_get_functiondef('public.delete_my_data()'::regprocedure) as d`)).rows[0].d;
    const original = await def();
    const boardDefs = async () =>
      (await fresh.query<{ d: string }>(`select string_agg(pg_get_functiondef(p.oid), '' order by p.proname) as d from pg_proc p where p.proname in ('share_board', 'get_board')`)).rows[0].d;
    const originalBoards = await boardDefs();
    await fresh.query('select public.share_board($1, $2)', ['Kept', JSON.stringify({ id: 'k' })]);
    await fresh.exec(sql('20261201000000_premium.sql'));
    await fresh.exec(sql('20261202000000_party_premium.sql'));
    await fresh.exec(sql('20261203000000_sync_rate_limit.sql'));
    await fresh.exec(readFileSync(new URL('../rollbacks/20261203000000_sync_rate_limit_down.sql', import.meta.url), 'utf8'));
    await fresh.exec(readFileSync(new URL('../rollbacks/20261202000000_party_premium_down.sql', import.meta.url), 'utf8'));
    await fresh.exec(readFileSync(new URL('../rollbacks/20261201000000_premium_down.sql', import.meta.url), 'utf8'));
    expect(await def()).toBe(original);
    expect(await boardDefs()).toBe(originalBoards);
    const left = await fresh.query<{ n: number }>(`select count(*)::int as n from pg_tables where schemaname = 'public' and tablename in ('entitlements', 'shared_content', 'content_reports')`);
    expect(left.rows[0].n).toBe(0);
    expect((await fresh.query<{ n: number }>(`select count(*)::int as n from public.boards where name = 'Kept'`)).rows[0].n).toBe(1);
    expect((await fresh.query<{ n: number }>(`select count(*)::int as n from pg_namespace where nspname = 'private'`)).rows[0].n).toBe(0);
    // And it can go forward again.
    await fresh.exec(sql('20261201000000_premium.sql'));
  }, 60_000);
});
