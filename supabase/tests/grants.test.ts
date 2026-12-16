import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { database, helpers } from './pg';

/*
 * Database-wide checks over every migration in order: what a signed-out caller (anon) or any
 * signed-in phone (authenticated) can reach at all. A new function or table fails here until it
 * is locked down on purpose.
 */

let db: PGlite;
let h: ReturnType<typeof helpers>;
const fns = (where: string) =>
  h.admin<{ f: string }>(`select n.nspname || '.' || p.proname f from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname in ('public', 'private') and ${where} order by 1`).then((r) => r.map((x) => x.f));

beforeAll(async () => {
  db = await database();
  h = helpers(db);
}, 60_000);
afterAll(() => db.close());

describe('grants across all migrations', () => {
  it('lets a signed-out caller run only the two by-code loaders', async () => {
    expect(await fns(`has_function_privilege('anon', p.oid, 'execute')`)).toEqual(['public.get_content', 'public.load_backup']);
  });

  it('keeps the private schema, its tables and its functions away from phones', async () => {
    expect(await h.admin(`select has_schema_privilege('anon', 'private', 'usage') a, has_schema_privilege('authenticated', 'private', 'usage') b`)).toEqual([{ a: false, b: false }]);
    expect(await fns(`n.nspname = 'private' and has_function_privilege('authenticated', p.oid, 'execute')`)).toEqual([]);
    expect(
      await h.admin(`select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'private' and c.relkind = 'r'
        and (has_table_privilege('anon', c.oid, 'select,insert,update,delete') or has_table_privilege('authenticated', c.oid, 'select,insert,update,delete'))`),
    ).toEqual([]);
  });

  it('gives every public table row level security', async () => {
    expect(await h.admin(`select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity`)).toEqual([]);
  });

  it('pins search_path on every function', async () => {
    expect(await fns(`not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%')`)).toEqual([]);
  });

  it('keeps the functions that pay, grant or set limits to the server (service role)', async () => {
    const serverOnly = ['public.ad_reward', 'public.claim_entitlement_sync', 'public.coin_purchases_record', 'public.coin_refund_record', 'public.set_entitlements'];
    const named = `n.nspname || '.' || p.proname = any(array['${serverOnly.join("', '")}'])`;
    expect(await fns(`${named} and has_function_privilege('authenticated', p.oid, 'execute')`)).toEqual([]);
    expect(await fns(`${named} and has_function_privilege('service_role', p.oid, 'execute')`)).toEqual(serverOnly);
  });
});
