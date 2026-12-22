import type { PGlite } from '@electric-sql/pglite';
import { randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import { database, helpers, migration, MIGRATIONS, rollback } from './pg';

/* supabase/migrations/20261227000000_coin_purchases.sql: Dice Coin packages bought through RevenueCat. */

// This file tests the migration as written; 20261228000000_economy_corrections.sql changes it (economyCorrections.test.ts).
const CORRECTED = '20261228000000';

let db: PGlite;
let h: ReturnType<typeof helpers>;

type Row = { product?: unknown; transaction?: unknown; store?: unknown; sandbox?: unknown; purchased_at?: unknown };
/** What the Edge Function passes on after reading the customer from RevenueCat's REST API. */
const record = (who: string, rows: Row[] | unknown) => h.service<number>('select public.coin_purchases_record($1, $2::jsonb)', [who, JSON.stringify(rows)]);
const buy = (product: string, transaction = `GPA.${randomUUID()}`) => ({ product, transaction, store: 'play_store', sandbox: false, purchased_at: '2026-12-16T10:00:00Z' });
const balance = async (who: string) => (await h.one<{ balance: number }>(who, 'select public.coins_mine()')).balance;
const ledger = (who: string) => h.admin<{ source: string; kind: string; amount: number }>(`select source, kind, amount from private.coin_ledger where owner = $1 order by id`, [who]);
const consistent = () =>
  h.admin(`select owner from private.coin_wallets w where balance <> (select coalesce(sum(amount), 0) from private.coin_ledger l where l.owner = w.owner)`);

beforeAll(async () => {
  db = await database(CORRECTED);
  h = helpers(db);
}, 60_000);

describe('packages', () => {
  it('pays the approved amounts and shows them to the app', async () => {
    const me = await h.user();
    expect(await h.one(me, 'select public.coin_packages()')).toEqual([
      { product: 'prost_coins_500', coins: 500 },
      { product: 'prost_coins_1500', coins: 1500 },
      { product: 'prost_coins_4000', coins: 4000 },
      { product: 'prost_coins_10000', coins: 10000 },
    ]);
    expect(await h.fails(h.as(null, 'select public.coin_packages()'))).toBe('42501');
  });
});

describe('paying a purchase', () => {
  it('pays each package once, as a separate "iap" row', async () => {
    const me = await h.user();
    const a = buy('prost_coins_500');
    const b = buy('prost_coins_4000');
    expect(await record(me, [a, b])).toBe(4500);
    expect(await balance(me)).toBe(4500);
    expect(await ledger(me)).toEqual([
      { source: `iap:${a.transaction}`, kind: 'iap', amount: 500 },
      { source: `iap:${b.transaction}`, kind: 'iap', amount: 4000 },
    ]);
    // The webhook and the app's sync both see the same list again: nothing more.
    expect(await record(me, [a, b])).toBe(0);
    expect(await balance(me)).toBe(4500);
    expect(await consistent()).toEqual([]);
  });

  it('never pays one store transaction to a second account (restore or transfer elsewhere)', async () => {
    const first = await h.user();
    const second = await h.user();
    const p = buy('prost_coins_1500');
    expect(await record(first, [p])).toBe(1500);
    expect(await record(second, [p])).toBe(0);
    expect(await balance(second)).toBe(0);
    expect(await h.admin(`select owner from private.coin_purchases where transaction = $1`, [p.transaction])).toEqual([{ owner: first }]);
  });

  it('skips unknown products and malformed rows, and refuses a call that is not a list', async () => {
    const me = await h.user();
    const ok = buy('prost_coins_500');
    const paid = await record(me, [
      buy('premium_monthly'),
      { product: 'prost_coins_500' },
      { product: 'prost_coins_500', transaction: "x'; drop table private.coin_ledger; --" },
      { product: 'prost_coins_500', transaction: 'a'.repeat(129) },
      'prost_coins_10000',
      { ...ok, sandbox: 'yes', store: 'App Store!' },
    ]);
    expect(paid).toBe(500);
    expect(await h.admin(`select store, sandbox from private.coin_purchases where transaction = $1`, [ok.transaction])).toEqual([{ store: null, sandbox: false }]);
    expect(await h.fails(record(me, { product: 'prost_coins_500' }))).toBe('22023');
    expect(await h.fails(record(me, null))).toBe('22023');
    expect(await h.fails(h.service('select public.coin_purchases_record(null, $1::jsonb)', ['[]']))).toBe('22023');
  });

  it('keeps paying a package taken off sale for purchases made while it was on sale', async () => {
    const me = await h.user();
    await h.admin(`update private.coin_packages set active = false where product = 'prost_coins_10000'`);
    expect((await h.one<{ product: string }[]>(me, 'select public.coin_packages()')).map((p) => p.product)).not.toContain('prost_coins_10000');
    expect(await record(me, [buy('prost_coins_10000')])).toBe(10000);
    await h.admin(`update private.coin_packages set active = true where product = 'prost_coins_10000'`);
  });

  it('cannot be paid, read or changed from a modified phone', async () => {
    const me = await h.user();
    expect(await h.fails(h.as(me, 'select public.coin_purchases_record($1, $2::jsonb)', [me, JSON.stringify([buy('prost_coins_10000')])]))).toBe('42501');
    expect(await h.fails(h.as(null, 'select public.coin_purchases_record($1, $2::jsonb)', [me, '[]']))).toBe('42501');
    expect(await h.fails(h.as(me, 'select * from private.coin_purchases'))).toBe('42501');
    expect(await h.fails(h.as(me, `insert into private.coin_packages values ('prost_coins_free', 99999, true)`))).toBe('42501');
    expect(await h.fails(h.as(me, `update private.coin_packages set coins = 99999`))).toBe('42501');
    expect(await balance(me)).toBe(0);
  });
});

describe('Premium, No Ads and coins', () => {
  it('Premium and No Ads grant no coins; bought coins keep their own history', async () => {
    const me = await h.user();
    await h.service('select public.set_entitlements($1, $2::jsonb)', [me, JSON.stringify([{ id: 'premium', expires_at: null }, { id: 'no_ads', expires_at: null }])]);
    expect(await balance(me)).toBe(0);
    expect(await ledger(me)).toEqual([]);
    await record(me, [buy('prost_coins_500')]);
    // Losing Premium takes no bought coins.
    await h.service('select public.set_entitlements($1, $2::jsonb)', [me, '[]']);
    expect(await balance(me)).toBe(500);
  });

  it('No Ads and Premium still may choose a rewarded ad', async () => {
    const me = await h.user();
    await h.service('select public.set_entitlements($1, $2::jsonb)', [me, JSON.stringify([{ id: 'no_ads', expires_at: null }])]);
    await h.admin(`update private.ad_rules set ad_coins = 20, daily_limit = 3, cooldown_seconds = 0`);
    const t = await h.one<{ ticket: string }>(me, `select public.ad_ticket('coins')`);
    expect(await h.service('select public.ad_reward($1, $2, $3)', [t.ticket, me, randomUUID()])).toBe('rewarded');
    expect(await balance(me)).toBe(20);
    await h.admin(`update private.ad_rules set ad_coins = null, daily_limit = null, cooldown_seconds = null`);
  });
});

describe('accounts', () => {
  it('moves bought coins and their records with a merge; the account cannot be paid again', async () => {
    const guest = await h.user({ guest: true });
    const account = await h.user();
    const p = buy('prost_coins_1500');
    await record(guest, [p]);
    const secret = await h.one<string>(guest, 'select public.account_merge_ticket()');
    await h.one(account, 'select public.account_merge($1)', [secret]);
    expect(await balance(account)).toBe(1500);
    expect(await h.admin(`select owner from private.coin_purchases where transaction = $1`, [p.transaction])).toEqual([{ owner: account }]);
    // RevenueCat now lists the purchase under the account too.
    expect(await record(account, [p])).toBe(0);
    expect(await balance(account)).toBe(1500);
    expect(await consistent()).toEqual([]);
  });

  it('"Delete my data" removes the coins but keeps the transaction, so a later sync pays nothing', async () => {
    const me = await h.user();
    const p = buy('prost_coins_4000');
    await record(me, [p]);
    await h.one(me, 'select public.delete_my_data()');
    expect(await h.admin(`select owner from private.coin_purchases where transaction = $1`, [p.transaction])).toEqual([{ owner: null }]);
    expect(await record(me, [p])).toBe(0);
    expect(await balance(me)).toBe(0);
  });
});

describe('migration', () => {
  it('rolls back (bought coins leave the wallet) and applies again', async () => {
    const me = await h.user();
    await record(me, [buy('prost_coins_500')]);
    // A rollback undoes the newest migration: later ones go first, as in a real downgrade.
    for (const m of MIGRATIONS.filter((m) => m > '20261227000000_coin_purchases.sql' && m < CORRECTED).reverse()) await db.exec(rollback(m));
    const fns = ['private.merge_economy', 'private.delete_economy'];
    const now = await h.defs(fns);
    const before = await database('20261227000000');
    const old = await helpers(before).defs(fns);
    await before.close();
    await db.exec(rollback('20261227000000_coin_purchases.sql'));
    expect(await h.defs(fns)).toBe(old);
    expect(await balance(me)).toBe(0);
    expect(await h.admin(`select count(*)::int n from private.coin_ledger where kind = 'iap'`)).toEqual([{ n: 0 }]);
    await db.exec(migration('20261227000000_coin_purchases.sql'));
    expect(await h.defs(fns)).toBe(now);
  }, 120_000);
});
