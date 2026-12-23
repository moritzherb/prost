import { PGlite } from '@electric-sql/pglite';
import { randomUUID } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';

/*
 * supabase/migrations/20261219000000_social_accounts.sql (friends by username, active now, verified
 * profile stats) on top of every migration, in PGlite set up like Supabase.
 */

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

/** A user with a friend profile: an account (with a username when given), or a guest. */
async function person(name: string, username?: string, guest = false) {
  const id = randomUUID();
  await admin(`insert into auth.users (id, is_anonymous, email) values ($1, $2, $3)`, [id, guest, guest ? null : `${username ?? id.slice(0, 8)}@example.com`]);
  const handle = await one<string>(id, `select public.social_join($1, '#336699')`, [name]);
  if (username) await as(id, 'select public.account_set_username($1)', [username]);
  return { id, handle };
}
const friends = (who: string) =>
  as<{ name: string; state: string; username: string | null; online: boolean | null }>(who, 'select name, state, username, online from public.social_friends() order by name');
const befriend = async (a: { id: string; handle: string }, b: { id: string; handle: string }) => {
  await as(a.id, 'select public.friend_add($1)', [b.handle]);
  await as(b.id, 'select public.friend_add($1)', [a.handle]);
};
async function played(owner: string, game: string, winner: string | null) {
  const [{ id }] = await admin<{ id: string }>(
    `insert into private.game_sessions (host, game, room, opened_at, started_at, finished_at) values ($1, $2, true, now(), now(), now()) returning id`,
    [owner, game],
  );
  await admin(`insert into private.plays (owner, session, game, room, full_length, solved, game_day, at) values ($1, $2, $3, true, true, false, private.game_day(now()), now())`, [owner, id, game]);
  if (winner) await admin(`insert into private.wins (session, winner, game_day) values ($1, $2, private.game_day(now())) on conflict do nothing`, [id, winner]);
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(SETUP);
  for (const m of MIGRATIONS) await db.exec(sql(m));
}, 60_000);

describe('friends by username', () => {
  it('sends a request by username, case-insensitively, and the other side sees it with the username', async () => {
    const ann = await person('Ann', 'ann_w');
    const ben = await person('Ben', 'BenB');
    expect(await one(ann.id, 'select public.friend_add_username($1)', ['  benb '])).toBe('requested');
    expect(await friends(ben.id)).toEqual([{ name: 'Ann', state: 'incoming', username: 'ann_w', online: null }]);
    expect(await one(ben.id, 'select public.friend_add_username($1)', ['ANN_W'])).toBe('friends');
    expect(await friends(ann.id)).toEqual([{ name: 'Ben', state: 'friend', username: 'BenB', online: expect.any(Boolean) }]);
  });

  it('answers not-found for unknown names, your own name, accounts without a friend profile, and blocked pairs', async () => {
    const cat = await person('Cat', 'cat_c');
    const dan = await person('Dan', 'dan_d');
    expect(await one(cat.id, 'select public.friend_add_username($1)', ['nobody_here'])).toBe('not-found');
    expect(await one(cat.id, 'select public.friend_add_username($1)', ['cat_c'])).toBe('not-found');
    const lone = randomUUID();
    await admin(`insert into auth.users (id, is_anonymous, email) values ($1, false, 'lone@example.com')`, [lone]);
    await admin(`insert into public.account_profiles (user_id, username) values ($1, 'lone_l')`, [lone]);
    expect(await one(cat.id, 'select public.friend_add_username($1)', ['lone_l'])).toBe('not-found');
    await as(dan.id, 'select public.friend_block($1)', [cat.handle]);
    expect(await one(cat.id, 'select public.friend_add_username($1)', ['dan_d'])).toBe('not-found');
  });

  it('counts misses against the daily lookup limit, so names cannot be tried for free', async () => {
    const eve = await person('Eve', 'eve_e');
    await admin(`insert into private.code_lookups (user_id) select $1 from generate_series(1, 100)`, [eve.id]);
    expect(await fails(as(eve.id, 'select public.friend_add_username($1)', ['nobody_at_all']))).toBe('54000');
  });

  it('needs a friend profile and a sign-in', async () => {
    expect(await fails(as(null, `select public.friend_add_username('x_y_z')`))).toBeTruthy();
    const ghost = randomUUID();
    await admin(`insert into auth.users (id) values ($1)`, [ghost]);
    expect(await fails(as(ghost, `select public.friend_add_username('x_y_z')`))).toBe('P0002');
  });
});

describe('active now', () => {
  it('shows a friend as active after a heartbeat, and only to friends', async () => {
    const fay = await person('Fay', 'fay_f');
    const gus = await person('Gus');
    const hal = await person('Hal');
    await befriend(fay, gus);
    await as(hal.id, 'select public.friend_add($1)', [fay.handle]);
    expect((await friends(gus.id))[0].online).toBe(false);
    await as(fay.id, 'select public.social_heartbeat()');
    expect((await friends(gus.id))[0]).toMatchObject({ name: 'Fay', online: true, username: 'fay_f' });
    // A pending request never shows whether someone is active.
    expect((await friends(hal.id))[0]).toMatchObject({ state: 'outgoing', online: null });
  });

  it('turns stale after five minutes', async () => {
    const ida = await person('Ida');
    const jon = await person('Jon');
    await befriend(ida, jon);
    await admin(`update public.social_profiles set last_seen = now() - interval '6 minutes' where user_id = $1`, [ida.id]);
    expect((await friends(jon.id))[0].online).toBe(false);
  });

  it('writes at most once a minute', async () => {
    const kim = await person('Kim');
    await admin(`update public.social_profiles set last_seen = now() - interval '30 seconds' where user_id = $1`, [kim.id]);
    const before = (await admin<{ t: string }>(`select last_seen::text as t from public.social_profiles where user_id = $1`, [kim.id]))[0].t;
    await as(kim.id, 'select public.social_heartbeat()');
    expect((await admin<{ t: string }>(`select last_seen::text as t from public.social_profiles where user_id = $1`, [kim.id]))[0].t).toBe(before);
  });

  it('hiding it forgets the last heartbeat and stops new ones; showing it again works', async () => {
    const lea = await person('Lea');
    const max = await person('Max');
    await befriend(lea, max);
    await as(lea.id, 'select public.social_heartbeat()');
    await as(lea.id, 'select public.social_online(false)');
    expect(await admin(`select last_seen, show_online from public.social_profiles where user_id = $1`, [lea.id])).toEqual([{ last_seen: null, show_online: false }]);
    await as(lea.id, 'select public.social_heartbeat()');
    expect((await friends(max.id))[0].online).toBe(false);
    expect(await as(lea.id, 'select show_online from public.social_me()')).toEqual([{ show_online: false }]);
    await as(lea.id, 'select public.social_online(true)');
    await as(lea.id, 'select public.social_heartbeat()');
    expect((await friends(max.id))[0].online).toBe(true);
  });

  it('a guest who hid it stays hidden after its profile moves to an account in a merge', async () => {
    const guest = await person('Pat', undefined, true);
    await as(guest.id, 'select public.social_online(false)');
    const account = randomUUID();
    await admin(`insert into auth.users (id, is_anonymous, email) values ($1, false, 'pat@example.com')`, [account]);
    const ticket = await one<string>(guest.id, 'select public.account_merge_ticket()');
    await as(account, 'select public.account_merge($1)', [ticket]);
    expect(await as(account, 'select handle, name, show_online from public.social_me()')).toEqual([{ handle: guest.handle, name: 'Pat', show_online: false }]);
  });

  it('social_me returns the username of an account and null for a guest', async () => {
    const ned = await person('Ned', 'ned_n');
    const oli = await person('Oli');
    expect(await as(ned.id, 'select name, username, show_online from public.social_me()')).toEqual([{ name: 'Ned', username: 'ned_n', show_online: true }]);
    expect(await as(oli.id, 'select username from public.social_me()')).toEqual([{ username: null }]);
  });
});

describe('verified profile stats', () => {
  it('counts verified games, wins, losses, achievements and games per game for yourself', async () => {
    const pia = await person('Pia');
    const rex = await person('Rex');
    await played(pia.id, 'trash', pia.id);
    await played(pia.id, 'trash', rex.id);
    await played(pia.id, 'speed', null);
    const [{ id: ach }] = await admin<{ id: string }>(`select id from private.achievements order by id limit 1`);
    await admin(`insert into private.achievement_unlocks (owner, achievement) values ($1, $2)`, [pia.id, ach]);
    expect(await one(pia.id, 'select public.profile_stats()')).toEqual({ games: 3, wins: 1, losses: 1, achievements: 1, by_game: { trash: 2, speed: 1 } });
  });

  it('works without a friend profile for your own stats, but not signed out', async () => {
    const solo = randomUUID();
    await admin(`insert into auth.users (id) values ($1)`, [solo]);
    expect(await one(solo, 'select public.profile_stats()')).toEqual({ games: 0, wins: 0, losses: 0, achievements: 0, by_game: {} });
    expect(await fails(as(null, 'select public.profile_stats()'))).toBe('42501');
  });

  it("shows a friend's totals only while they share them, and nothing for strangers", async () => {
    const sam = await person('Sam');
    const tia = await person('Tia');
    const uwe = await person('Uwe');
    await befriend(sam, tia);
    await played(tia.id, 'trash', tia.id);
    // Totals only: game by game is the Premium head-to-head.
    expect(await one(sam.id, 'select public.profile_stats($1)', [tia.handle])).toEqual({ games: 1, wins: 1, losses: 0, achievements: 0 });
    expect(await one(uwe.id, 'select public.profile_stats($1)', [tia.handle])).toBeNull();
    await as(tia.id, 'select public.social_privacy(null, false)');
    expect(await one(sam.id, 'select public.profile_stats($1)', [tia.handle])).toBeNull();
  });

  it('phones cannot call the private helper or read last_seen directly', async () => {
    const vic = await person('Vic');
    expect(await fails(as(vic.id, 'select private.verified_stats($1)', [vic.id]))).toBe('42501');
    expect(await fails(as(vic.id, 'select last_seen from public.social_profiles'))).toBe('42501');
    expect(await fails(as(null, 'select public.social_heartbeat()'))).toBe('42501');
  });
});

describe('rollback', () => {
  it('puts social_me and social_friends back exactly, drops the new parts, and goes forward again', async () => {
    const fresh = new PGlite();
    await fresh.exec(SETUP);
    const ours = '20261219000000_social_accounts.sql';
    for (const m of MIGRATIONS.filter((m) => m < ours)) await fresh.exec(sql(m));
    const def = async (fn: string) => (await fresh.query<{ d: string }>(`select pg_get_functiondef('${fn}'::regprocedure) as d`)).rows[0].d;
    const before = [await def('public.social_me()'), await def('public.social_friends()')];
    await fresh.exec(sql(ours));
    await fresh.exec(readFileSync(new URL('../rollbacks/20261219000000_social_accounts_down.sql', import.meta.url), 'utf8'));
    expect([await def('public.social_me()'), await def('public.social_friends()')]).toEqual(before);
    const fns = await fresh.query<{ n: number }>(`select count(*)::int as n from pg_proc where proname in ('friend_add_username', 'social_heartbeat', 'social_online', 'profile_stats', 'verified_stats', 'online_window')`);
    expect(fns.rows[0].n).toBe(0);
    const cols = await fresh.query<{ n: number }>(`select count(*)::int as n from information_schema.columns where table_name = 'social_profiles' and column_name in ('last_seen', 'show_online')`);
    expect(cols.rows[0].n).toBe(0);
    await fresh.exec(sql(ours));
  }, 60_000);
});
