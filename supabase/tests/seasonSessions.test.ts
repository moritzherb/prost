import { PGlite } from '@electric-sql/pglite';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';

/*
 * The verified-sessions PROPOSAL (supabase/proposals/season_sessions.sql) on top of every migration,
 * in PGlite set up like Supabase. The season's numbers are model A's (src/progress/proposal/economy.ts);
 * none of this is live. PGlite has one connection: "parallel" calls below run one after another, so
 * they prove idempotency (unique keys, repeat calls), not lock behavior under real concurrency.
 */

const sql = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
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
const admin = (query: string, params: unknown[] = []) => db.query(query, params);

/** A new account; a veteran is 30 days old with 5 earlier verified games. */
async function account(veteran = true) {
  const id = randomUUID();
  await admin(`insert into auth.users (id, created_at) values ($1, now() - $2::interval)`, [id, veteran ? '30 days' : '0 days']);
  if (veteran) {
    for (let i = 0; i < 5; i++) {
      await admin(
        `insert into private.xp_ledger (owner, season, source, kind, game, xp, game_day, created_at)
         values ($1, 's1', $2, 'game', 'trash', 0, current_date - 20, now() - interval '20 days')`,
        [id, `game:seed-${i}-${id.slice(0, 8)}`],
      );
    }
  }
  return id;
}
const open = (who: string, game: string, room = false) => one<string>(who, 'select public.session_open($1, $2)', [game, room]);
/** Moves a session's start (and its lobby) into the past, as if the game had been running. */
const ran = (session: string, seconds: number) =>
  db.exec(`
    update private.game_sessions set started_at = started_at - interval '${seconds} seconds',
      opened_at = opened_at - interval '${seconds} seconds' where id = '${session}';
    update private.session_seats set joined_at = joined_at - interval '${seconds} seconds' where session = '${session}';
  `);
const finish = (who: string, session: string, completed = true, winner: string | null = null, solved = false) =>
  one<number>(who, 'select public.session_finish($1, $2, $3, $4)', [session, completed, winner, solved]);
const ledger = async (who: string, kind?: string) =>
  (await admin(`select source, kind, xp from private.xp_ledger where owner = $1 and game_day >= current_date - 1 ${kind ? `and kind = '${kind}'` : ''} order by created_at`, [who])).rows as { source: string; kind: string; xp: number }[];
const xpOf = (who: string) => one<number>(who, 'select public.season_xp()');
const progress = async (who: string) => (await admin(`select * from private.season_progress($1, 's1')`, [who])).rows[0];
/** A ledger row on the season's nth game day (written directly, to set up earlier days). */
const row = (who: string, kind: string, source: string, xp: number, day: number) =>
  admin(
    `insert into private.xp_ledger (owner, season, source, kind, game, xp, game_day)
     select $1, 's1', $2, $3, case when $3 = 'game' then 'trash' end, $4, private.game_day(starts_at) + $5::int from public.seasons where id = 's1'`,
    [who, source, kind, xp, day],
  );
async function play(who: string, game: string, seconds: number, opts: { solved?: boolean; completed?: boolean } = {}) {
  const s = await open(who, game);
  await ran(s, seconds);
  return finish(who, s, opts.completed ?? true, null, opts.solved ?? false);
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
    create schema auth;
    create table auth.users (id uuid primary key, created_at timestamptz not null default now());
    create function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema auth to anon, authenticated, service_role;
    grant execute on function auth.uid() to anon, authenticated, service_role;
    grant usage on schema public to anon, authenticated, service_role;
    alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
    alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
  `);
  for (const m of ['20261103000000_init.sql', '20261201000000_premium.sql', '20261202000000_party_premium.sql', '20261203000000_sync_rate_limit.sql', '20261208000000_social.sql', '20261208000100_backup_sync.sql', '20261208000200_progress.sql', '20261209000000_hub_hardening.sql']) {
    await db.exec(sql(`migrations/${m}`));
  }
  await db.exec(sql('proposals/season_sessions.sql'));
  // Test values only: model A, games from economy.ts (seconds).
  await db.exec(`
    insert into public.seasons (id, name, starts_at, ends_at, xp_per_game, levels)
    values ('s1', 'Test season', now() - interval '30 days', now() + interval '26 days', 100, '[{"xp": 150, "free": null, "premium": null}]');
    insert into private.season_rules (season, daily_cap, weekly_limit, achievement_weekly, repeat_from, repeat_factor, win_bonus)
    values ('s1', 1000, 1800, 600, 7, 0.5, 0.25);
    insert into private.season_games (season, game, base, floor_s, full_s, win) values
      ('s1', 'speed', 60, 120, 240, 'room'), ('s1', 'accordion', 60, 120, 300, 'solved'),
      ('s1', 'trash', 100, 300, 720, 'room'), ('s1', 'spellbound', 150, 600, 1500, 'room'),
      ('s1', 'pub-quiz', 150, 480, 900, 'none');
    insert into private.achievements (id, xp) values ('first-game', 75), ('tried-15', 200), ('big-crew', 500);
  `);
}, 60_000);

describe('one-phone games', () => {
  it('pays the base for a full game, more for a solved puzzle, once per session', async () => {
    const me = await account();
    expect(await play(me, 'accordion', 600)).toBe(60);
    expect(await play(me, 'accordion', 600, { solved: true })).toBe(75);
    const s = await open(me, 'trash');
    await ran(s, 900);
    expect(await finish(me, s)).toBe(100);
    expect(await finish(me, s)).toBe(0);
    expect((await ledger(me, 'game')).filter((r) => r.source === `game:${s}`)).toHaveLength(1);
  });

  it('pays nothing for a rushed or abandoned game, and does not count it', async () => {
    const me = await account(false);
    expect(await play(me, 'trash', 30)).toBe(0);
    expect(await play(me, 'spellbound', 2000, { completed: false })).toBe(0);
    expect(await ledger(me)).toEqual([]);
  });

  it('pays part of a game between its floor and full length', async () => {
    const me = await account();
    expect(await play(me, 'speed', 180)).toBe(45);
  });

  it('halves the same game from its 7th time on a game day', async () => {
    const me = await account();
    const xp: number[] = [];
    for (let i = 0; i < 8; i++) xp.push(await play(me, 'accordion', 600));
    expect(xp).toEqual([60, 60, 60, 60, 60, 60, 30, 30]);
  });

  it('counts game XP up to the daily cap', async () => {
    const me = await account();
    for (let i = 0; i < 8; i++) expect(await play(me, i % 2 ? 'pub-quiz' : 'spellbound', 2000)).toBe(150);
    // 1,200 earned, 1,000 counted: the cap is applied when reading, so parallel writes can't pass it.
    expect((await ledger(me)).reduce((a, r) => a + r.xp, 0)).toBe(1200);
    expect(await xpOf(me)).toBe(1000);
  });

  it('counts at most the weekly limit, achievements first', async () => {
    const me = await account();
    // Three full game days in one earlier season week: 3,000 earned, 1,800 counted.
    for (const d of [7, 8, 9]) await row(me, 'game', `game:w-${d}`, 1000, d);
    expect(await xpOf(me)).toBe(1800);
    // A Legendary unlocked that week takes its share first; the week stays at the limit.
    await row(me, 'achievement', 'ach:big-crew', 500, 8);
    expect(await progress(me)).toEqual({ game_xp: 1300, achievement_xp: 500, bank: 0 });
  });

  it('releases at most the weekly achievement amount, and only in weeks with a game', async () => {
    const me = await account(false);
    await row(me, 'achievement', 'ach:big-crew', 500, 3);
    await row(me, 'achievement', 'ach:tried-15', 200, 3);
    await row(me, 'achievement', 'ach:first-game', 75, 3);
    // No game yet: everything waits in the bank.
    expect(await progress(me)).toEqual({ game_xp: 0, achievement_xp: 0, bank: 775 });
    await row(me, 'game', 'game:a', 100, 3);
    expect(await progress(me)).toEqual({ game_xp: 100, achievement_xp: 600, bank: 175 });
    await row(me, 'game', 'game:b', 100, 10);
    expect(await progress(me)).toEqual({ game_xp: 200, achievement_xp: 775, bank: 0 });
  });

  it('pays once when the same report arrives twice at the same time', async () => {
    const me = await account();
    const s = await open(me, 'spellbound');
    await ran(s, 2000);
    const both = await Promise.all([finish(me, s), finish(me, s)]);
    expect(both.sort()).toEqual([0, 150]);
    expect(await ledger(me)).toHaveLength(1);
  });

  it('ignores a report from a phone that is not seated', async () => {
    const [me, other] = [await account(), await account()];
    const s = await open(me, 'trash');
    await ran(s, 900);
    expect(await finish(other, s)).toBe(0);
    expect(await ledger(other)).toEqual([]);
  });

  it('never lets one account play two sessions at once', async () => {
    const [me, host] = [await account(), await account()];
    const solo = await open(me, 'spellbound');
    await ran(solo, 2000);
    const lobby = await open(host, 'trash', true);
    await as(me, 'select public.session_join($1)', [lobby]);
    // Joining the room ended the solo game: its report earns nothing.
    expect(await finish(me, solo)).toBe(0);
    expect(await ledger(me)).toEqual([]);
  });

  it('refuses a script opening sessions all day', async () => {
    const me = await account();
    await admin(`insert into private.game_sessions (host, season, game, room, started_at, abandoned) select $1, 's1', 'speed', false, now(), true from generate_series(1, 100)`, [me]);
    expect(await fails(open(me, 'speed'))).toBe('54000');
  });

  it('abandons an open session when the same account opens another', async () => {
    const me = await account();
    const first = await open(me, 'trash');
    await ran(first, 900);
    await open(me, 'speed');
    expect(await fails(finish(me, first))).toBe('P0002');
  });
});

describe('room games and real participants', () => {
  async function room(host: string, joiners: string[], game = 'trash') {
    const s = await open(host, game, true);
    for (const j of joiners) await as(j, 'select public.session_join($1)', [s]);
    await as(host, 'select public.session_begin($1)', [s]);
    await ran(s, 900);
    return s;
  }

  it('pays the winner a bonus once, when most real participants agree', async () => {
    const [a, b, c, d] = [await account(), await account(), await account(), await account()];
    const s = await room(a, [b, c, d]);
    for (const p of [a, b, c, d]) expect(await finish(p, s, true, b)).toBe(100);
    expect(await ledger(b, 'win')).toEqual([{ source: `win:${s}`, kind: 'win', xp: 25 }]);
    for (const p of [a, c, d]) expect(await ledger(p, 'win')).toEqual([]);
  });

  it('pays no win for a crew typed into one phone', async () => {
    const host = await account();
    const s = await room(host, []);
    await finish(host, s, true, host);
    expect(await ledger(host, 'win')).toEqual([]);
  });

  it('pays no win when the others are fresh accounts', async () => {
    const [host, f1, f2, f3] = [await account(), await account(false), await account(false), await account(false)];
    const s = await room(host, [f1, f2, f3]);
    for (const p of [host, f1, f2, f3]) await finish(p, s, true, host);
    expect(await ledger(host, 'win')).toEqual([]);
  });

  it('pays no win without a majority, or for a winner who is not a real participant', async () => {
    const [a, b, c, d, fresh] = [await account(), await account(), await account(), await account(), await account(false)];
    const split = await room(a, [b, c, d]);
    await finish(a, split, true, a);
    await finish(b, split, true, a);
    await finish(c, split, true, c);
    await finish(d, split, true, c);
    expect([...(await ledger(a, 'win')), ...(await ledger(c, 'win'))]).toEqual([]);

    const s = await room(a, [b, c, fresh]);
    for (const p of [a, b, c, fresh]) await finish(p, s, true, fresh);
    expect(await ledger(fresh, 'win')).toEqual([]);
  });

  it('counts an account once and lets nobody join after the start', async () => {
    const [host, b, late] = [await account(), await account(), await account()];
    const s = await open(host, 'trash', true);
    await as(b, 'select public.session_join($1)', [s]);
    await as(b, 'select public.session_join($1)', [s]);
    expect((await admin('select count(*)::int as n from private.session_seats where session = $1', [s])).rows).toEqual([{ n: 2 }]);
    await as(host, 'select public.session_begin($1)', [s]);
    expect(await fails(as(late, 'select public.session_join($1)', [s]))).toBe('55000');
    expect(await fails(as(b, 'select public.session_begin($1)', [s]))).toBe('P0002');
  });

  it('lets seats that never report block a win only until the room is settled', async () => {
    const [a, b, c, q1, q2, q3] = [await account(), await account(), await account(), await account(), await account(), await account()];
    const s = await room(a, [b, c, q1, q2, q3]);
    for (const p of [a, b, c]) await finish(p, s, true, a);
    // 3 of 6 established accounts: not more than half.
    expect(await ledger(a, 'win')).toEqual([]);
    expect(await fails(as(b, 'select public.session_settle($1)', [s]))).toBe('55000');
    expect(await fails(as(randomUUID(), 'select public.session_settle($1)', [s]))).toBe('P0002');
    // 31 minutes later (the whole session moved back in time).
    await db.exec(`
      update private.game_sessions set opened_at = opened_at - interval '31 minutes', started_at = started_at - interval '31 minutes',
        finished_at = finished_at - interval '31 minutes' where id = '${s}';
      update private.session_seats set joined_at = joined_at - interval '31 minutes', finished_at = finished_at - interval '31 minutes' where session = '${s}';
    `);
    await as(b, 'select public.session_settle($1)', [s]);
    expect(await ledger(a, 'win')).toEqual([{ source: `win:${s}`, kind: 'win', xp: 25 }]);
    await as(c, 'select public.session_settle($1)', [s]);
    expect(await ledger(a, 'win')).toHaveLength(1);
  });

  it('pays no win for a room finished faster than the game can be played', async () => {
    const [a, b, c] = [await account(), await account(), await account()];
    const s = await open(a, 'trash', true);
    for (const j of [b, c]) await as(j, 'select public.session_join($1)', [s]);
    await as(a, 'select public.session_begin($1)', [s]);
    for (const p of [a, b, c]) expect(await finish(p, s, true, a)).toBe(0);
    expect(await ledger(a)).toEqual([]);
  });
});

describe('achievements', () => {
  it('pays each achievement once per account, even when awarded twice at once', async () => {
    const me = await account();
    const award = () => admin(`select private.achievement_award($1, 'big-crew') as ok`, [me]).then((r) => (r.rows[0] as { ok: boolean }).ok);
    expect((await Promise.all([award(), award()])).sort()).toEqual([false, true]);
    expect(await award()).toBe(false);
    expect(await ledger(me, 'achievement')).toEqual([{ source: 'ach:big-crew', kind: 'achievement', xp: 500 }]);
  });

  it('puts awarded achievement XP in the bank until a game is played', async () => {
    const me = await account();
    await admin(`select private.achievement_award($1, 'big-crew'), private.achievement_award($1, 'tried-15')`, [me]);
    expect(await xpOf(me)).toBe(0);
    await play(me, 'trash', 900);
    expect(await xpOf(me)).toBe(100 + 600);
  });

  it('carries unreleased achievement XP into the next season, once, and never while a season runs', async () => {
    const me = await account();
    await db.exec(`
      insert into public.seasons (id, name, starts_at, ends_at, xp_per_game, levels)
      values ('s0', 'Last season', now() - interval '100 days', now() - interval '44 days', 100, '[{"xp": 150, "free": null, "premium": null}]');
      insert into private.season_rules (season, daily_cap, weekly_limit, achievement_weekly, repeat_from, repeat_factor, win_bonus)
      values ('s0', 1000, 1800, 600, 7, 0.5, 0.25);`);
    const day = (await admin(`select (private.game_day(now() - interval '99 days') - current_date)::int as d`)).rows[0] as { d: number };
    for (const [source, kind, xp] of [['ach:people-25', 'achievement', 1000], ['game:old', 'game', 100]]) {
      await admin(`insert into private.xp_ledger (owner, season, source, kind, xp, game_day) values ($1, 's0', $2, $3, $4, current_date + $5::int)`, [me, source, kind, xp, day.d]);
    }
    expect(await fails(admin(`select private.carry_over('s1', 's0')`))).toBe('55000');
    expect((await admin(`select private.carry_over('s0', 's1') as n`)).rows).toEqual([{ n: 1 }]);
    expect((await admin(`select private.carry_over('s0', 's1') as n`)).rows).toEqual([{ n: 0 }]);
    expect((await admin(`select source, xp from private.xp_ledger where owner = $1 and season = 's1' and kind = 'achievement'`, [me])).rows).toEqual([{ source: 'carry:s0', xp: 400 }]);
    // In the new season it is released like any achievement XP: in weeks with a game, 600 a week at most.
    expect(await progress(me)).toMatchObject({ achievement_xp: 400, bank: 0 });
  });
});

describe('season rewards', () => {
  it('the server gives Premium every item: (today\'s leak) but no season_item:', async () => {
    const me = await account();
    await admin(`select public.set_entitlements($1, '[{"id":"premium","expires_at":null}]')`, [me]);
    const has = async (e: string) => ((await admin(`select private.has_entitlement($1, $2) as ok`, [me, e])).rows[0] as { ok: boolean }).ok;
    expect(await has('item:season-card-back')).toBe(true);
    expect(await has('season_pass:s1')).toBe(true);
    expect(await has('season_item:s1:card-back')).toBe(false);
  });
});

describe('integrity', () => {
  it('keeps the tables and the award function away from phones', async () => {
    const me = await account();
    for (const t of ['season_rules', 'season_games', 'achievements', 'game_sessions', 'session_seats', 'xp_ledger', 'achievement_unlocks']) {
      expect(await fails(as(me, `select * from private.${t}`))).toBeTruthy();
    }
    expect(await fails(as(me, `select private.achievement_award($1, 'big-crew')`, [me]))).toBeTruthy();
    expect(await fails(as(me, `select private.grant_capped($1, 's1', 'game:x', 'game', 'trash', 999)`, [me]))).toBeTruthy();
    expect(await fails(as(null, `select public.session_open('trash', false)`))).toBeTruthy();
    expect(await fails(as(me, `select public.session_open('nope', false)`))).toBe('22023');
  });

  it('starts the game day at 10:00 UTC, the same instant through daylight saving', async () => {
    const day = async (t: string) => (await admin(`select private.game_day($1::timestamptz)::text as d`, [t])).rows[0] as { d: string };
    expect(await day('2026-03-29T09:59:59Z')).toEqual({ d: '2026-03-28' });
    expect(await day('2026-03-29T10:00:00Z')).toEqual({ d: '2026-03-29' });
    expect(await day('2026-10-25T23:30:00+01:00')).toEqual(await day('2026-10-26T09:00:00Z'));
  });

  it('pays nothing once the season is over, even for a game started before', async () => {
    const me = await account();
    const s = await open(me, 'spellbound');
    await ran(s, 2000);
    await admin(`update public.seasons set ends_at = now() - interval '1 second' where id = 's1'`);
    try {
      expect(await finish(me, s)).toBe(0);
      expect(await open(me, 'trash')).toBeNull();
      expect(await one<number | null>(me, 'select public.season_xp()')).toBeNull();
    } finally {
      await admin(`update public.seasons set ends_at = now() + interval '26 days' where id = 's1'`);
    }
  });
});
