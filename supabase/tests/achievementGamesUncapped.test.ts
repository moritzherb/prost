import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { database, helpers, migration, MIGRATIONS, rollback } from './pg';

/* supabase/migrations/20270105000000_achievement_games_uncapped.sql: every verified game counts toward game-count achievements. */

const FILE = '20270105000000_achievement_games_uncapped.sql';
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

/** One real game through the session functions; `rushed` ends it at once, under the minimum length. */
async function play(who: string, rushed = false) {
  const s = await h.one<string>(who, 'select public.session_open($1, false)', ['trash']);
  if (!rushed)
    await db.exec(`
      update private.game_sessions set started_at = started_at - interval '1800 seconds', opened_at = opened_at - interval '1800 seconds' where id = '${s}';
      update private.session_seats set joined_at = joined_at - interval '1800 seconds' where session = '${s}';
    `);
  await h.one<number>(who, 'select public.session_finish($1, $2)', [s, true]);
}

beforeAll(async () => {
  db = await database();
  h = helpers(db);
});
afterAll(() => db.close());

describe('achievement game counts: no daily limit', () => {
  it('counts every verified game of one game on one day', async () => {
    const me = await h.user();
    await games(me, 'trash', 120, '2026-11-02T12:00:00Z');
    const m = await mine(me);
    expect(m.stats.games).toBe(120);
    expect(m.unlocked).toEqual(expect.arrayContaining(['first-game', 'games-10', 'games-50', 'games-100']));
  });

  it('counts every game across games and days, and unlocks 500 and 1,000 from them', async () => {
    const me = await h.user();
    await games(me, 'trash', 400, '2026-11-03T12:00:00Z');
    await games(me, 'spellbound', 150, '2026-11-03T13:00:00Z');
    let m = await mine(me);
    expect(m.stats.games).toBe(550);
    expect(m.unlocked).toContain('games-500');
    expect(m.unlocked).not.toContain('games-1000');
    await games(me, 'party', 450, '2026-11-04T12:00:00Z');
    m = await mine(me);
    expect(m.stats.games).toBe(1000);
    expect(m.unlocked).toContain('games-1000');
  });

  it('keeps the other rules: games-250 still needs 17 days played', async () => {
    const me = await h.user();
    await games(me, 'trash', 300, '2026-11-06T12:00:00Z');
    let m = await mine(me);
    expect(m.stats.games).toBe(300);
    expect(m.unlocked).not.toContain('games-250');
    for (let d = 0; d < 16; d++) await games(me, 'trash', 1, new Date(Date.UTC(2026, 9, 1 + d, 12)).toISOString());
    m = await mine(me);
    expect(m.stats.days).toBe(17);
    expect(m.unlocked).toContain('games-250');
  });

  it('counts every real finished game, never a rushed one', async () => {
    const me = await h.user();
    for (let i = 0; i < 20; i++) await play(me);
    expect((await mine(me)).stats.games).toBe(20);
    await play(me, true);
    expect(await h.admin(`select count(*)::int n from private.plays where owner = $1`, [me])).toEqual([{ n: 20 }]);
    expect((await mine(me)).stats.games).toBe(20);
  });

  it('rolls back to 15 per game per UTC day and applies again', async () => {
    const fresh = await database();
    const fh = helpers(fresh);
    const fns = ['private.evaluate_achievements'];
    const now = await fh.defs(fns);
    for (const m of MIGRATIONS.filter((m) => m > FILE).reverse()) await fresh.exec(rollback(m));
    const after = await fh.defs(fns);
    await fresh.exec(rollback(FILE));
    const before = await database('20270105');
    expect(await fh.defs(fns)).toBe(await helpers(before).defs(fns));
    await before.close();
    await fresh.exec(migration(FILE));
    expect(await fh.defs(fns)).toBe(after);
    for (const m of MIGRATIONS.filter((m) => m > FILE)) await fresh.exec(migration(m));
    expect(await fh.defs(fns)).toBe(now);
    await fresh.close();
  }, 120_000);
});
