import { PGlite } from '@electric-sql/pglite';
import { randomUUID } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { GAMES } from '../../src/games/registry';
import { PROPOSED_ACHIEVEMENTS } from '../../src/progress/proposal/achievementsProposal';
import { GAME_PROFILES, model, RETIRED } from '../../src/progress/proposal/economy';

/*
 * supabase/migrations/20261210000000_verified_sessions.sql on top of every migration, in PGlite set
 * up like Supabase (auth.users, auth.identities, auth.uid() from the token). Season 's1' runs with
 * model A's default rules. PGlite has one connection: "at once" here means one call after another,
 * which proves keys and idempotency; locks under real parallel load are proven by
 * supabase/concurrency/run.sh against a Postgres server.
 */

const A = model('A');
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

/** Verified plays written directly (earlier days): `n` games, `daysAgo` game days back. */
async function seedPlays(who: string, n: number, opts: { daysAgo?: number; game?: string; full?: boolean; perDay?: number } = {}) {
  const perDay = opts.perDay ?? n;
  for (let i = 0; i < n; i++) {
    const back = (opts.daysAgo ?? 20) + Math.floor(i / perDay);
    const [{ id }] = await admin<{ id: string }>(
      `insert into private.game_sessions (host, game, room, opened_at, started_at, finished_at)
       values ($1, $2, false, now() - make_interval(days => $3), now() - make_interval(days => $3), now() - make_interval(days => $3)) returning id`,
      [who, opts.game ?? 'trash', back],
    );
    await admin(
      `insert into private.plays (owner, session, game, room, full_length, solved, game_day, at)
       values ($1, $2, $3, false, $4, false, private.game_day(now()) - $5::int, now() - make_interval(days => $5))`,
      [who, id, opts.game ?? 'trash', opts.full ?? true, back],
    );
  }
}

/** A new account. established: 30 days old, 5 earlier verified games. strong: 30 days, 10 games on 3 days. */
async function account(kind: 'fresh' | 'established' | 'strong' = 'established') {
  const id = randomUUID();
  await admin(`insert into auth.users (id, created_at) values ($1, now() - $2::interval)`, [id, kind === 'fresh' ? '0 days' : '30 days']);
  if (kind === 'established') await seedPlays(id, 5);
  if (kind === 'strong') await seedPlays(id, 10, { perDay: 4 });
  return id;
}
const open = (who: string, game: string, room = false) => one<string>(who, 'select public.session_open($1, $2)', [game, room]);
/** Moves a session's start (and its lobby) into the past, as if the game had been running. */
const ran = (session: string, seconds: number) =>
  db.exec(`
    update private.game_sessions set started_at = started_at - interval '${seconds} seconds', opened_at = opened_at - interval '${seconds} seconds' where id = '${session}';
    update private.session_seats set joined_at = joined_at - interval '${seconds} seconds' where session = '${session}';
  `);
const finish = (who: string, session: string, completed = true, winner: string | null = null, solved = false) =>
  one<number>(who, 'select public.session_finish($1, $2, $3, $4)', [session, completed, winner, solved]);
async function play(who: string, game: string, seconds: number, opts: { solved?: boolean; completed?: boolean } = {}) {
  const s = await open(who, game);
  await ran(s, seconds);
  return finish(who, s, opts.completed ?? true, null, opts.solved ?? false);
}
const rows = (who: string, kind: string) => admin<{ source: string; xp: number }>(`select source, xp from private.xp_ledger where owner = $1 and kind = $2 order by created_at`, [who, kind]);
const progress = async (who: string, season = 's1') => (await admin<{ game_xp: number; achievement_xp: number; bank: number }>(`select * from private.season_progress($1, $2)`, [who, season]))[0];
/** A ledger row in season s1 on the game day `back` days ago (to set up earlier weeks). */
const row = (who: string, kind: 'game' | 'win' | 'achievement', xp: number, back: number, season: string | null = 's1') =>
  admin(
    `insert into private.xp_ledger (owner, season, source, kind, game, xp, game_day)
     values ($1, $2, $3, $4, case when $4 <> 'achievement' then 'trash' end, $5, private.game_day(now()) - $6::int)`,
    [who, kind === 'achievement' ? null : season, `${kind === 'achievement' ? 'ach' : kind}:${randomUUID()}`, kind, xp, back],
  );
const unlocked = async (who: string) => (await admin<{ achievement: string }>(`select achievement from private.achievement_unlocks where owner = $1 order by 1`, [who])).map((r) => r.achievement);
const mine = (who: string) => one<{ unlocked: string[]; linked: boolean; stats: Record<string, number> }>(who, 'select public.achievements_mine()');
async function room(host: string, joiners: string[], game = 'trash', seconds = 900) {
  const s = await open(host, game, true);
  for (const j of joiners) await as(j, 'select public.session_join($1)', [s]);
  await as(host, 'select public.session_begin($1)', [s]);
  await ran(s, seconds);
  return s;
}

const LEVELS = JSON.stringify([
  { xp: 100, free: { item: 'dice-s1' }, premium: { item: 'back-s1' } },
  { xp: 200, free: null, premium: { item: 'table-s1' } },
  { xp: 9000, free: { item: 'crown-s1' }, premium: { item: 'gold-s1' } },
]);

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
    insert into public.seasons (id, name, starts_at, ends_at, levels, published)
    values ('s1', 'Test season', now() - interval '30 days', now() + interval '26 days', '${LEVELS}', true);
    insert into private.season_rules (season) values ('s1');
  `);
}, 60_000);

describe('rules match the approved economy', () => {
  it('has every game with the lengths, windows and categories of the app', async () => {
    const games = await admin<{ id: string; length: string; categories: string[]; floor_s: number; full_s: number; win: string }>(`select * from private.games order by id`);
    expect(games.map((g) => g.id)).toEqual(GAME_PROFILES.map((g) => g.id).sort());
    for (const g of games) {
      const p = GAME_PROFILES.find((x) => x.id === g.id)!;
      expect([g.length, g.floor_s, g.full_s, g.win]).toEqual([p.length, p.floor * 60, p.full * 60, p.win]);
      // Games taken out of the app stay in the server's list until a migration takes them out there.
      const app = GAMES.find((x) => x.id === g.id);
      expect(!app).toBe(RETIRED.includes(g.id));
      if (app) expect(g.categories.sort()).toEqual([...app.categories].sort());
    }
  });

  it('defaults a season to model A', async () => {
    const [r] = await admin<Record<string, number | string>>(`select * from private.season_rules where season = 's1'`);
    expect([r.base_short, r.base_medium, r.base_long, r.base_session]).toEqual([A.base.short, A.base.medium, A.base.long, A.base.session]);
    expect([Number(r.win_bonus), Number(r.solved_bonus), r.repeat_from, Number(r.repeat_factor)]).toEqual([A.winBonus, A.solvedBonus, A.repeat.from, A.repeat.factor]);
    expect([r.daily_cap, r.weekly_limit, r.achievement_weekly]).toEqual([1000, 1800, 600]);
  });

  it('has the 30 achievements (games-10000 added by owner decision) with their rarity, tier and model A XP (none for those that pay no XP)', async () => {
    const list = await admin<{ id: string; rarity: string; xp: number | null; tier: string }>(`select id, rarity, xp, tier from private.achievements order by id`);
    expect(list).toHaveLength(30);
    for (const a of PROPOSED_ACHIEVEMENTS) {
      expect(list.find((x) => x.id === a.id)).toEqual({ id: a.id, rarity: a.rarity, xp: a.noXp ? null : A.achievementXp[a.rarity], tier: a.tier });
    }
  });
});

describe('verified one-phone games', () => {
  it('pays the base for a full game, more for a solved one, once per session', async () => {
    const me = await account();
    expect(await play(me, 'accordion', 600)).toBe(60);
    expect(await play(me, 'accordion', 600, { solved: true })).toBe(75);
    const s = await open(me, 'trash');
    await ran(s, 900);
    expect(await finish(me, s)).toBe(100);
    expect(await finish(me, s)).toBe(0);
    expect((await rows(me, 'game')).filter((r) => r.source === `game:${s}`)).toHaveLength(1);
  });

  it('pays and counts nothing for a rushed or unfinished game', async () => {
    const me = await account('fresh');
    expect(await play(me, 'trash', 30)).toBe(0);
    expect(await play(me, 'spellbound', 2000, { completed: false })).toBe(0);
    expect(await rows(me, 'game')).toEqual([]);
    expect(await admin(`select * from private.plays where owner = $1`, [me])).toEqual([]);
  });

  it('pays part of a game between its minimum and full length', async () => {
    const me = await account();
    // Trash: 5 to 12 minutes; at 8.5 minutes, halfway: 75 %.
    expect(await play(me, 'trash', 510)).toBe(75);
  });

  it('pays half from the 7th finish of the same game on one game day', async () => {
    const me = await account();
    const xp = [];
    for (let i = 0; i < 8; i++) xp.push(await play(me, 'speed', 300));
    expect(xp).toEqual([60, 60, 60, 60, 60, 60, 30, 30]);
  });

  it('refuses the signed-out, unknown games and other people\'s sessions', async () => {
    const [me, other] = [await account(), await account()];
    expect(await fails(as(null, `select public.session_open('trash', false)`))).toBeTruthy();
    expect(await fails(open(me, 'nope'))).toBe('22023');
    const s = await open(other, 'trash');
    await ran(s, 900);
    expect(await finish(me, s)).toBe(0);
    expect(await rows(me, 'game')).toEqual([]);
  });

  it('takes no XP, times or counts from the phone', async () => {
    const me = await account();
    const s = await open(me, 'trash');
    // The old flat path is gone, and finish takes no time or XP of the phone's.
    expect(await fails(as(me, `select public.xp_game('game:1')`))).toBe('42883');
    expect(await fails(as(me, `select public.session_finish($1, true, null, false, now() - interval '1 hour')`, [s]))).toBe('42883');
    expect(await fails(as(me, `select public.session_finish($1, true, null, false, 9999)`, [s]))).toBe('42883');
    // Just opened: the server's clock says it was rushed, whatever the phone thinks.
    expect(await finish(me, s)).toBe(0);
  });

  it('abandons an open session when the account opens another, and ends its other seats', async () => {
    const [me, host] = [await account(), await account()];
    const first = await open(me, 'trash');
    await ran(first, 900);
    await open(me, 'speed');
    expect(await fails(finish(me, first))).toBe('P0002');
    const solo = await open(me, 'spellbound');
    await ran(solo, 2000);
    const lobby = await open(host, 'trash', true);
    await as(me, 'select public.session_join($1)', [lobby]);
    expect(await finish(me, solo)).toBe(0);
  });

  it('has no daily session limit: a 101st session of the day opens (owner decision, 20270101)', async () => {
    const me = await account();
    await admin(`insert into private.game_sessions (host, game, room, started_at, abandoned) select $1, 'speed', false, now(), true from generate_series(1, 100)`, [me]);
    expect(await open(me, 'speed')).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('counts games outside a season for achievements, with no season XP', async () => {
    const me = await account('fresh');
    await admin(`update public.seasons set starts_at = now() + interval '1 day', ends_at = now() + interval '57 days' where id = 's1'`);
    try {
      expect(await one(me, 'select public.season_current()')).toBeNull();
      expect(await play(me, 'trash', 900)).toBe(0);
      expect(await unlocked(me)).toEqual(['first-game']);
      expect(await rows(me, 'game')).toEqual([]);
      expect(await rows(me, 'achievement')).toEqual([{ source: 'ach:first-game', xp: 75 }]);
    } finally {
      await admin(`update public.seasons set starts_at = now() - interval '30 days', ends_at = now() + interval '26 days' where id = 's1'`);
    }
  });

  it('earns season XP only in a season with rules', async () => {
    await admin(`insert into public.seasons (id, name, starts_at, ends_at, levels, published) values ('draft', 'Draft', now() - interval '1 day', now() + interval '50 days', '${LEVELS}', true)`);
    expect((await admin(`select private.current_season() as s`))[0]).toEqual({ s: 's1' });
    await admin(`delete from public.seasons where id = 'draft'`);
  });

  it('pays nothing once the season is over, even for a game started before', async () => {
    const me = await account();
    const s = await open(me, 'spellbound');
    await ran(s, 2000);
    await admin(`update public.seasons set ends_at = now() - interval '1 second' where id = 's1'`);
    try {
      expect(await finish(me, s)).toBe(0);
      expect(await admin(`select game from private.plays where session = $1`, [s])).toEqual([{ game: 'spellbound' }]);
    } finally {
      await admin(`update public.seasons set ends_at = now() + interval '26 days' where id = 's1'`);
    }
  });

  it('starts the game day at 10:00 UTC, the same instant through daylight saving', async () => {
    const day = async (t: string) => (await admin<{ d: string }>(`select private.game_day($1::timestamptz)::text as d`, [t]))[0];
    expect(await day('2026-03-29T09:59:59Z')).toEqual({ d: '2026-03-28' });
    expect(await day('2026-03-29T10:00:00Z')).toEqual({ d: '2026-03-29' });
    expect(await day('2026-10-25T23:30:00+01:00')).toEqual(await day('2026-10-26T09:00:00Z'));
  });
});

describe('pacing: daily cap, weekly limit, achievement bank', () => {
  it('caps game XP at 1,000 a game day', async () => {
    const me = await account();
    for (let i = 0; i < 8; i++) await row(me, 'game', 150, 0);
    expect(await progress(me)).toEqual({ game_xp: 1000, achievement_xp: 0, bank: 0 });
  });

  it('caps a season week at 1,800, weeks starting on the player\'s own first game day', async () => {
    const me = await account();
    // First game 13 days ago: week 1 is days 13..7 ago, week 2 is days 6..0 ago.
    for (const back of [13, 12, 11]) await row(me, 'game', 1000, back);
    expect((await progress(me)).game_xp).toBe(1800);
    for (const back of [6, 5]) await row(me, 'game', 1000, back);
    expect((await progress(me)).game_xp).toBe(3600);
    const late = await account();
    // Another player whose first game was 6 days ago: days 6..0 ago are one week for them.
    for (const back of [6, 5, 0]) await row(late, 'game', 1000, back);
    expect((await progress(late)).game_xp).toBe(1800);
  });

  it('banks achievement XP and releases at most 600 a week, only in weeks with a verified game', async () => {
    const me = await account();
    await row(me, 'achievement', 1500, 20);
    expect(await progress(me)).toEqual({ game_xp: 0, achievement_xp: 0, bank: 1500 });
    // Games in the player's weeks 1 and 3 (days 20 and 6 ago), none in week 2.
    await row(me, 'game', 100, 20);
    await row(me, 'game', 100, 6);
    expect(await progress(me)).toEqual({ game_xp: 200, achievement_xp: 1200, bank: 300 });
  });

  it('counts released achievement XP first inside the weekly limit', async () => {
    const me = await account();
    await row(me, 'achievement', 5000, 2);
    for (const back of [2, 1, 0]) await row(me, 'game', 1000, back);
    expect(await progress(me)).toEqual({ game_xp: 1200, achievement_xp: 600, bank: 4400 });
  });

  it('releases an achievement only from the week it was unlocked in', async () => {
    const me = await account();
    await row(me, 'game', 100, 10);
    await row(me, 'achievement', 500, 1);
    expect(await progress(me)).toMatchObject({ achievement_xp: 0, bank: 500 });
    await row(me, 'game', 100, 1);
    expect(await progress(me)).toMatchObject({ achievement_xp: 500, bank: 0 });
  });

  it('carries the bank into the next season in full, released once, under the same limits', async () => {
    const me = await account();
    await db.exec(`
      insert into public.seasons (id, name, starts_at, ends_at, levels, published) values ('s0', 'Last season', now() - interval '100 days', now() - interval '44 days', '${LEVELS}', true)
      on conflict do nothing;
      insert into private.season_rules (season) values ('s0') on conflict do nothing;`);
    await row(me, 'achievement', 2000, 90);
    await row(me, 'game', 100, 90, 's0');
    // s0: one week with a game, 600 released; 1,400 left at its end.
    expect(await progress(me, 's0')).toEqual({ game_xp: 100, achievement_xp: 600, bank: 1400 });
    expect(await progress(me, 's1')).toEqual({ game_xp: 0, achievement_xp: 0, bank: 1400 });
    // s1: two weeks with games, 600 each; never more, never twice.
    await row(me, 'game', 100, 10);
    await row(me, 'game', 100, 0);
    const after = await progress(me, 's1');
    expect(after).toEqual({ game_xp: 200, achievement_xp: 1200, bank: 200 });
    expect(await progress(me, 's1')).toEqual(after);
    expect(await progress(me, 's0')).toMatchObject({ achievement_xp: 600 });
  });

  it('shows the player only capped XP, and the bank', async () => {
    const me = await account();
    await row(me, 'achievement', 700, 0);
    await row(me, 'game', 900, 0);
    await row(me, 'game', 900, 0);
    const s = await one<{ xp: number; bank: number; daily_cap: number }>(me, 'select public.season_current()');
    expect(s).toMatchObject({ xp: 1000 + 600, bank: 100, daily_cap: 1000, weekly_limit: 1800, achievement_weekly: 600 });
  });
});

describe('room games and real participants', () => {
  it('pays the winner a bonus once, when most real participants agree', async () => {
    const [a, b, c, d] = [await account(), await account(), await account(), await account()];
    const s = await room(a, [b, c, d]);
    for (const p of [a, b, c, d]) expect(await finish(p, s, true, b)).toBe(100);
    expect(await rows(b, 'win')).toEqual([{ source: `win:${s}`, xp: 25 }]);
    for (const p of [a, c, d]) expect(await rows(p, 'win')).toEqual([]);
  });

  it('pays no win for a crew typed into one phone, fresh accounts, a split vote or a winner who did not play', async () => {
    const host = await account();
    const alone = await room(host, []);
    await finish(host, alone, true, host);
    const [f1, f2, f3] = [await account('fresh'), await account('fresh'), await account('fresh')];
    const fresh = await room(host, [f1, f2, f3]);
    for (const p of [host, f1, f2, f3]) await finish(p, fresh, true, host);
    expect(await rows(host, 'win')).toEqual([]);
    const [a, b, c, d] = [await account(), await account(), await account(), await account()];
    const split = await room(a, [b, c, d]);
    for (const [p, w] of [[a, a], [b, a], [c, c], [d, c]]) await finish(p, split, true, w);
    expect([...(await rows(a, 'win')), ...(await rows(c, 'win'))]).toEqual([]);
    const outsider = await account('fresh');
    const s = await room(a, [b, c, outsider]);
    for (const p of [a, b, c, outsider]) await finish(p, s, true, outsider);
    expect(await rows(outsider, 'win')).toEqual([]);
  });

  it('counts an account once and lets nobody join after the start, or past 16 seats', async () => {
    const [host, b, late] = [await account(), await account(), await account()];
    const s = await open(host, 'trash', true);
    await as(b, 'select public.session_join($1)', [s]);
    await as(b, 'select public.session_join($1)', [s]);
    expect(await admin('select count(*)::int as n from private.session_seats where session = $1', [s])).toEqual([{ n: 2 }]);
    await admin(`insert into private.session_seats (session, account) select $1, gen_random_uuid() from generate_series(1, 14)`, [s]);
    expect(await fails(as(late, 'select public.session_join($1)', [s]))).toBe('54000');
    await as(host, 'select public.session_begin($1)', [s]);
    expect(await fails(as(late, 'select public.session_join($1)', [s]))).toBe('55000');
    expect(await fails(as(b, 'select public.session_begin($1)', [s]))).toBe('P0002');
  });

  it('lets seats that never report block a win only until the room is settled', async () => {
    const [a, b, c, q1, q2, q3] = [await account(), await account(), await account(), await account(), await account(), await account()];
    const s = await room(a, [b, c, q1, q2, q3]);
    for (const p of [a, b, c]) await finish(p, s, true, a);
    expect(await rows(a, 'win')).toEqual([]);
    expect(await fails(as(b, 'select public.session_settle($1)', [s]))).toBe('55000');
    expect(await fails(as(randomUUID(), 'select public.session_settle($1)', [s]))).toBe('P0002');
    await db.exec(`
      update private.game_sessions set opened_at = opened_at - interval '31 minutes', started_at = started_at - interval '31 minutes',
        finished_at = finished_at - interval '31 minutes' where id = '${s}';
      update private.session_seats set joined_at = joined_at - interval '31 minutes', finished_at = finished_at - interval '31 minutes' where session = '${s}';
    `);
    await as(b, 'select public.session_settle($1)', [s]);
    await as(c, 'select public.session_settle($1)', [s]);
    expect(await rows(a, 'win')).toEqual([{ source: `win:${s}`, xp: 25 }]);
  });

  it('pays no win and counts nobody in a room finished faster than the game can be played', async () => {
    const [a, b, c] = [await account(), await account(), await account()];
    const s = await room(a, [b, c], 'trash', 10);
    for (const p of [a, b, c]) expect(await finish(p, s, true, a)).toBe(0);
    expect(await admin(`select * from private.plays where session = $1`, [s])).toEqual([]);
    expect(await admin(`select * from private.wins where session = $1`, [s])).toEqual([]);
  });
});

describe('achievements, decided on the server', () => {
  it('unlocks from verified games only, pays once, and answers repeated requests the same', async () => {
    const me = await account('fresh');
    expect((await mine(me)).unlocked).toEqual([]);
    await play(me, 'trash', 900);
    const first = await mine(me);
    expect(first.unlocked).toEqual(['first-game']);
    expect(await mine(me)).toEqual(first);
    expect(await rows(me, 'achievement')).toEqual([{ source: 'ach:first-game', xp: 75 }]);
  });

  it('cannot be unlocked by the phone', async () => {
    const me = await account();
    for (const t of ['games', 'season_rules', 'achievements', 'game_sessions', 'session_seats', 'plays', 'wins', 'xp_ledger', 'achievement_unlocks']) {
      expect(await fails(as(me, `select * from private.${t}`))).toBeTruthy();
    }
    expect(await fails(as(me, `select private.achievement_award($1, 'big-crew')`, [me]))).toBeTruthy();
    expect(await fails(as(me, `select private.evaluate_achievements($1)`, [me]))).toBeTruthy();
    expect(await fails(as(me, `select public.achievements_mine('big-crew')`))).toBe('42883');
  });

  it('counts every verified game with no daily limit (owner decision, 20270105), and the solo conditions from plays', async () => {
    const me = await account('fresh');
    await seedPlays(me, 20, { daysAgo: 3 });
    expect((await mine(me)).stats).toMatchObject({ games: 20, days: 1, best_day: 20, tried: 1 });
    expect(await unlocked(me)).toEqual(['first-game', 'games-10', 'night-3']);
    for (const [i, game] of ['speed', 'palace', 'maexchen', 'pub-quiz'].entries()) await seedPlays(me, 1, { daysAgo: 4 + i, game });
    for (let i = 0; i < 5; i++) await seedPlays(me, 1, { daysAgo: 10 + i, game: 'vierer', full: i > 0 });
    const s = await mine(me);
    expect(s.stats).toMatchObject({ tried: 6, long: 5, days: 10 });
    expect(s.unlocked).toEqual(expect.arrayContaining(['tried-5', 'categories-3', 'long-5', 'nights-10']));
    expect(s.unlocked).not.toContain('solved-1');
    await play(me, 'accordion', 600, { solved: true });
    expect(await unlocked(me)).toContain('solved-1');
  });

  it('counts calendar weeks in a row with 3 games each', async () => {
    const me = await account('fresh');
    for (let w = 0; w < 4; w++) await seedPlays(me, 3, { daysAgo: 7 * w + 1 });
    const s = await mine(me);
    expect(s.stats.weeks).toBeGreaterThanOrEqual(3);
  });

  it('needs other real accounts for room achievements, established ones for the bigger ones', async () => {
    const [me, b] = [await account(), await account('fresh')];
    const s = await room(me, [b]);
    for (const p of [me, b]) await finish(p, s);
    expect(await unlocked(me)).toContain('room-first');
    expect(await unlocked(b)).toContain('room-first');
    const fresh = [await account('fresh'), await account('fresh'), await account('fresh'), await account('fresh'), await account('fresh')];
    const big = await room(me, fresh);
    for (const p of [me, ...fresh]) await finish(p, big);
    expect(await unlocked(me)).not.toContain('crew-6');
    const real = [await account(), await account(), await account(), await account(), await account()];
    const six = await room(me, real);
    for (const p of [me, ...real]) await finish(p, six, true, me);
    expect(await unlocked(me)).toEqual(expect.arrayContaining(['crew-6', 'win-1']));
  });

  it('counts a friend only after a day of friendship', async () => {
    const [me, friend] = [await account(), await account()];
    for (const [u, h] of [[me, 'AAAAAAA2'], [friend, 'AAAAAAA3']]) {
      await admin(`insert into public.social_profiles (user_id, handle, name, color) values ($1, $2, 'P', '#ffffff')`, [u, h]);
    }
    const [lo, hi] = [me, friend].sort();
    await admin(`insert into public.friendships (a, b, created_at) values ($1, $2, now())`, [lo, hi]);
    const s = await room(me, [friend]);
    for (const p of [me, friend]) await finish(p, s);
    expect(await unlocked(me)).not.toContain('friend-game');
    await admin(`update public.friendships set created_at = now() - interval '2 days' where a = $1 and b = $2`, [lo, hi]);
    expect((await mine(me)).unlocked).toContain('friend-game');
  });

  it('counts at most 3 wins a game day against the same group', async () => {
    const [me, b, c] = [await account(), await account(), await account()];
    for (let i = 0; i < 5; i++) {
      const s = await room(me, [b, c]);
      for (const p of [me, b, c]) await finish(p, s, true, me);
    }
    expect((await mine(me)).stats).toMatchObject({ wins: 5, wins_counted: 3 });
  });

  it('keeps the strong ones locked until the account is linked to Apple or Google', async () => {
    const me = await account('strong');
    const crew = [];
    for (let i = 0; i < 7; i++) crew.push(await account('strong'));
    const s = await room(me, crew, 'spellbound', 1600);
    for (const p of [me, ...crew]) await finish(p, s);
    expect(await unlocked(me)).not.toContain('big-crew');
    await admin(`insert into auth.identities (user_id, provider) values ($1, 'email'), ($1, 'anonymous')`, [me]);
    expect((await mine(me)).unlocked).not.toContain('big-crew');
    await admin(`insert into auth.identities (user_id, provider) values ($1, 'apple')`, [me]);
    const after = await mine(me);
    expect(after.linked).toBe(true);
    expect(after.unlocked).toContain('big-crew');
  });

  it('does not count established accounts for the strong tier', async () => {
    const me = await account('strong');
    await admin(`insert into auth.identities (user_id, provider) values ($1, 'google')`, [me]);
    const crew = [];
    for (let i = 0; i < 7; i++) crew.push(await account('established'));
    const s = await room(me, crew, 'spellbound', 1600);
    for (const p of [me, ...crew]) await finish(p, s);
    expect(await unlocked(me)).not.toContain('big-crew');
  });
});

describe('season rewards', () => {
  const claim = (who: string, level: number, track: string) => one<Record<string, string> | null>(who, 'select public.season_claim($1, $2, $3)', ['s1', level, track]);

  it('Premium owns every item: but never a season item', async () => {
    const me = await account();
    await admin(`select public.set_entitlements($1, '[{"id":"premium","expires_at":null}]')`, [me]);
    const has = async (e: string) => (await admin<{ ok: boolean }>(`select private.has_entitlement($1, $2) as ok`, [me, e]))[0].ok;
    expect(await has('item:quiz-movies')).toBe(true);
    expect(await has('season_pass:s1')).toBe(true);
    expect(await has('season_item:s1:back-s1')).toBe(false);
    // And Premium alone claims nothing: no level reached.
    expect(await fails(claim(me, 0, 'premium'))).toBe('22023');
  });

  it('claims free rewards of reached levels, premium ones only with Premium, retroactively, once', async () => {
    const me = await account();
    await row(me, 'game', 250, 0);
    expect(await claim(me, 0, 'free')).toEqual({ season: 's1', item: 'dice-s1' });
    expect(await claim(me, 1, 'free')).toBeNull();
    expect(await fails(claim(me, 2, 'free'))).toBe('22023');
    expect(await fails(claim(me, 0, 'premium'))).toBe('42501');
    await admin(`select public.set_entitlements($1, '[{"id":"premium","expires_at":null}]')`, [me]);
    // Levels reached before buying: claimable now. Unreached: never.
    expect(await claim(me, 0, 'premium')).toEqual({ season: 's1', item: 'back-s1' });
    expect(await claim(me, 1, 'premium')).toEqual({ season: 's1', item: 'table-s1' });
    expect(await fails(claim(me, 2, 'premium'))).toBe('22023');
    expect(await claim(me, 0, 'premium')).toEqual({ season: 's1', item: 'back-s1' });
    expect(await admin(`select level, track from public.season_claims where owner = $1 order by level, track`, [me])).toEqual([
      { level: 0, track: 'free' },
      { level: 0, track: 'premium' },
      { level: 1, track: 'premium' },
    ]);
    const items = (await one<{ season: string; item: string }[]>(me, 'select public.season_rewards()')).map((r) => `${r.season}:${r.item}`);
    expect(items.sort()).toEqual(['s1:back-s1', 's1:dice-s1', 's1:table-s1']);
  });

  it('counts only server XP for a level: what the caps let through', async () => {
    const me = await account();
    await row(me, 'game', 5000, 0);
    // 1,000 counted (daily cap), not 5,000: level 2 (9,000) stays out of reach.
    expect(await fails(claim(me, 2, 'free'))).toBe('22023');
  });

  it('accepts a season pass for one season, and no premium claims after the season', async () => {
    const [pass, late] = [await account(), await account()];
    for (const u of [pass, late]) await row(u, 'game', 150, 0);
    await admin(`select public.set_entitlements($1, '[{"id":"season_pass:s1","expires_at":null}]')`, [pass]);
    expect(await claim(pass, 0, 'premium')).toEqual({ season: 's1', item: 'back-s1' });
    await admin(`update public.seasons set ends_at = now() - interval '1 second' where id = 's1'`);
    try {
      await admin(`select public.set_entitlements($1, '[{"id":"premium","expires_at":null}]')`, [late]);
      expect(await fails(claim(late, 0, 'premium'))).toBe('55000');
      // What was earned by playing stays claimable.
      expect(await claim(late, 0, 'free')).toEqual({ season: 's1', item: 'dice-s1' });
    } finally {
      await admin(`update public.seasons set ends_at = now() + interval '26 days' where id = 's1'`);
    }
  });
});

describe('data and rollback', () => {
  it('forgets a user\'s sessions, plays, XP, achievements and claims on "Delete my data"', async () => {
    const me = await account();
    await play(me, 'trash', 900);
    await row(me, 'game', 150, 0);
    await claim0(me);
    await as(me, 'select public.delete_my_data()');
    for (const [t, col] of [['xp_ledger', 'owner'], ['plays', 'owner'], ['achievement_unlocks', 'owner'], ['session_seats', 'account'], ['game_sessions', 'host']]) {
      expect(await admin(`select 1 from private.${t} where ${col} = $1`, [me])).toEqual([]);
    }
    expect(await admin(`select 1 from public.season_claims where owner = $1`, [me])).toEqual([]);
  });

  it('rolls back to the flat path and forward again', async () => {
    const down = readFileSync(new URL('../rollbacks/20261210000000_verified_sessions_down.sql', import.meta.url), 'utf8');
    const up = readFileSync(new URL('../migrations/20261210000000_verified_sessions.sql', import.meta.url), 'utf8');
    await db.exec(`delete from public.season_claims; delete from private.season_rules;`);
    await db.exec(down);
    expect(await admin(`select count(*)::int as n from pg_proc where proname in ('xp_game', 'session_open')`)).toEqual([{ n: 1 }]);
    expect(await admin(`select count(*)::int as n from pg_tables where schemaname = 'private' and tablename in ('plays', 'xp_ledger')`)).toEqual([{ n: 0 }]);
    await db.exec(up);
    expect(await admin(`select count(*)::int as n from private.achievements`)).toEqual([{ n: 26 }]);
  }, 120_000);
});

async function claim0(who: string) {
  await one(who, 'select public.season_claim($1, $2, $3)', ['s1', 0, 'free']);
}
