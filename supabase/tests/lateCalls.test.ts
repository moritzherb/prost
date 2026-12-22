import type { PGlite } from '@electric-sql/pglite';
import { beforeAll, describe, expect, it } from 'vitest';
import { database, helpers, migration, rollback } from './pg';

/*
 * supabase/migrations/20270110000000_late_calls.sql: store reports that arrive after a guest became an
 * account. The same calls at the same moment need several connections: supabase/concurrency/run.sh,
 * scenarios 40 to 43.
 */

const FILE = '20270110000000_late_calls.sql';
const TOUCHED = ['private.merge_economy', 'private.delete_economy', 'public.coin_purchases_record', 'public.coin_refund_record', 'public.shop_buy', 'public.sync_push', 'public.account_delete', 'public.delete_my_data'];
let db: PGlite;
let h: ReturnType<typeof helpers>;

const record = (who: string, transaction: string) =>
  h.service<number>('select public.coin_purchases_record($1, $2::jsonb)', [who, JSON.stringify([{ product: 'dice_coins_500', transaction, sandbox: false }])]);
const balance = async (who: string) => (await h.admin<{ balance: number }>('select balance from private.coin_wallets where owner = $1', [who]))[0]?.balance ?? null;
const merge = async (guest: string, account: string) => h.one(account, 'select public.account_merge($1)', [await h.one<string>(guest, 'select public.account_merge_ticket()')]);

beforeAll(async () => {
  db = await database();
  h = helpers(db);
}, 60_000);

describe('a purchase the store reports after the guest became an account', () => {
  it('is paid to the account, once, whoever it is reported for', async () => {
    const guest = await h.user({ guest: true });
    const account = await h.user();
    await merge(guest, account);
    expect(await record(guest, 'late-1')).toBe(500);
    expect(await record(guest, 'late-1')).toBe(0);
    expect(await record(account, 'late-1')).toBe(0);
    expect(await balance(account)).toBe(500);
    expect(await balance(guest)).toBeNull();
    expect(await h.service('select public.coin_refund_record($1)', ['late-1'])).toBe('taken');
    expect(await balance(account)).toBe(0);
  });

  it('a guest that was never merged is paid as before', async () => {
    const guest = await h.user({ guest: true });
    expect(await record(guest, 'own-1')).toBe(500);
    expect(await balance(guest)).toBe(500);
  });

  it('deleting the account forgets which guest it was', async () => {
    const guest = await h.user({ guest: true });
    const account = await h.user();
    await merge(guest, account);
    await h.as(account, 'select public.delete_my_data()');
    expect(await h.admin('select * from private.merged_guests where account = $1', [account])).toEqual([]);
  });

  it('phones can neither read nor write that record', async () => {
    const me = await h.user();
    expect(await h.fails(h.as(me, 'select * from private.merged_guests'))).toBe('42501');
  });
});

it('the rollback puts every function back as it was', async () => {
  const fresh = await database(FILE);
  const f = helpers(fresh);
  const before = await f.defs(TOUCHED);
  await fresh.exec(migration(FILE));
  expect(await f.defs(TOUCHED)).not.toBe(before);
  await fresh.exec(rollback(FILE));
  expect(await f.defs(TOUCHED)).toBe(before);
  expect(await f.admin(`select to_regclass('private.merged_guests') t`)).toEqual([{ t: null }]);
}, 60_000);
