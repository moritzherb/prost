import type { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { database, helpers } from './pg';

/* supabase/maintenance/abandoned_guests_*.sql: only guests with nothing to keep, long unseen. */

const file = (n: string) => readFileSync(new URL(`../maintenance/${n}`, import.meta.url), 'utf8');
const LIST = file('abandoned_guests_list.sql');
const DELETE = file('abandoned_guests_delete.sql');
let db: PGlite;
let h: ReturnType<typeof helpers>;

beforeAll(async () => {
  db = await database();
  // As on Supabase (read from the staging project).
  await db.exec(`alter table auth.users add column last_sign_in_at timestamptz;
    create table auth.sessions (id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users (id) on delete cascade,
      created_at timestamptz, updated_at timestamptz, refreshed_at timestamp);`);
  h = helpers(db);
});
afterAll(() => db.close());

const guest = async (age = '400 days', seen = age) => {
  const id = await h.user({ guest: true, age });
  await h.admin(`insert into auth.sessions (user_id, created_at, updated_at, refreshed_at) values ($1, now() - $2::interval, now() - $2::interval, (now() - $3::interval) at time zone 'utc')`, [id, age, seen]);
  return id;
};
const list = async () => ((await db.exec(LIST)).at(-1)!.rows as { id: string }[]).map((r) => r.id);

describe('abandoned guests', () => {
  it('lists and deletes only long unseen guests without anything to keep', async () => {
    const empty = await guest();
    // Started a game that never counted: a trace, not progress.
    const started = await guest();
    await h.one(started, `select public.session_open('trash', false)`);

    const keep: Record<string, string> = {
      young: await guest('100 days'),
      // Made long ago, but the app used the server last week.
      active: await guest('400 days', '7 days'),
      account: await h.user({ age: '900 days' }),
    };
    // One verified game: coins, XP and an achievement come with it. One guest collected the coins,
    // the other's still wait.
    keep.waiting = await guest();
    keep.played = await guest();
    for (const id of [keep.waiting, keep.played]) {
      const s = await h.one<string>(id, `select public.session_open('trash', false)`);
      await h.admin(`update private.game_sessions set started_at = now() - interval '1 hour' where id = $1`, [s]);
      await h.one(id, `select public.session_finish($1, true)`, [s]);
      if (id === keep.played) await h.one(id, `select public.rewards_collect($1)`, [[s]]);
    }
    keep.backup = await guest();
    await h.one(keep.backup, `select public.save_backup('{"prost:players":"[]"}'::jsonb)`);
    keep.buyer = await guest();
    await h.admin(`insert into private.coin_wallets (owner, balance) values ($1, 0)`, [keep.buyer]);
    // Someone else's room had this guest in it.
    keep.room = await guest();
    await h.one(keep.room, `select public.session_open('trash', true)`);

    expect((await list()).sort()).toEqual([empty, started].sort());
    const before = await h.admin<{ n: number }>(`select count(*)::int n from private.coin_ledger`);
    await db.exec(DELETE);
    expect(await list()).toEqual([]);
    const left = (await h.admin<{ id: string }>(`select id from auth.users`)).map((r) => r.id);
    expect(left.sort()).toEqual(Object.values(keep).sort());
    expect(await h.admin(`select 1 from private.game_sessions where host = $1`, [started])).toEqual([]);
    expect(await h.admin<{ n: number }>(`select count(*)::int n from private.coin_ledger`)).toEqual(before);
    expect(before[0].n).toBeGreaterThan(0);
  });

  it('lists a guest that became an account; a purchase the store reports later still reaches the account', async () => {
    const [id, account] = [await guest(), await h.user()];
    await h.one(account, 'select public.account_merge($1)', [await h.one<string>(id, 'select public.account_merge_ticket()')]);
    expect(await list()).toEqual([id]);
    await db.exec(DELETE);
    expect(await h.admin('select 1 from auth.users where id = $1', [id])).toEqual([]);
    await h.service('select public.coin_purchases_record($1, $2::jsonb)', [id, '[{"product": "dice_coins_500", "transaction": "late", "sandbox": false}]']);
    expect(await h.admin('select balance from private.coin_wallets where owner = $1', [account])).toEqual([{ balance: 500 }]);
  });

  it('keeps a guest whose id is in a table added later', async () => {
    const id = await guest();
    await db.exec(`create table private.something_new (id uuid default gen_random_uuid(), who uuid)`);
    expect(await list()).toEqual([id]);
    await h.admin(`insert into private.something_new (who) values ($1)`, [id]);
    expect(await list()).toEqual([]);
  });

  it('refuses a short idle time, and the delete does nothing without the list first', async () => {
    await expect(db.query(`select pg_temp.abandoned_guests('30 days')`)).rejects.toThrow(/too short/);
    const other = await database();
    await expect(other.exec(DELETE)).rejects.toThrow(/pg_temp/);
    await other.close();
  });
});
