import { PGlite } from '@electric-sql/pglite';
import { randomUUID } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';

/* supabase/migrations/20261222000000_accounts_only_social.sql (decision D1) on top of every migration, in PGlite. */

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
const one = async <T>(who: string, query: string, params: unknown[] = []) => Object.values((await as<Record<string, T>>(who, query, params))[0])[0];
const fails = async (p: Promise<unknown>) => p.then(() => null, (e: { code?: string }) => e.code ?? 'error');
const admin = <T = Record<string, unknown>>(query: string, params: unknown[] = []) => db.query<T>(query, params).then((r) => r.rows);


async function person(name: string, guest = false) {
  const id = randomUUID();
  await admin(`insert into auth.users (id, is_anonymous, email) values ($1, $2, $3)`, [id, guest, guest ? null : `${id.slice(0, 8)}@example.com`]);
  const handle = await one<string>(id, `select public.social_join($1, '#336699')`, [name]);
  return { id, handle };
}
const defs = () => admin<{ d: string }>(`select string_agg(pg_get_functiondef(p.oid), '' order by p.proname) d from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname in ('friend_add', 'friend_answer', 'story_post')`).then((r) => r[0].d);

beforeAll(async () => {
  db = new PGlite();
  await db.exec(SETUP);
  for (const m of MIGRATIONS) await db.exec(sql(m));
}, 60_000);

describe('friends and stories are for accounts only', () => {
  it('a guest cannot send a friend request, by code or by username', async () => {
    const guest = await person('Gil', true);
    const acct = await person('Ada');
    await as(acct.id, 'select public.account_set_username($1)', ['ada_a']);
    expect(await fails(as(guest.id, 'select public.friend_add($1)', [acct.handle]))).toBe('P0003');
    expect(await fails(as(guest.id, 'select public.friend_add_username($1)', ['ada_a']))).toBe('P0003');
    expect((await admin(`select 1 from public.friend_requests where from_user = $1`, [guest.id])).length).toBe(0);
  });

  it("an account finds nobody behind a guest's code", async () => {
    const guest = await person('Gwen', true);
    const acct = await person('Bo');
    expect(await one(acct.id, 'select public.friend_add($1)', [guest.handle])).toBe('not-found');
    expect((await admin(`select 1 from public.friend_requests where to_user = $1`, [guest.id])).length).toBe(0);
  });

  it('a guest with an old request cannot accept it, but can decline it', async () => {
    const guest = await person('Gus', true);
    const acct = await person('Cy');
    // A request made before the rule.
    await admin(`insert into public.friend_requests (from_user, to_user) values ($1, $2)`, [acct.id, guest.id]);
    expect(await fails(as(guest.id, 'select public.friend_answer($1, true)', [acct.handle]))).toBe('P0003');
    expect((await admin(`select 1 from public.friendships where a = $1 or b = $1`, [guest.id])).length).toBe(0);
    expect((await admin(`select 1 from public.friend_requests where to_user = $1`, [guest.id])).length).toBe(1);
    await as(guest.id, 'select public.friend_answer($1, false)', [acct.handle]);
    expect((await admin(`select 1 from public.friend_requests where to_user = $1`, [guest.id])).length).toBe(0);
  });

  it('accounts still befriend each other', async () => {
    const a = await person('Di');
    const b = await person('Ed');
    expect(await one(a.id, 'select public.friend_add($1)', [b.handle])).toBe('requested');
    await as(b.id, 'select public.friend_answer($1, true)', [a.handle]);
    expect((await admin(`select 1 from public.friendships where a = least($1::uuid, $2::uuid) and b = greatest($1::uuid, $2::uuid)`, [a.id, b.id])).length).toBe(1);
  });

  it('a guest cannot post a story; an account can', async () => {
    const guest = await person('Gia', true);
    const acct = await person('Fe');
    expect(await fails(as(guest.id, 'select public.story_post($1)', ['hi']))).toBe('P0003');
    expect(await one(acct.id, 'select public.story_post($1)', ['hi'])).toEqual(expect.any(String));
  });

  it('the rollback restores the earlier definitions, and the migration applies again', async () => {
    const now = await defs();
    const before = new PGlite();
    await before.exec(SETUP);
    for (const m of MIGRATIONS.filter((m) => m < '20261222000000')) await before.exec(sql(m));
    const old = (await before.query<{ d: string }>(`select string_agg(pg_get_functiondef(p.oid), '' order by p.proname) d from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname in ('friend_add', 'friend_answer', 'story_post')`)).rows[0].d;
    await before.close();
    await db.exec(readFileSync(new URL('../rollbacks/20261222000000_accounts_only_social_down.sql', import.meta.url), 'utf8'));
    expect(await defs()).toBe(old);
    await db.exec(sql('20261222000000_accounts_only_social.sql'));
    expect(await defs()).toBe(now);
  });
});
