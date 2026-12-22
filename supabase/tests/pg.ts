import { PGlite } from '@electric-sql/pglite';
import { randomUUID } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';

/*
 * PGlite set up like Supabase (roles, auth.users, auth.identities, auth.uid() from the token) with
 * the migrations applied in order, for the Phase 5 tests. PGlite has one connection: calls "at
 * once" run one after another, which proves keys, checks and idempotency; locks under real
 * parallel load need supabase/concurrency/run.sh against a Postgres server.
 */

export const MIGRATIONS = readdirSync(new URL('../migrations/', import.meta.url)).sort();
export const migration = (m: string) => readFileSync(new URL(`../migrations/${m}`, import.meta.url), 'utf8');
export const rollback = (m: string) => readFileSync(new URL(`../rollbacks/${m.replace(/\.sql$/, '_down.sql')}`, import.meta.url), 'utf8');

export const SETUP = `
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

/** A fresh database with every migration before `before` (all of them when omitted). */
export async function database(before?: string) {
  const db = new PGlite();
  await db.exec(SETUP);
  for (const m of MIGRATIONS) if (!before || m < before) await db.exec(migration(m));
  return db;
}

/** Calls as a signed-in user (null: anon), as service_role, and as the owner. */
export function helpers(db: PGlite) {
  const call = async <T>(role: string, who: string | null, query: string, params: unknown[] = []): Promise<T[]> =>
    db.transaction(async (tx) => {
      await tx.query(`select set_config('request.jwt.claim.sub', $1, true)`, [who ?? '']);
      await tx.exec(`set local role ${role}`);
      return (await tx.query<T>(query, params)).rows;
    });
  const as = <T>(who: string | null, query: string, params: unknown[] = []) => call<T>(who ? 'authenticated' : 'anon', who, query, params);
  const one = async <T>(who: string, query: string, params: unknown[] = []) => Object.values((await as<Record<string, T>>(who, query, params))[0])[0];
  const service = async <T>(query: string, params: unknown[] = []) => Object.values((await call<Record<string, T>>('service_role', null, query, params))[0] ?? {})[0];
  const fails = async (p: Promise<unknown>) => p.then(() => null, (e: { code?: string }) => e.code ?? 'error');
  const admin = <T = Record<string, unknown>>(query: string, params: unknown[] = []) => db.query<T>(query, params).then((r) => r.rows);
  /** A user: an account by default, a guest with `guest`. */
  const user = async (opts: { guest?: boolean; age?: string } = {}) => {
    const id = randomUUID();
    await admin(`insert into auth.users (id, is_anonymous, email, created_at) values ($1, $2, $3, now() - $4::interval)`, [id, !!opts.guest, opts.guest ? null : `${id.slice(0, 8)}@example.com`, opts.age ?? '30 days']);
    return id;
  };
  /** The source of the named functions (to compare a rollback with the database before). */
  const defs = (schemaFns: string[]) =>
    admin<{ d: string | null }>(
      `select string_agg(pg_get_functiondef(p.oid), '' order by n.nspname, p.proname) d from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname || '.' || p.proname = any($1)`,
      [schemaFns],
    ).then((r) => r[0].d ?? '');
  return { as, one, service, fails, admin, user, defs };
}
