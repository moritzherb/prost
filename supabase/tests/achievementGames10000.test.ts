import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { database, helpers, migration, MIGRATIONS, rollback } from './pg';

/* supabase/migrations/20270106000000_games_10000.sql: games-10000, 500 XP, legendary. */

const FILE = '20270106000000_games_10000.sql';
let db: PGlite;
let h: ReturnType<typeof helpers>;

type Mine = { unlocked: string[]; rewards: Record<string, { xp: number | null; coins: number | null }>; stats: { games: number } };
const mine = (who: string) => h.one<Mine>(who, 'select public.achievements_mine()');
const xp = (who: string, source: string) => h.admin<{ xp: number }>(`select xp from private.xp_ledger where owner = $1 and source = $2`, [who, source]).then((r) => r.map((x) => x.xp));

/** `n` verified games of `game` finished at `at`, written straight into the tables. */
const games = (who: string, game: string, n: number, at: string) =>
  h.admin(
    `with s as (insert into private.game_sessions (host, game, room, opened_at, started_at, finished_at)
       select $1, $2, false, $4::timestamptz, $4::timestamptz, $4::timestamptz from generate_series(1, $3) returning id, started_at)
     insert into private.plays (owner, session, game, room, full_length, solved, game_day, at)
     select $1, id, $2, false, true, false, private.game_day(started_at), started_at from s`,
    [who, game, n, at],
  );

beforeAll(async () => {
  db = await database();
  h = helpers(db);
});
afterAll(() => db.close());

describe('games-10000', () => {
  it('is legendary and worth 500 XP, like games-500 and games-1000', async () => {
    expect(await h.admin(`select id, rarity, xp, coins, tier, provisional from private.achievements where id in ('games-1000', 'games-10000') order by id`)).toEqual([
      { id: 'games-1000', rarity: 'legendary', xp: 500, coins: null, tier: 'solo', provisional: false },
      { id: 'games-10000', rarity: 'legendary', xp: 500, coins: null, tier: 'solo', provisional: false },
    ]);
  });

  it('unlocks at 10,000 verified games, not one before, and gives its 500 XP once', async () => {
    const me = await h.user();
    await games(me, 'trash', 9999, '2026-11-02T12:00:00Z');
    let m = await mine(me);
    expect(m.stats.games).toBe(9999);
    expect(m.unlocked).toEqual(expect.arrayContaining(['games-100', 'games-500', 'games-1000']));
    expect(m.unlocked).not.toContain('games-10000');
    expect(await xp(me, 'ach:games-10000')).toEqual([]);
    await games(me, 'party', 1, '2026-11-03T12:00:00Z');
    m = await mine(me);
    expect(m.unlocked).toContain('games-10000');
    expect(m.rewards['games-10000']).toEqual({ xp: 500, coins: null });
    expect(await xp(me, 'ach:games-10000')).toEqual([500]);
    await games(me, 'party', 5, '2026-11-04T12:00:00Z');
    await mine(me);
    expect(await xp(me, 'ach:games-10000')).toEqual([500]);
  }, 60_000);

  it('rolls back, keeping what was earned, and applies again', async () => {
    const fresh = await database();
    const fh = helpers(fresh);
    const fns = ['private.evaluate_achievements'];
    const now = await fh.defs(fns);
    for (const m of MIGRATIONS.filter((m) => m > FILE).reverse()) await fresh.exec(rollback(m));
    const after = await fh.defs(fns);
    await fresh.exec(rollback(FILE));
    const before = await database('20270106');
    expect(await fh.defs(fns)).toBe(await helpers(before).defs(fns));
    await before.close();
    expect(await fh.admin(`select id from private.achievements where id = 'games-10000'`)).toEqual([]);
    await fresh.exec(migration(FILE));
    expect(await fh.defs(fns)).toBe(after);
    for (const m of MIGRATIONS.filter((m) => m > FILE)) await fresh.exec(migration(m));
    expect(await fh.defs(fns)).toBe(now);
    await fresh.close();
  }, 120_000);

  it('keeps the row and the XP on a rollback once someone has unlocked it', async () => {
    const me = await h.user();
    await games(me, 'trash', 10000, '2026-11-05T12:00:00Z');
    expect((await mine(me)).unlocked).toContain('games-10000');
    for (const m of MIGRATIONS.filter((m) => m >= FILE).reverse()) await db.exec(rollback(m));
    expect(await h.admin(`select id from private.achievements where id = 'games-10000'`)).toEqual([{ id: 'games-10000' }]);
    expect(await xp(me, 'ach:games-10000')).toEqual([500]);
    for (const m of MIGRATIONS.filter((m) => m >= FILE)) await db.exec(migration(m));
    expect((await mine(me)).unlocked).toContain('games-10000');
    expect(await xp(me, 'ach:games-10000')).toEqual([500]);
  }, 60_000);
});
