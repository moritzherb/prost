import type { PGlite } from '@electric-sql/pglite';
import { beforeAll, describe, expect, it } from 'vitest';
import { database, helpers, migration, MIGRATIONS, rollback } from './pg';

/* supabase/migrations/20261230000000_season_published.sql: a season stays unlaunched until published (E9). */

const FILE = '20261230000000_season_published.sql';
const LEVELS = JSON.stringify([{ xp: 100, free: { item: 'dice-s1' }, premium: { item: 'back-s1' } }]);
let db: PGlite;
let h: ReturnType<typeof helpers>;

const season = (id: string, published?: boolean) =>
  db.exec(`
    insert into public.seasons (id, name, starts_at, ends_at, levels${published === undefined ? '' : ', published'})
    values ('${id}', 'S', now() - interval '3 days', now() + interval '53 days', '${LEVELS}'${published === undefined ? '' : `, ${published}`});
    insert into private.season_rules (season) values ('${id}');`);

beforeAll(async () => {
  db = await database();
  h = helpers(db);
}, 60_000);

describe('unpublished seasons', () => {
  it('earn no XP, show nowhere and pay no claims while their dates run', async () => {
    await season('draft');
    const me = await h.user();
    expect(await h.admin(`select published from public.seasons where id = 'draft'`)).toEqual([{ published: false }]);
    expect(await h.admin(`select private.current_season() s`)).toEqual([{ s: null }]);
    expect(await h.one(me, 'select public.season_current()')).toBeNull();
    await h.admin(`insert into private.xp_ledger (owner, season, source, kind, game, xp, game_day) values ($1, 'draft', 'game:x1', 'game', 'trash', 600, private.game_day(now()))`, [me]);
    expect(await h.fails(h.as(me, `select public.season_claim('draft', 0, 'free')`))).toBe('P0002');
  });

  it('cannot be published from a phone', async () => {
    const me = await h.user();
    expect(await h.fails(h.as(me, `update public.seasons set published = true where id = 'draft'`))).toBe('42501');
    expect(await h.admin(`select published from public.seasons where id = 'draft'`)).toEqual([{ published: false }]);
  });

  it('run normally once published', async () => {
    await h.admin(`update public.seasons set published = true where id = 'draft'`);
    const me = await h.user();
    expect(await h.one(me, 'select public.season_current()')).toMatchObject({ id: 'draft' });
    await h.admin(`insert into private.xp_ledger (owner, season, source, kind, game, xp, game_day) values ($1, 'draft', 'game:x1', 'game', 'trash', 600, private.game_day(now()))`, [me]);
    expect(await h.one(me, `select public.season_claim('draft', 0, 'free')`)).toEqual({ season: 'draft', item: 'dice-s1' });
  });
});

describe('migration', () => {
  it('refuses to roll back while an unpublished season exists (it would launch it)', async () => {
    const fresh = await database();
    for (const m of MIGRATIONS.filter((m) => m > FILE).reverse()) await fresh.exec(rollback(m));
    await fresh.exec(`insert into public.seasons (id, name, starts_at, ends_at, levels) values ('s1', 'S', now(), now() + interval '56 days', '${LEVELS}')`);
    expect(await helpers(fresh).fails(fresh.exec(rollback(FILE)))).toBe('55000');
    await fresh.close();
  });

  it('rolls back to the earlier definitions on a clean database and applies again', async () => {
    const fresh = await database();
    const fh = helpers(fresh);
    const fns = ['private.current_season', 'public.season_claim'];
    const now = await fh.defs(fns);
    for (const m of MIGRATIONS.filter((m) => m > FILE).reverse()) await fresh.exec(rollback(m));
    const after = await fh.defs(fns);
    await fresh.exec(rollback(FILE));
    const before = await database(FILE.slice(0, 14));
    expect(await fh.defs(fns)).toBe(await helpers(before).defs(fns));
    await before.close();
    await fresh.exec(migration(FILE));
    expect(await fh.defs(fns)).toBe(after);
    for (const m of MIGRATIONS.filter((m) => m > FILE)) await fresh.exec(migration(m));
    expect(await fh.defs(fns)).toBe(now);
    await fresh.close();
  }, 60_000);
});
