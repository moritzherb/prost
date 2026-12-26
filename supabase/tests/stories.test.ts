import { PGlite } from '@electric-sql/pglite';
import { randomUUID } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';

/* supabase/migrations/20261220000000_stories.sql on top of every migration, in PGlite set up like Supabase. */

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

async function person(name: string) {
  const id = randomUUID();
  await admin(`insert into auth.users (id, is_anonymous) values ($1, false)`, [id]);
  const handle = await one<string>(id, `select public.social_join($1, '#336699')`, [name]);
  return { id, handle };
}
const befriend = async (a: { id: string; handle: string }, b: { id: string; handle: string }) => {
  await as(a.id, 'select public.friend_add($1)', [b.handle]);
  await as(b.id, 'select public.friend_add($1)', [a.handle]);
};
const post = (who: string, body: string, game: string | null = null) => one<string>(who, 'select public.story_post($1, $2)', [body, game]);
const feed = (who: string) => as<{ name: string; mine: boolean; body: string; game: string | null; seen: boolean }>(who, 'select name, mine, body, game, seen from public.stories_feed()');

beforeAll(async () => {
  db = new PGlite();
  await db.exec(SETUP);
  for (const m of MIGRATIONS) await db.exec(sql(m));
}, 60_000);

describe('stories', () => {
  it('friends see each other’s stories, yours first; strangers and pending requests see nothing', async () => {
    const ann = await person('Ann');
    const ben = await person('Ben');
    const cat = await person('Cat');
    await befriend(ann, ben);
    await as(cat.id, 'select public.friend_add($1)', [ann.handle]);
    await post(ann.id, '  Game night tonight  ', 'trash');
    await post(ben.id, 'Who is in?');
    expect(await feed(ben.id)).toEqual([
      { name: 'Ben', mine: true, body: 'Who is in?', game: null, seen: true },
      { name: 'Ann', mine: false, body: 'Game night tonight', game: 'trash', seen: false },
    ]);
    expect(await feed(cat.id)).toEqual([]);
  });

  it('seen is per viewer, and only for stories the viewer may see', async () => {
    const dan = await person('Dan');
    const eve = await person('Eve');
    const fay = await person('Fay');
    const gus = await person('Gus');
    await befriend(dan, eve);
    await befriend(dan, fay);
    const id = await post(dan.id, 'Hi');
    await as(eve.id, 'select public.story_seen($1)', [id]);
    expect((await feed(eve.id))[0].seen).toBe(true);
    expect((await feed(fay.id))[0].seen).toBe(false);
    await as(gus.id, 'select public.story_seen($1)', [id]);
    expect(await admin(`select viewer from private.story_views where story = $1`, [id])).toEqual([{ viewer: eve.id }]);
  });

  it('checks the text and the game, and allows 10 live stories', async () => {
    const hal = await person('Hal');
    expect(await fails(post(hal.id, '   '))).toBe('22023');
    expect(await fails(post(hal.id, 'x'.repeat(121)))).toBe('22023');
    expect(await fails(post(hal.id, 'ok', 'Bad Game!'))).toBe('22023');
    expect(await post(hal.id, 'x'.repeat(120))).toBeTruthy();
    for (let i = 0; i < 9; i++) await post(hal.id, `s${i}`);
    expect(await fails(post(hal.id, 'one more'))).toBe('54000');
  });

  it('is gone after 24 hours, from the feed and (with the next post) from the server', async () => {
    const ida = await person('Ida');
    const jon = await person('Jon');
    await befriend(ida, jon);
    const id = await post(ida.id, 'old');
    await admin(`update private.stories set expires_at = now() - interval '1 second' where id = $1`, [id]);
    expect(await feed(jon.id)).toEqual([]);
    await as(jon.id, 'select public.story_seen($1)', [id]);
    expect(await admin(`select * from private.story_views where story = $1`, [id])).toEqual([]);
    await post(jon.id, 'new');
    expect(await admin(`select id from private.stories where id = $1`, [id])).toEqual([]);
  });

  it('only the author deletes; a removed or blocked friend no longer sees it', async () => {
    const kim = await person('Kim');
    const lea = await person('Lea');
    await befriend(kim, lea);
    const id = await post(kim.id, 'mine');
    await as(lea.id, 'select public.story_delete($1)', [id]);
    expect(await feed(lea.id)).toHaveLength(1);
    await as(lea.id, 'select public.friend_block($1)', [kim.handle]);
    expect(await feed(lea.id)).toEqual([]);
    await as(kim.id, 'select public.story_delete($1)', [id]);
    expect(await admin(`select id from private.stories where id = $1`, [id])).toEqual([]);
  });

  it('a report keeps a copy that outlives the story; not your own, not one you cannot see; 20 a day', async () => {
    const max = await person('Max');
    const ned = await person('Ned');
    const oli = await person('Oli');
    await befriend(max, ned);
    const id = await post(max.id, 'rude words');
    await as(max.id, 'select public.story_report($1, $2)', [id, 'self']);
    await as(oli.id, 'select public.story_report($1, $2)', [id, 'stranger']);
    await as(ned.id, 'select public.story_report($1, $2)', [id, '  ']);
    await as(max.id, 'select public.story_delete($1)', [id]);
    expect(await admin(`select author, body, reporter, reason from private.story_reports where story = $1`, [id])).toEqual([{ author: max.id, body: 'rude words', reporter: ned.id, reason: 'reported' }]);
    await admin(`insert into private.story_reports (story, author, body, reporter, reason) select gen_random_uuid(), $1, 'x', $2, 'x' from generate_series(1, 19)`, [max.id, ned.id]);
    expect(await fails(as(ned.id, 'select public.story_report($1, $2)', [id, 'again']))).toBe('54000');
  });

  it('needs a friend profile; tables and helpers are closed to phones; deleting your data removes your stories', async () => {
    const ghost = randomUUID();
    await admin(`insert into auth.users (id) values ($1)`, [ghost]);
    expect(await fails(post(ghost, 'hi'))).toBe('P0002');
    expect(await fails(as(null, 'select * from public.stories_feed()'))).toBe('42501');
    const pia = await person('Pia');
    expect(await fails(as(pia.id, 'select * from private.stories'))).toBe('42501');
    expect(await fails(as(pia.id, 'select private.story_cleanup()'))).toBe('42501');
    await post(pia.id, 'bye');
    await as(pia.id, 'select public.delete_my_data()');
    expect(await admin(`select id from private.stories where author = $1`, [pia.id])).toEqual([]);
  });
});

describe('rollback', () => {
  it('drops everything and applies again', async () => {
    const fresh = new PGlite();
    await fresh.exec(SETUP);
    for (const m of MIGRATIONS) await fresh.exec(sql(m));
    // The newest first, as always: pictures and videos build on these tables.
    for (const m of ['20270115000000_story_media', '20261220000000_stories']) await fresh.exec(readFileSync(new URL(`../rollbacks/${m}_down.sql`, import.meta.url), 'utf8'));
    const left = await fresh.query<{ n: number }>(`select count(*)::int as n from pg_proc where proname like 'stor%'`);
    expect(left.rows[0].n).toBe(0);
    const tables = await fresh.query<{ n: number }>(`select count(*)::int as n from pg_tables where tablename like 'stor%'`);
    expect(tables.rows[0].n).toBe(0);
    await fresh.exec(sql('20261220000000_stories.sql'));
  }, 60_000);
});
