import { PGlite } from '@electric-sql/pglite';
import { randomUUID } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';

/* supabase/migrations/20261221000000_account_sync.sql on top of every migration, in PGlite set up like Supabase. */

let db: PGlite;
const MIGRATIONS = readdirSync(new URL('../migrations/', import.meta.url)).sort();
const sql = (m: string) => readFileSync(new URL(`../migrations/${m}`, import.meta.url), 'utf8');
const SETUP = `
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  create schema auth;
  create table auth.users (id uuid primary key, created_at timestamptz not null default now(), is_anonymous boolean not null default false, email text, email_confirmed_at timestamptz);
  create table auth.identities (id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users (id), provider text not null);
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema auth to anon, authenticated, service_role;
  grant execute on function auth.uid() to anon, authenticated, service_role;
  grant usage on schema public to anon, authenticated, service_role;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
`;

async function as<T>(who: string | null, query: string, params: unknown[] = []): Promise<T[]> {
  return db.transaction(async (tx) => {
    await tx.query(`select set_config('request.jwt.claim.sub', $1, true)`, [who ?? '']);
    await tx.exec(`set local role ${who ? 'authenticated' : 'anon'}`);
    return (await tx.query<T>(query, params)).rows;
  });
}
const fails = async (p: Promise<unknown>) => p.then(() => null, (e: { code?: string }) => e.code ?? 'error');
const admin = <T = Record<string, unknown>>(query: string, params: unknown[] = []) => db.query<T>(query, params).then((r) => r.rows);

type Result = { key: string; ok: boolean; rev: number; value?: string | null };
const push = async (who: string, changes: { key: string; value: string | null; base: number }[]) =>
  ((await as<{ r: Result[] }>(who, 'select public.sync_push($1::jsonb) as r', [JSON.stringify(changes)]))[0].r);
const pull = (who: string, since = 0) => as<{ key: string; value: string | null; rev: number }>(who, 'select key, value, rev::int as rev from public.sync_pull($1)', [since]);

async function user(guest = false) {
  const id = randomUUID();
  await admin(`insert into auth.users (id, is_anonymous) values ($1, $2)`, [id, guest]);
  return id;
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(SETUP);
  for (const m of MIGRATIONS) await db.exec(sql(m));
}, 60_000);

describe('account sync', () => {
  it('stores a key, pulls it on another phone, and answers a stale change with the newer row', async () => {
    const me = await user();
    const [a] = await push(me, [{ key: 'prost:settings', value: '{"sound":true}', base: 0 }]);
    expect(a).toMatchObject({ key: 'prost:settings', ok: true });
    expect(await pull(me)).toEqual([{ key: 'prost:settings', value: '{"sound":true}', rev: a.rev }]);
    expect(await pull(me, a.rev)).toEqual([]);
    const [b] = await push(me, [{ key: 'prost:settings', value: '{"sound":false}', base: a.rev }]);
    expect(b.ok).toBe(true);
    expect(b.rev).toBeGreaterThan(a.rev);
    // The other phone still had revision a: it gets b's row back, nothing is written.
    const [c] = await push(me, [{ key: 'prost:settings', value: '{"sound":"x"}', base: a.rev }]);
    expect(c).toEqual({ key: 'prost:settings', ok: false, rev: b.rev, value: '{"sound":false}' });
    // A first change of a key the server already has is stale too.
    expect((await push(me, [{ key: 'prost:settings', value: '1', base: 0 }]))[0].ok).toBe(false);
  });

  it('keeps deletions so other phones see them, and ignores deleting what it never had', async () => {
    const me = await user();
    const [a] = await push(me, [{ key: 'prost:presets', value: '[]', base: 0 }]);
    const [b] = await push(me, [{ key: 'prost:presets', value: null, base: a.rev }]);
    expect(await pull(me, a.rev)).toEqual([{ key: 'prost:presets', value: null, rev: b.rev }]);
    expect(await push(me, [{ key: 'prost:never', value: null, base: 0 }])).toEqual([{ key: 'prost:never', ok: true, rev: 0 }]);
    expect(await admin(`select key from private.account_data where owner = $1 and key = 'prost:never'`, [me])).toEqual([]);
  });

  it('each account sees only its own rows', async () => {
    const a = await user();
    const b = await user();
    await push(a, [{ key: 'prost:people', value: '[1]', base: 0 }]);
    expect(await pull(b)).toEqual([]);
  });

  it('accounts only: guests and signed-out callers are refused', async () => {
    const guest = await user(true);
    expect(await fails(pull(guest))).toBe('P0003');
    expect(await fails(push(guest, [{ key: 'prost:x', value: '1', base: 0 }]))).toBe('P0003');
    expect(await fails(as(null, 'select * from public.sync_pull(0)'))).toBe('42501');
  });

  it('checks keys, sizes and counts', async () => {
    const me = await user();
    expect(await fails(push(me, [{ key: 'other:x', value: '1', base: 0 }]))).toBe('22023');
    expect(await fails(push(me, [{ key: 'prost:has space', value: '1', base: 0 }]))).toBe('22023');
    expect(await fails(push(me, Array.from({ length: 101 }, (_, i) => ({ key: `prost:k${i}`, value: '1', base: 0 }))))).toBe('22023');
    expect(await fails(push(me, [{ key: 'prost:big', value: 'x'.repeat(262145), base: 0 }]))).toBe('23514');
    for (let i = 0; i < 4; i++) await push(me, Array.from({ length: 100 }, (_, j) => ({ key: `prost:k${i}-${j}`, value: '1', base: 0 })));
    // The 401st key is refused, and nothing of that call is kept.
    expect(await fails(push(me, [{ key: 'prost:one-more', value: '1', base: 0 }]))).toBe('54000');
    expect(await admin(`select count(*)::int as n from private.account_data where owner = $1`, [me])).toEqual([{ n: 400 }]);
  });

  it('closed to phones, and deleted with the user’s data', async () => {
    const me = await user();
    await push(me, [{ key: 'prost:settings', value: '1', base: 0 }]);
    expect(await fails(as(me, 'select * from private.account_data'))).toBe('42501');
    await as(me, 'select public.delete_my_data()');
    expect(await pull(me)).toEqual([]);
  });
});

describe('rollback', () => {
  it('puts private.delete_data back exactly, drops the rest, and applies again', async () => {
    const fresh = new PGlite();
    await fresh.exec(SETUP);
    const ours = '20261221000000_account_sync.sql';
    for (const m of MIGRATIONS.filter((m) => m < ours)) await fresh.exec(sql(m));
    const def = async () => (await fresh.query<{ d: string }>(`select pg_get_functiondef('private.delete_data(uuid)'::regprocedure) as d`)).rows[0].d;
    const before = await def();
    await fresh.exec(sql(ours));
    expect(await def()).not.toBe(before);
    await fresh.exec(readFileSync(new URL('../rollbacks/20261221000000_account_sync_down.sql', import.meta.url), 'utf8'));
    expect(await def()).toBe(before);
    const left = await fresh.query<{ n: number }>(`select count(*)::int as n from pg_proc where proname in ('sync_pull', 'sync_push')`);
    expect(left.rows[0].n).toBe(0);
    await fresh.exec(sql(ours));
  }, 60_000);
});
