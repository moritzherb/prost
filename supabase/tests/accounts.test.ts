import { PGlite } from '@electric-sql/pglite';
import { randomUUID } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';

/*
 * supabase/migrations/20261218000000_accounts.sql on top of every migration, in PGlite set up like
 * Supabase: auth.users with is_anonymous and email, auth.identities, auth.uid() from the token.
 */

let db: PGlite;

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
const count = async (query: string, params: unknown[] = []) => Number((await admin<{ n: number }>(query, params))[0].n);

async function user(kind: 'guest' | 'account', email?: string) {
  const id = randomUUID();
  await admin(`insert into auth.users (id, is_anonymous, email) values ($1, $2, $3)`, [id, kind === 'guest', kind === 'account' ? (email ?? `${id.slice(0, 8)}@example.com`) : null]);
  return id;
}
const ticket = (guest: string) => one<string>(guest, 'select public.account_merge_ticket()');
const merge = (account: string, secret: string) => one<Record<string, number>>(account, 'select public.account_merge($1)', [secret]);
const setName = (who: string, name: string) => one<{ username: string }>(who, 'select public.account_set_username($1)', [name]);
const join = (who: string, name: string) => one<string>(who, `select public.social_join($1, '#336699')`, [name]);
// Guests can't befriend anyone any more (20261222000000), but a guest may still bring friendships
// made before that rule into a merge, so the tests write them directly.
const befriend = async (a: string, _ha: string, b: string, _hb: string) => {
  await admin(`insert into public.friendships (a, b) values (least($1::uuid, $2::uuid), greatest($1::uuid, $2::uuid)) on conflict do nothing`, [a, b]);
};

async function session(host: string, game = 'trash') {
  const [{ id }] = await admin<{ id: string }>(
    `insert into private.game_sessions (host, game, room, opened_at, started_at, finished_at) values ($1, $2, true, now(), now(), now()) returning id`,
    [host, game],
  );
  return id;
}
async function played(owner: string, s: string, xp = 80) {
  await admin(`insert into private.session_seats (session, account, joined_at, finished_at) values ($1, $2, now(), now()) on conflict do nothing`, [s, owner]);
  await admin(`insert into private.plays (owner, session, game, room, full_length, solved, game_day, at) values ($1, $2, 'trash', true, true, false, private.game_day(now()), now())`, [owner, s]);
  await admin(`insert into private.xp_ledger (owner, season, source, kind, game, xp, game_day) values ($1, 's1', $2, 'game', 'trash', $3, private.game_day(now()))`, [owner, `game:${s}`, xp]);
}
let ACH: string;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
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
  `);
  for (const m of readdirSync(new URL('../migrations/', import.meta.url)).sort()) {
    await db.exec(readFileSync(new URL(`../migrations/${m}`, import.meta.url), 'utf8'));
  }
  await db.exec(`
    insert into public.seasons (id, name, starts_at, ends_at, levels)
    values ('s1', 'Test season', now() - interval '3 days', now() + interval '53 days', '[{"xp": 100, "free": null, "premium": null}]');
    insert into private.season_rules (season) values ('s1');
  `);
  ACH = (await admin<{ id: string }>(`select id from private.achievements order by id limit 1`))[0].id;
}, 60_000);

describe('tables stay closed', () => {
  it('phones cannot read usernames or tickets directly, nor call account_delete', async () => {
    const a = await user('account');
    expect(await fails(as(a, 'select * from public.account_profiles'))).toBe('42501');
    expect(await fails(as(a, 'select * from private.merge_tickets'))).toBe('42501');
    expect(await fails(as(a, `select public.account_delete($1, 'x')`, [a]))).toBe('42501');
    expect(await fails(as(null, `select public.account_me()`))).toBe('42501');
  });
});

describe('usernames', () => {
  it('only accounts may take one; guests get P0003', async () => {
    const g = await user('guest');
    expect(await fails(setName(g, 'GuestName'))).toBe('P0003');
    expect(await one<{ permanent: boolean }>(g, 'select public.account_me()')).toMatchObject({ permanent: false, username: null });
  });

  it('checks the format, the reserved list and case-insensitive uniqueness', async () => {
    const a = await user('account');
    const b = await user('account');
    for (const bad of ['ab', 'a'.repeat(21), 'has space', 'émile', 'semi;colon', '']) expect(await fails(setName(a, bad))).toBe('22023');
    for (const reserved of ['admin', 'Prost', 'prost_team', 'superadmin', 'Support']) expect(await fails(setName(a, reserved))).toBe('23505');
    expect((await setName(a, 'Ben.Hub_1')).username).toBe('Ben.Hub_1');
    expect(await fails(setName(b, 'ben.hub_1'))).toBe('23505');
    expect(await one<boolean>(b, 'select public.account_username_available($1)', ['BEN.HUB_1'])).toBe(false);
    expect(await one<boolean>(a, 'select public.account_username_available($1)', ['BEN.HUB_1'])).toBe(true);
    expect(await one<boolean>(b, 'select public.account_username_available($1)', ['admin'])).toBe(false);
    expect(await one<boolean>(b, 'select public.account_username_available($1)', ['free_name'])).toBe(true);
  });

  it('allows a case-only change any time, a new name once per 30 days', async () => {
    const a = await user('account');
    await setName(a, 'carla');
    expect((await setName(a, 'Carla')).username).toBe('Carla');
    expect(await fails(setName(a, 'Carlotta'))).toBe('55000');
    await admin(`update public.account_profiles set username_changed_at = now() - interval '31 days' where user_id = $1`, [a]);
    expect((await setName(a, 'Carlotta')).username).toBe('Carlotta');
    // The old name is free again.
    const b = await user('account');
    expect((await setName(b, 'carla')).username).toBe('carla');
  });

  it('availability checks count as lookups (100 a day)', async () => {
    const a = await user('account');
    await admin(`insert into private.code_lookups (user_id) select $1 from generate_series(1, 100)`, [a]);
    expect(await fails(as(a, 'select public.account_username_available($1)', ['someone']))).toBe('54000');
  });
});

describe('merge tickets', () => {
  it('only a guest can make one; it is stored hashed, works once and expires', async () => {
    const a = await user('account');
    expect(await fails(ticket(a))).toBe('22023');
    const g = await user('guest');
    const secret = await ticket(g);
    expect(secret).toMatch(/^[0-9a-f]{64}$/);
    const stored = await admin<{ hash: string }>(`select hash from private.merge_tickets where guest = $1`, [g]);
    expect(stored[0].hash).not.toContain(secret);
    expect(await fails(merge(a, 'wrong'))).toBe('P0002');
    await merge(a, secret);
    expect(await fails(merge(a, secret))).toBe('P0002');

    const g2 = await user('guest');
    const old = await ticket(g2);
    await admin(`update private.merge_tickets set expires_at = now() - interval '1 second' where guest = $1`, [g2]);
    expect(await fails(merge(a, old))).toBe('P0002');
  });

  it('a new ticket replaces the guest\'s earlier one', async () => {
    const g = await user('guest');
    const a = await user('account');
    const first = await ticket(g);
    const second = await ticket(g);
    expect(await fails(merge(a, first))).toBe('P0002');
    await merge(a, second);
  });

  it('a guest cannot redeem a ticket, and an account is never emptied into another', async () => {
    const g = await user('guest');
    const other = await user('guest');
    expect(await fails(merge(other, await ticket(g)))).toBe('P0003');
    // The guest became an account in place before its ticket was used: nothing moves.
    const g3 = await user('guest');
    const s = await ticket(g3);
    await admin(`update auth.users set is_anonymous = false, email = 'x@example.com' where id = $1`, [g3]);
    const a = await user('account');
    expect(await fails(merge(a, s))).toBe('22023');
  });
});

describe('merging a guest into an existing account', () => {
  it('moves plays, wins and XP without counting a shared game twice', async () => {
    const g = await user('guest');
    const a = await user('account');
    const both = await session(g);
    const guestOnly = await session(g);
    const accountOnly = await session(a);
    await played(g, both);
    await played(a, both);
    await played(g, guestOnly);
    await played(a, accountOnly);
    await admin(`insert into private.wins (session, winner, game_day) values ($1, $2, private.game_day(now()))`, [guestOnly, g]);

    const moved = await merge(a, await ticket(g));
    expect(moved).toMatchObject({ plays: 1, wins: 1, xp: 1 });
    expect(await count(`select count(*) n from private.plays where owner = $1`, [a])).toBe(3);
    expect(await count(`select count(*) n from private.xp_ledger where owner = $1`, [a])).toBe(3);
    expect(await count(`select count(*) n from private.session_seats where account = $1`, [a])).toBe(3);
    expect(await count(`select count(*) n from private.wins where winner = $1`, [a])).toBe(1);
    expect(await count(`select count(*) n from private.game_sessions where host = $1`, [a])).toBe(3);
    for (const t of ['private.plays where owner', 'private.xp_ledger where owner', 'private.session_seats where account', 'private.wins where winner']) {
      expect(await count(`select count(*) n from ${t} = $1`, [g])).toBe(0);
    }
  });

  it('keeps each achievement and season reward once, at the earlier time', async () => {
    const g = await user('guest');
    const a = await user('account');
    await admin(`insert into private.achievement_unlocks (owner, achievement, unlocked_at) values ($1, $3, now() - interval '5 days'), ($2, $3, now())`, [g, a, ACH]);
    await admin(`insert into private.xp_ledger (owner, season, source, kind, xp, game_day) values ($1, null, $3, 'achievement', 50, current_date), ($2, null, $3, 'achievement', 50, current_date)`, [g, a, `ach:${ACH}`]);
    await admin(`insert into public.season_claims (owner, season, level, track, created_at) values ($1, 's1', 0, 'free', now() - interval '2 days'), ($2, 's1', 0, 'free', now()), ($1, 's1', 0, 'premium', now())`, [g, a]);

    await merge(a, await ticket(g));
    const unlocks = await admin<{ old: boolean }>(`select unlocked_at < now() - interval '4 days' old from private.achievement_unlocks where owner = $1`, [a]);
    expect(unlocks).toEqual([{ old: true }]);
    expect(await count(`select count(*) n from private.xp_ledger where owner = $1 and kind = 'achievement'`, [a])).toBe(1);
    const claims = await admin<{ track: string; old: boolean }>(`select track, created_at < now() - interval '1 day' old from public.season_claims where owner = $1 order by track`, [a]);
    expect(claims).toEqual([{ track: 'free', old: true }, { track: 'premium', old: false }]);
  });

  it('moves boards, presets and the backup only when the account has none', async () => {
    const g = await user('guest');
    const a = await user('account');
    await admin(`insert into public.boards (code, owner, name, board) values ('BRDAAA', $1, 'B', '{}')`, [g]);
    await admin(`insert into public.shared_content (code, owner, game, kind, version, name, data) values ('PRSAAA', $1, 'trash', 'preset', 1, 'P', '{}')`, [g]);
    await admin(`insert into public.backups (code_hash, owner, data) values ('guest-hash', $1, '{}'), ('acct-hash', $2, '{}')`, [g, a]);
    await merge(a, await ticket(g));
    expect(await count(`select count(*) n from public.boards where owner = $1`, [a])).toBe(1);
    expect(await count(`select count(*) n from public.shared_content where owner = $1`, [a])).toBe(1);
    // The account's backup stays; the guest's code keeps restoring what it saved.
    expect(await admin(`select code_hash, owner from public.backups where code_hash in ('guest-hash', 'acct-hash') order by 1`)).toEqual([
      { code_hash: 'acct-hash', owner: a },
      { code_hash: 'guest-hash', owner: g },
    ]);

    const g2 = await user('guest');
    const a2 = await user('account');
    await admin(`insert into public.backups (code_hash, owner, data) values ('guest2-hash', $1, '{}')`, [g2]);
    await merge(a2, await ticket(g2));
    expect(await admin(`select owner from public.backups where code_hash = 'guest2-hash'`)).toEqual([{ owner: a2 }]);
  });

  it('an account without a profile takes over the guest\'s profile, friend code and friends', async () => {
    const g = await user('guest');
    const a = await user('account');
    const f = await user('account');
    const hg = await join(g, 'Guesty');
    const hf = await join(f, 'Friend');
    await befriend(g, hg, f, hf);
    await merge(a, await ticket(g));
    const [p] = await admin<{ handle: string; name: string }>(`select handle, name from public.social_profiles where user_id = $1`, [a]);
    expect(p).toEqual({ handle: hg, name: 'Guesty' });
    expect(await count(`select count(*) n from public.social_profiles where user_id = $1`, [g])).toBe(0);
    expect(await count(`select count(*) n from public.friendships where (a = $1 and b = $2) or (a = $2 and b = $1)`, [a, f])).toBe(1);
    // The friend still finds them by the same code.
    expect(await one<string>(f, 'select public.friend_add($1)', [hg])).toBe('friends');
  });

  it('an account with a profile keeps it and gains the guest\'s friends, groups and requests, each once', async () => {
    const g = await user('guest');
    const a = await user('account');
    const both = await user('guest');
    const onlyG = await user('guest');
    const asker = await user('guest');
    const hg = await join(g, 'Guesty');
    const ha = await join(a, 'Acct');
    const hb = await join(both, 'Both');
    const ho = await join(onlyG, 'OnlyG');
    const hk = await join(asker, 'Asker');
    await befriend(g, hg, both, hb);
    await befriend(a, ha, both, hb);
    await befriend(g, hg, onlyG, ho);
    await befriend(g, hg, a, ha);
    await admin(`insert into public.friend_requests (from_user, to_user) values ($1, $2), ($1, $3)`, [asker, g, a]);
    const code = await one<string>(g, `select code from public.group_create('Crew')`);
    await as(a, 'select public.group_join($1)', [code]);

    await merge(a, await ticket(g));
    expect(await admin(`select handle, name from public.social_profiles where user_id = $1`, [a])).toEqual([{ handle: ha, name: 'Acct' }]);
    const friends = await admin<{ other: string }>(`select case when a = $1 then b else a end other from public.friendships where a = $1 or b = $1 order by 1`, [a]);
    expect(friends.map((r) => r.other).sort()).toEqual([both, onlyG].sort());
    expect(await count(`select count(*) n from public.friend_requests where to_user = $1 and from_user = $2`, [a, asker])).toBe(1);
    expect(await count(`select count(*) n from public.friendships where a = $1 or b = $1`, [g])).toBe(0);
    expect(await count(`select count(*) n from public.social_groups where owner = $1`, [a])).toBe(1);
    // Both were members: the account is in the group once.
    expect(await count(`select count(*) n from public.group_members m join public.social_groups s on s.id = m.group_id where s.code = $1`, [code])).toBe(1);
  });

  it('a block from either side wins over a friendship the guest brought along', async () => {
    const g = await user('guest');
    const a = await user('account');
    const x = await user('guest');
    const hg = await join(g, 'Guesty');
    const ha = await join(a, 'Acct');
    const hx = await join(x, 'Exed');
    await befriend(g, hg, x, hx);
    await as(a, 'select public.friend_block($1)', [hx]);
    expect(ha).toBeTruthy();
    await merge(a, await ticket(g));
    expect(await count(`select count(*) n from public.friendships where (a = $1 and b = $2) or (a = $2 and b = $1)`, [a, x])).toBe(0);
    expect(await count(`select count(*) n from public.blocks where blocker = $1 and blocked = $2`, [a, x])).toBe(1);
  });
});

describe('deleting', () => {
  it('delete_my_data clears usernames and tickets as well', async () => {
    const a = await user('account');
    await setName(a, 'goner');
    await as(a, 'select public.delete_my_data()');
    expect(await count(`select count(*) n from public.account_profiles where user_id = $1`, [a])).toBe(0);
    const g = await user('guest');
    await ticket(g);
    await as(g, 'select public.delete_my_data()');
    expect(await count(`select count(*) n from private.merge_tickets where guest = $1`, [g])).toBe(0);
  });

  it('account_delete (service role) needs the typed username, or the email without one', async () => {
    const a = await user('account', 'dora@example.com');
    await setName(a, 'Dora_7');
    const s = await session(a);
    await played(a, s);
    const service = (q: string, p: unknown[]) => db.transaction(async (tx) => {
      await tx.exec('set local role service_role');
      return (await tx.query<{ ok: boolean }>(q, p)).rows[0].ok;
    });
    expect(await service(`select public.account_delete($1, $2) ok`, [a, 'dora'])).toBe(false);
    expect(await service(`select public.account_delete($1, $2) ok`, [a, 'dora@example.com'])).toBe(false);
    expect(await count(`select count(*) n from private.plays where owner = $1`, [a])).toBe(1);
    expect(await service(`select public.account_delete($1, $2) ok`, [a, ' dora_7 '])).toBe(true);
    expect(await count(`select count(*) n from private.plays where owner = $1`, [a])).toBe(0);
    expect(await count(`select count(*) n from public.account_profiles where user_id = $1`, [a])).toBe(0);

    const b = await user('account', 'Eve@Example.com');
    expect(await service(`select public.account_delete($1, $2) ok`, [b, 'eve@example.com'])).toBe(true);
    expect(await service(`select public.account_delete($1, $2) ok`, [randomUUID(), ''])).toBe(false);
  });
});
