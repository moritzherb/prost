import type { PGlite } from '@electric-sql/pglite';
import { beforeAll, describe, expect, it } from 'vitest';
import { database, helpers, migration, rollback } from './pg';

/* supabase/migrations/20261223000000_achievement_progress.sql: the Completionist bar follows its unlock rule. */

// This file tests the migration as written; 20261229000000_achievement_rewards.sql changes it (achievementRewards.test.ts).
const REWARDS = '20261229000000';

let db: PGlite;
let h: ReturnType<typeof helpers>;

async function play(who: string, game: string, full: boolean) {
  const [{ id }] = await h.admin<{ id: string }>(
    `insert into private.game_sessions (host, game, room, opened_at, started_at, finished_at) values ($1, $2, false, now() - interval '2 days', now() - interval '2 days', now() - interval '2 days') returning id`,
    [who, game],
  );
  await h.admin(`insert into private.plays (owner, session, game, room, full_length, solved, game_day) values ($1, $2, $3, false, $4, false, private.game_day(now()) - 2)`, [who, id, game, full]);
}
const stats = async (who: string) => (await h.one<{ stats: Record<string, number>; unlocked: string[] }>(who, 'select public.achievements_mine()'));

beforeAll(async () => {
  db = await database(REWARDS);
  h = helpers(db);
  // Only two games have been in the app for 30 days.
  await h.admin(`update private.games set added_at = case when id in ('trash', 'accordion') then now() - interval '60 days' else now() end`);
}, 60_000);

describe('Completionist progress', () => {
  it('counts only full-length games of the games old enough, and unlocks exactly when the bar is full', async () => {
    const me = await h.user();
    await play(me, 'trash', false);
    await play(me, 'speed', true);
    let s = await stats(me);
    expect(s.stats).toMatchObject({ full_needed: 2, full_tried: 0, tried: 2 });
    expect(s.unlocked).not.toContain('tried-all');
    await play(me, 'trash', true);
    await play(me, 'accordion', true);
    s = await stats(me);
    expect(s.stats).toMatchObject({ full_needed: 2, full_tried: 2 });
    expect(s.unlocked).toContain('tried-all');
  });

  it('still needs a signed-in caller', async () => {
    expect(await h.fails(h.as(null, 'select public.achievements_mine()'))).toBe('42501');
  });

  it('rolls back to the earlier definition and applies again', async () => {
    const fns = ['public.achievements_mine'];
    const now = await h.defs(fns);
    const before = await database('20261223000000');
    const old = await helpers(before).defs(fns);
    await before.close();
    await db.exec(rollback('20261223000000_achievement_progress.sql'));
    expect(await h.defs(fns)).toBe(old);
    await db.exec(migration('20261223000000_achievement_progress.sql'));
    expect(await h.defs(fns)).toBe(now);
  }, 120_000);
});
