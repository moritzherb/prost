import { PGlite } from '@electric-sql/pglite';
import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { MIGRATIONS, SETUP, migration, rollback } from './pg';

/*
 * The whole stack at once: every migration after the Phase 3 game catalogue is rolled back in
 * reverse order, which must leave the schema exactly as it was before them, and applying them again
 * must give the same schema as the first time. The catalogue migrations only add game rows and have
 * no rollback, so the boundary sits before them.
 */

const BASE = '20261213000000';
const LATER = MIGRATIONS.filter((m) => m >= BASE);
const hasRollback = (m: string) => existsSync(new URL(`../rollbacks/${m.replace(/\.sql$/, '_down.sql')}`, import.meta.url));

/** Tables, columns, functions (with their source), policies, triggers, constraints and indexes. */
const schema = async (db: PGlite) =>
  (
    await db.query<{ s: string }>(`
      select string_agg(x, E'\\n' order by x) s from (
        select 'rel ' || n.nspname || '.' || c.relname || ' ' || c.relkind::text || ' rls=' || c.relrowsecurity x
          from pg_class c join pg_namespace n on n.oid = c.relnamespace
          where n.nspname in ('public', 'private') and c.relkind in ('r', 'v', 'm', 'S')
        union all select 'col ' || table_schema || '.' || table_name || '.' || column_name || ' ' || data_type || ' ' || coalesce(column_default, '')
          from information_schema.columns where table_schema in ('public', 'private')
        union all select 'fn ' || n.nspname || '.' || p.proname || ' ' || pg_get_functiondef(p.oid)
          from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname in ('public', 'private')
        union all select 'pol ' || schemaname || '.' || tablename || '.' || policyname || ' ' || coalesce(qual, '') || ' ' || coalesce(with_check, '')
          from pg_policies where schemaname in ('public', 'private')
        union all select 'trg ' || event_object_schema || '.' || event_object_table || '.' || trigger_name || ' ' || action_statement
          from information_schema.triggers where trigger_schema in ('public', 'private')
        union all select 'con ' || conrelid::regclass::text || '.' || conname || ' ' || pg_get_constraintdef(oid)
          from pg_constraint where connamespace in (select oid from pg_namespace where nspname in ('public', 'private'))
        union all select 'idx ' || schemaname || '.' || indexname || ' ' || indexdef
          from pg_indexes where schemaname in ('public', 'private')
      ) t`)
  ).rows[0].s;

describe('migration chain', () => {
  it('only the Phase 3 catalogue migrations lack a rollback', () => {
    expect(LATER.filter((m) => !hasRollback(m))).toEqual([
      '20261213000000_phase3_dice_games.sql',
      '20261214000000_phase3_open_card_games.sql',
      '20261215000000_phase3_word_party_games.sql',
      '20261216000000_phase3_hand_games.sql',
      '20261217000000_phase3_live_games.sql',
    ]);
  });

  it('rolls back to the schema before them and applies again', async () => {
    const db = new PGlite();
    await db.exec(SETUP);
    for (const m of MIGRATIONS.filter((m) => m < BASE)) await db.exec(migration(m));
    const before = await schema(db);
    for (const m of LATER) await db.exec(migration(m));
    const after = await schema(db);
    for (const m of [...LATER].reverse()) if (hasRollback(m)) await db.exec(rollback(m));
    expect(await schema(db)).toBe(before);
    for (const m of LATER) await db.exec(migration(m));
    expect(await schema(db)).toBe(after);
  }, 120_000);
});
