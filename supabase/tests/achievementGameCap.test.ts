import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { database, helpers, migration, MIGRATIONS, rollback } from './pg';

/* supabase/migrations/20270104000000_achievement_game_cap.sql: 15 games per game per UTC day count toward game-count achievements. */

const FILE = '20270104000000_achievement_game_cap.sql';
let db: PGlite;
let h: ReturnType<typeof helpers>;

type Mine = { unlocked: string[]; stats: { games: number; days: number; best_day: number } };
const mine = (who: string) => h.one<Mine>(who, 'select public.achievements_mine()');

/** `n` verified games of `game` finished at `at` (a UTC timestamp), written straight into the tables. */
const games = (who: string, game: string, n: number, at: string) =>
  h.admin(
    `with s as (insert into private.game_sessions (host, game, room, opened_at, started_at, finished_at)
       select $1, $2, false, $4::timestamptz, $4::timestamptz, $4::timestamptz from generate_series(1, $3) returning id, started_at)
     insert into private.plays (owner, session, game, room, full_length, solved, game_day, at)
     select $1, id, $2, false, true, false, private.game_day(started_at), started_at from s`,
    [who, game, n, at],
  );

/** One real game through the session functions, as the app plays it. */
async function play(who: string) {
  const s = await h.one<string>(who, 'select public.session_open($1, false)', ['trash']);
  await db.exec(`
    update private.game_sessions set started_at = started_at - interval '1800 seconds', opened_at = opened_at - interval '1800 seconds' where id = '${s}';
    update private.session_seats set joined_at = joined_at - interval '1800 seconds' where session = '${s}';
  `);
  await h.one<number>(who, 'select public.session_finish($1, $2)', [s, true]);
}

beforeAll(async () => {
  db = await database('20270105');
  h = helpers(db);
});
afterAll(() => db.close());

describe('achievement game counts: 15 per game per UTC day', () => {
  it('counts the first 15 of each game on a UTC day, so other games still count', async () => {
    const me = await h.user();
    await games(me, 'trash', 40, '2026-11-02T12:00:00Z');
    await games(me, 'spellbound', 7, '2026-11-02T13:00:00Z');
    await games(me, 'party', 20, '2026-11-02T14:00:00Z');
    expect((await mine(me)).stats.games).toBe(15 + 7 + 15);
  });

  it('starts each game again at 00:00 UTC, not at the 10:00 UTC game day', async () => {
    const a = await h.user();
    // One UTC day, two game days: 15 count.
    await games(a, 'trash', 10, '2026-11-03T08:00:00Z');
    await games(a, 'trash', 10, '2026-11-03T12:00:00Z');
    expect((await mine(a)).stats.games).toBe(15);
    const b = await h.user();
    // Two UTC days, one game day: 20 count.
    await games(b, 'trash', 10, '2026-11-03T23:00:00Z');
    await games(b, 'trash', 10, '2026-11-04T01:00:00Z');
    expect((await mine(b)).stats.games).toBe(20);
  });

  it('unlocks game-count achievements from counted games only', async () => {
    const me = await h.user();
    await games(me, 'trash', 60, '2026-11-05T12:00:00Z');
    let m = await mine(me);
    expect(m.stats.games).toBe(15);
    expect(m.unlocked).toEqual(expect.arrayContaining(['first-game', 'games-10']));
    expect(m.unlocked).not.toContain('games-50');
    for (const [i, g] of ['spellbound', 'party', 'vierer'].entries()) await games(me, g, 15, `2026-11-05T1${3 + i}:00:00Z`);
    m = await mine(me);
    expect(m.stats.games).toBe(60);
    expect(m.unlocked).toContain('games-50');
    // Days played and the busiest game day still count every game.
    expect(m.stats.best_day).toBe(105);
  });

  it('keeps every game beyond 15 playable and paying its normal game coins', async () => {
    const me = await h.user();
    for (let i = 0; i < 20; i++) await play(me);
    expect(await h.admin(`select count(*)::int n from private.plays where owner = $1`, [me])).toEqual([{ n: 20 }]);
    expect(await h.admin(`select count(*)::int n from private.coin_ledger where owner = $1 and kind = 'game'`, [me])).toEqual([{ n: 20 }]);
    expect((await mine(me)).stats.games).toBe(15);
  });

  it('rolls back to 15 of all games a game day and applies again', async () => {
    const fresh = await database();
    const fh = helpers(fresh);
    const fns = ['private.evaluate_achievements'];
    const now = await fh.defs(fns);
    for (const m of MIGRATIONS.filter((m) => m > FILE).reverse()) await fresh.exec(rollback(m));
    const after = await fh.defs(fns);
    await fresh.exec(rollback(FILE));
    const before = await database('20270104');
    expect(await fh.defs(fns)).toBe(await helpers(before).defs(fns));
    await before.close();
    await fresh.exec(migration(FILE));
    expect(await fh.defs(fns)).toBe(after);
    for (const m of MIGRATIONS.filter((m) => m > FILE)) await fresh.exec(migration(m));
    expect(await fh.defs(fns)).toBe(now);
    await fresh.close();
  }, 120_000);
});
