import type { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { seasonLevels, seasonSeed } from '../../src/progress/proposal/seasonSeed';
import { database, helpers } from './pg';

/* supabase/seeds/season-1.sql: generated, and it makes a working model A season. */

const FILE = new URL('../seeds/season-1.sql', import.meta.url);
const EXAMPLE_START = '2027-01-07T10:00:00Z';
let db: PGlite;
let h: ReturnType<typeof helpers>;

beforeAll(async () => {
  db = await database();
  h = helpers(db);
}, 60_000);

describe('Season 1 seed', () => {
  it('is the generator\'s output', () => {
    expect(readFileSync(FILE, 'utf8')).toBe(seasonSeed('s1', 'Season 1', EXAMPLE_START));
  });

  it('has 40 rising levels to 9,480 XP, 10 free and 24 premium placeholder rewards', () => {
    const levels = seasonLevels();
    expect(levels).toHaveLength(40);
    expect(levels.at(-1)!.xp).toBe(9480);
    expect(levels.every((l, i) => i === 0 || l.xp > levels[i - 1].xp)).toBe(true);
    expect(levels.filter((l) => l.free).length).toBe(10);
    expect(levels.filter((l) => l.premium).length).toBe(24);
    expect(levels[15].free).toEqual({ item: 'free-16', rarity: 'rare' });
    expect(levels[39].premium).toEqual({ item: 'premium-40', rarity: 'legendary' });
  });

  it('creates a 56-day season with model A rules, unpublished; once published it earns XP and pays claims', async () => {
    // Started three days ago, so it runs now.
    const start = new Date(Date.now() - 3 * 86_400_000);
    start.setUTCHours(10, 0, 0, 0);
    await db.exec(seasonSeed('s1', 'Season 1', start.toISOString()));
    // E9: the seed leaves it unpublished, so it earns nothing and shows nowhere.
    const early = await h.user();
    expect(await h.one(early, 'select public.season_current()')).toBeNull();
    expect(await h.admin(`select private.current_season() s`)).toEqual([{ s: null }]);
    expect(await h.fails(h.as(early, `select public.season_claim('s1', 0, 'free')`))).toBe('P0002');
    await h.admin(`update public.seasons set published = true where id = 's1'`);
    const [s] = await h.admin<{ days: number; cap: number; week: number; release: number }>(
      `select extract(day from ends_at - starts_at)::int as days, r.daily_cap as cap, r.weekly_limit as week, r.achievement_weekly as release
       from public.seasons s join private.season_rules r on r.season = s.id where s.id = 's1'`,
    );
    expect(s).toEqual({ days: 56, cap: 1000, week: 1800, release: 600 });
    const me = await h.user();
    const current = await h.one<{ id: string; levels: unknown[]; xp: number }>(me, 'select public.season_current()');
    expect(current).toMatchObject({ id: 's1', xp: 0 });
    expect(current.levels).toHaveLength(40);
    await h.admin(`insert into private.xp_ledger (owner, season, source, kind, game, xp, game_day) values ($1, 's1', 'game:x1', 'game', 'trash', 600, private.game_day(now()))`, [me]);
    expect(await h.one(me, `select public.season_claim('s1', 3, 'free')`)).toEqual({ season: 's1', item: 'free-04', rarity: 'common' });
    expect(await h.fails(h.as(me, `select public.season_claim('s1', 1, 'premium')`))).toBe('42501');
    expect(await h.fails(h.as(me, `select public.season_claim('s1', 7, 'free')`))).toBe('22023');
  });
});
