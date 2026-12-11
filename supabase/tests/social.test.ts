import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';

/*
 * The social migration (Hub: friends, groups, feed, leaderboards) on top of the others, in a real
 * Postgres (PGlite) set up like Supabase: anon / authenticated / service_role, auth.uid() from the token.
 */

const sql = (name: string) => readFileSync(new URL(`../migrations/${name}`, import.meta.url), 'utf8');
const user = (n: number) => `${String(n).repeat(8)}-${String(n).repeat(4)}-4${String(n).repeat(3)}-8${String(n).repeat(3)}-${String(n).repeat(12)}`;
const [ALICE, BOB, CARL, DORA, EVE] = [1, 2, 3, 4, 5].map(user);
let db: PGlite;

type Role = 'anon' | 'authenticated' | 'service_role';
async function run<T>(role: Role, who: string | null, query: string, params: unknown[] = []): Promise<T[]> {
  return db.transaction(async (tx) => {
    await tx.query(`select set_config('request.jwt.claim.sub', $1, true)`, [who ?? '']);
    await tx.exec(`set local role ${role}`);
    return (await tx.query<T>(query, params)).rows;
  });
}
const as = <T>(who: string | null, query: string, params: unknown[] = []) => run<T>(who ? 'authenticated' : 'anon', who, query, params);
const one = async <T>(who: string, query: string, params: unknown[] = []) => Object.values((await as<Record<string, T>>(who, query, params))[0])[0];
const fails = async (p: Promise<unknown>) => p.then(() => null, (e: { code?: string }) => e.code ?? 'error');
const handles: Record<string, string> = {};
const join = async (who: string, name: string) => (handles[who] = await one<string>(who, 'select public.social_join($1, $2)', [name, '#6b95ff']));
const add = (who: string, to: string) => one<string>(who, 'select public.friend_add($1)', [handles[to]]);
const friends = (who: string) => as<{ name: string; state: string }>(who, 'select name, state from public.social_friends() order by name');
const premium = (who: string) => run('service_role', null, 'select public.set_entitlements($1, $2)', [who, '[{"id":"premium","expires_at":null}]']);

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
  for (const m of ['20261103000000_init.sql', '20261201000000_premium.sql', '20261202000000_party_premium.sql', '20261203000000_sync_rate_limit.sql', '20261208000000_social.sql', '20261208000100_backup_sync.sql', '20261208000200_progress.sql', '20261209000000_hub_hardening.sql']) await db.exec(sql(m));
  await join(ALICE, 'Alice');
  await join(BOB, 'Bob');
  await join(CARL, 'Carl');
  await join(DORA, 'Dora');
}, 60_000);

describe('profiles', () => {
  it('gives each user an 8-letter code, kept when the name changes', async () => {
    expect(handles[ALICE]).toMatch(/^[A-HJKMNP-Z2-9]{8}$/);
    expect(await join(ALICE, '  Ali  ')).toBe(handles[ALICE]);
    expect(await as(ALICE, 'select name from public.social_me()')).toEqual([{ name: 'Ali' }]);
    await join(ALICE, 'Alice');
  });

  it('keeps every table closed to phones', async () => {
    for (const t of ['social_profiles', 'friend_requests', 'friendships', 'blocks', 'social_groups', 'group_members', 'social_activity']) {
      expect(await fails(as(ALICE, `select * from public.${t}`))).toBeTruthy();
      expect(await fails(as(null, `select * from public.${t}`))).toBeTruthy();
      expect(await fails(as(ALICE, `delete from public.${t}`))).toBeTruthy();
    }
    expect(await fails(as(null, 'select public.social_friends()'))).toBeTruthy();
    expect(await fails(as(null, `select public.social_join('x', '#000000')`))).toBeTruthy();
  });

  it('needs a profile before anything social', async () => {
    expect(await fails(as(EVE, 'select public.social_friends()'))).toBe('P0002');
  });

  it('takes only counts of games as stats', async () => {
    await as(ALICE, 'select public.social_publish($1)', [JSON.stringify({ 'kings-cup': 3, speed: 1 })]);
    expect(await fails(as(ALICE, 'select public.social_publish($1)', [JSON.stringify({ 'kings-cup': -1 })]))).toBe('22023');
    expect(await fails(as(ALICE, 'select public.social_publish($1)', [JSON.stringify({ '<b>': 1 })]))).toBe('22023');
    expect(await fails(as(ALICE, 'select public.social_publish($1)', [JSON.stringify({ speed: 1.5 })]))).toBe('22023');
    expect(await fails(as(ALICE, 'select public.social_publish($1)', ['[1]']))).toBe('22023');
  });
});

describe('friends', () => {
  it('is a request, then friends once the other one agrees', async () => {
    expect(await one(ALICE, 'select public.friend_add($1)', ['NOSUCH23'])).toBe('not-found');
    expect(await one(ALICE, 'select public.friend_add($1)', [handles[ALICE]])).toBe('not-found');
    expect(await add(ALICE, BOB)).toBe('requested');
    expect(await add(ALICE, BOB)).toBe('requested');
    expect(await friends(ALICE)).toEqual([{ name: 'Bob', state: 'outgoing' }]);
    expect(await friends(BOB)).toEqual([{ name: 'Alice', state: 'incoming' }]);
    await as(BOB, 'select public.friend_answer($1, true)', [handles[ALICE]]);
    expect(await friends(ALICE)).toEqual([{ name: 'Bob', state: 'friend' }]);
    expect(await friends(BOB)).toEqual([{ name: 'Alice', state: 'friend' }]);
  });

  it('becomes friends at once when both asked', async () => {
    expect(await add(CARL, ALICE)).toBe('requested');
    expect(await add(ALICE, CARL)).toBe('friends');
    expect((await friends(CARL)).map((f) => f.state)).toEqual(['friend']);
  });

  it('can turn a request down, and unfriend', async () => {
    await add(DORA, BOB);
    await as(BOB, 'select public.friend_answer($1, false)', [handles[DORA]]);
    expect(await friends(DORA)).toEqual([]);
    await as(CARL, 'select public.friend_remove($1)', [handles[ALICE]]);
    expect(await friends(CARL)).toEqual([]);
    expect(await add(CARL, ALICE)).toBe('requested');
    await as(CARL, 'select public.friend_remove($1)', [handles[ALICE]]);
    expect((await friends(ALICE)).map((f) => f.name)).toEqual(['Bob']);
  });

  it('hides a blocked user both ways', async () => {
    await add(DORA, CARL);
    await as(CARL, 'select public.friend_block($1)', [handles[DORA]]);
    expect(await friends(DORA)).toEqual([]);
    expect(await friends(CARL)).toEqual([{ name: 'Dora', state: 'blocked' }]);
    expect(await add(DORA, CARL)).toBe('not-found');
    await as(CARL, 'select public.friend_unblock($1)', [handles[DORA]]);
    expect(await friends(CARL)).toEqual([]);
  });

  it('limits requests a day', async () => {
    await join(EVE, 'Eve');
    let last = '';
    for (let i = 0; i < 31; i++) {
      await as(EVE, 'select public.friend_remove($1)', [handles[ALICE]]);
      last = (await fails(as(EVE, 'select public.friend_add($1)', [handles[ALICE]]))) ?? 'ok';
    }
    expect(last).toBe('54000');
    await as(EVE, 'select public.friend_remove($1)', [handles[ALICE]]);
  });
});

describe('groups', () => {
  let group = { id: '', code: '' };

  it('are created and joined with their code, members only', async () => {
    group = (await as<{ id: string; code: string }>(ALICE, `select * from public.group_create('Friday crew')`))[0];
    expect(group.code).toMatch(/^[A-HJKMNP-Z2-9]{6}$/);
    expect(await one(DORA, 'select public.group_join($1)', ['NOPE22'])).toBe('not-found');
    expect(await one(DORA, 'select public.group_join($1)', [group.code.toLowerCase()])).toBe('joined');
    const mine = await as<{ name: string; mine: boolean; members: { name: string }[] }>(DORA, 'select name, mine, members from public.social_groups_mine()');
    expect(mine).toEqual([{ name: 'Friday crew', mine: false, members: [{ name: 'Alice', handle: handles[ALICE], color: '#6b95ff' }, { name: 'Dora', handle: handles[DORA], color: '#6b95ff' }] }]);
    expect(await as(CARL, 'select * from public.social_groups_mine()')).toEqual([]);
  });

  it('only the owner deletes; the owner leaving hands it on', async () => {
    await as(DORA, 'select public.group_delete($1)', [group.id]);
    expect(await as(DORA, 'select name from public.social_groups_mine()')).toHaveLength(1);
    await as(ALICE, 'select public.group_leave($1)', [group.id]);
    expect(await as(DORA, 'select mine from public.social_groups_mine()')).toEqual([{ mine: true }]);
    await as(DORA, 'select public.group_delete($1)', [group.id]);
    expect(await as(DORA, 'select * from public.social_groups_mine()')).toEqual([]);
  });
});

describe('the feed', () => {
  it('shows friends and yourself, never strangers, and respects privacy', async () => {
    await as(ALICE, `select public.activity_post('result', 'kings-cup', null)`);
    await as(BOB, `select public.activity_post('record', 'number-flip', 12)`);
    await as(DORA, `select public.activity_post('result', 'speed', null)`);
    const feed = async (who: string) => (await as<{ name: string; game: string }>(who, 'select name, game from public.social_feed()')).map((r) => `${r.name}:${r.game}`).sort();
    expect(await feed(ALICE)).toEqual(['Alice:kings-cup', 'Bob:number-flip']);
    expect(await feed(DORA)).toEqual(['Dora:speed']);
    await as(BOB, 'select public.social_privacy(false, null)');
    expect(await feed(ALICE)).toEqual(['Alice:kings-cup']);
    // Not shared while it's off: nothing new is even kept.
    await as(BOB, `select public.activity_post('result', 'trash', null)`);
    expect(await feed(BOB)).toEqual(['Alice:kings-cup', 'Bob:number-flip']);
    await as(BOB, 'select public.social_privacy(true, null)');
  });

  it('takes only known kinds and plain values', async () => {
    expect(await fails(as(ALICE, `select public.activity_post('hack', 'kings-cup', null)`))).toBeTruthy();
    expect(await fails(as(ALICE, `select public.activity_post('result', '<script>', null)`))).toBeTruthy();
  });
});

describe('leaderboards', () => {
  it('are Premium, checked on the server', async () => {
    expect(await fails(as(ALICE, 'select * from public.friends_board()'))).toBe('42501');
  });

  it('show you and the friends who share their stats', async () => {
    await premium(ALICE);
    await as(BOB, 'select public.social_publish($1)', [JSON.stringify({ speed: 4 })]);
    const board = async () => (await as<{ name: string; mine: boolean; played: Record<string, number> }>(ALICE, 'select name, mine, played from public.friends_board() order by name'));
    expect(await board()).toEqual([
      { name: 'Alice', mine: true, played: { 'kings-cup': 3, speed: 1 } },
      { name: 'Bob', mine: false, played: { speed: 4 } },
    ]);
    await as(BOB, 'select public.social_privacy(null, false)');
    expect((await board()).map((r) => r.name)).toEqual(['Alice']);
  });

  it('a group board is for its members only', async () => {
    const g = (await as<{ id: string; code: string }>(ALICE, `select * from public.group_create('Board')`))[0];
    await as(CARL, 'select public.group_join($1)', [g.code]);
    await premium(DORA);
    expect(await as(DORA, 'select * from public.group_board($1)', [g.id])).toEqual([]);
    expect((await as<{ name: string }>(ALICE, 'select name from public.group_board($1) order by name', [g.id])).map((r) => r.name)).toEqual(['Alice', 'Carl']);
  });
});

describe('delete my data', () => {
  it('takes the profile, friendships, requests, groups and activity with it', async () => {
    await add(DORA, ALICE);
    await as(ALICE, 'select public.delete_my_data()');
    expect(await as(ALICE, 'select * from public.social_me()')).toEqual([]);
    expect(await friends(BOB)).toEqual([]);
    expect(await friends(DORA)).toEqual([]);
    expect((await as<{ name: string }>(BOB, 'select name from public.social_feed()')).map((r) => r.name)).not.toContain('Alice');
    expect(await as<{ mine: boolean }>(CARL, 'select mine from public.social_groups_mine()')).toEqual([{ mine: true }]);
  });
});

describe('cloud sync', () => {
  it('updates the backup under the same code, only for its owner', async () => {
    expect(await one(EVE, 'select public.sync_backup($1)', [{ 'prost:a': '1' }])).toBe(false);
    const code = await one<string>(EVE, 'select public.save_backup($1)', [{ 'prost:a': '1' }]);
    // At most once a minute: right after making the code, too soon.
    expect(await fails(as(EVE, 'select public.sync_backup($1)', [{ 'prost:a': '2' }]))).toBe('54000');
    await run('service_role', null, "update public.backups set updated_at = now() - interval '2 minutes'");
    expect(await one(EVE, 'select public.sync_backup($1)', [{ 'prost:a': '2' }])).toBe(true);
    expect(await as(null, 'select public.load_backup($1) as d', [code])).toEqual([{ d: { 'prost:a': '2' } }]);
    expect(await fails(as(null, 'select public.sync_backup($1)', [{}]))).not.toBeNull();
  });
});

describe('season pass', () => {
  const levels = [{ xp: 10, free: { item: 'card-back:a' }, premium: { item: 'card-back:b' } }, { xp: 30, free: null, premium: { item: 'card-back:c' } }];
  const season = (id: string, from: string, to: string) =>
    run('service_role', null, 'insert into public.seasons (id, name, starts_at, ends_at, xp_per_game, levels) values ($1, $2, $3, $4, 10, $5)', [id, 'S', from, to, JSON.stringify(levels)]);
  const xp = (who: string, event: string) => one<number>(who, 'select public.xp_game($1)', [event]);
  const claim = (who: string, level: number, track: string) => one(who, 'select public.season_claim($1, $2, $3)', ['s1', level, track]);

  it('has no running season until the owner adds one', async () => {
    expect(await one(CARL, 'select public.season_current()')).toBeNull();
    expect(await xp(CARL, 'game:0')).toBeNull();
    expect(await fails(as(CARL, 'select * from public.seasons'))).not.toBeNull();
    await season('old', '2020-01-01', '2020-03-01');
    expect(await one(CARL, 'select public.season_current()')).toBeNull();
    await season('s1', '2020-01-01', '2999-01-01');
    expect(await one(CARL, 'select public.season_current()')).toMatchObject({ id: 's1', xp: 0, claims: [], premium: false });
  });

  it('counts each event once and only in a running season', async () => {
    expect(await xp(CARL, 'game:1')).toBe(10);
    expect(await xp(CARL, 'game:1')).toBe(10);
    expect(await xp(CARL, 'game:2')).toBe(20);
    expect(await fails(xp(CARL, 'Bad Event!'))).toBe('23514');
  });

  it('claims free rewards reached, premium ones retroactively once unlocked', async () => {
    expect(await claim(CARL, 0, 'free')).toEqual({ item: 'card-back:a' });
    expect(await claim(CARL, 0, 'free')).toEqual({ item: 'card-back:a' });
    expect(await fails(claim(CARL, 1, 'premium'))).toBe('22023');
    expect(await fails(claim(CARL, 0, 'premium'))).toBe('42501');
    await premium(CARL);
    expect(await claim(CARL, 0, 'premium')).toEqual({ item: 'card-back:b' });
    expect(await claim(CARL, 0, 'premium')).toEqual({ item: 'card-back:b' });
    expect(await fails(claim(CARL, 5, 'free'))).toBe('P0002');
    expect(await one(CARL, 'select public.season_rewards()')).toEqual(expect.arrayContaining([{ item: 'card-back:a' }, { item: 'card-back:b' }]));
    expect(await one(EVE, 'select public.season_rewards()')).toEqual([]);
  });

  it('limits XP events a day', async () => {
    for (let i = 0; i < 60; i++) await xp(DORA, `game:d${i}`);
    expect(await fails(xp(DORA, 'game:d60'))).toBe('54000');
  });
});

describe('rollbacks', () => {
  it('undo social, cloud sync and season pass back to the Premium schema, and forward again', async () => {
    const fresh = new PGlite();
    await fresh.exec(`
      create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
      create schema auth;
      create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;
      grant usage on schema auth to anon, authenticated, service_role;
      grant execute on function auth.uid() to anon, authenticated, service_role;
    `);
    for (const m of ['20261103000000_init.sql', '20261201000000_premium.sql', '20261202000000_party_premium.sql', '20261203000000_sync_rate_limit.sql']) await fresh.exec(sql(m));
    const def = async () => (await fresh.query<{ d: string }>(`select pg_get_functiondef('public.delete_my_data()'::regprocedure) as d`)).rows[0].d;
    const before = await def();
    const ours = ['20261208000000_social', '20261208000100_backup_sync', '20261208000200_progress', '20261209000000_hub_hardening'];
    for (const m of ours) await fresh.exec(sql(`${m}.sql`));
    for (const m of [...ours].reverse()) await fresh.exec(readFileSync(new URL(`../rollbacks/${m}_down.sql`, import.meta.url), 'utf8'));
    expect(await def()).toBe(before);
    const left = await fresh.query<{ n: number }>(`select count(*)::int as n from pg_tables where tablename in ('social_profiles', 'social_groups', 'seasons', 'xp_events', 'season_claims', 'friend_request_log', 'code_lookups')`);
    expect(left.rows[0].n).toBe(0);
    const fns = await fresh.query<{ n: number }>(`select count(*)::int as n from pg_proc where proname in ('sync_backup', 'xp_game', 'friend_add', 'me', 'are_friends', 'lookup')`);
    expect(fns.rows[0].n).toBe(0);
    for (const m of ours) await fresh.exec(sql(`${m}.sql`));
  }, 60_000);
});

describe('hardening (20261209)', () => {
  const FRANK = user(6);
  const GINA = user(7);

  it('joins once even when asked again with the profile already there', async () => {
    const h = await one<string>(FRANK, 'select public.social_join($1, $2)', ['Frank', '#6b95ff']);
    expect(await one<string>(FRANK, 'select public.social_join($1, $2)', ['Frank', '#6b95ff'])).toBe(h);
    const [{ n }] = await run<{ n: number }>('service_role', null, 'select count(*)::int as n from public.social_profiles where user_id = $1', [FRANK]);
    expect(n).toBe(1);
  });

  it('limits code lookups to 100 a day, friends and groups together', async () => {
    await one<string>(GINA, 'select public.social_join($1, $2)', ['Gina', '#6b95ff']);
    for (let i = 0; i < 60; i++) expect(await one(GINA, 'select public.group_join($1)', ['ZZZZZZ'])).toBe('not-found');
    for (let i = 0; i < 40; i++) expect(await one(GINA, 'select public.friend_add($1)', ['ZZZZZZZZ'])).toBe('not-found');
    expect(await fails(as(GINA, 'select public.group_join($1)', ['ZZZZZZ']))).toBe('54000');
    expect(await fails(as(GINA, 'select public.friend_add($1)', ['ZZZZZZZZ']))).toBe('54000');
    // A day later the lookups are free again.
    await db.exec("update private.code_lookups set at = now() - interval '25 hours'");
    expect(await one(GINA, 'select public.group_join($1)', ['ZZZZZZ'])).toBe('not-found');
  });

  it('keeps an event already counted answering after the daily cap', async () => {
    expect(await one<number>(DORA, 'select public.xp_game($1)', ['game:d0'])).toBe(600);
    expect(await fails(as(DORA, 'select public.xp_game($1)', ['game:new']))).toBe('54000');
  });
});
