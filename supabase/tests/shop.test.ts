import type { PGlite } from '@electric-sql/pglite';
import { beforeAll, describe, expect, it } from 'vitest';
import { database, helpers, migration, MIGRATIONS, rollback } from './pg';

/* supabase/migrations/20261225000000_shop.sql: the Prost Shop, bought with Dice Coins. */

// This file tests the migration as written; 20261228000000_economy_corrections.sql changes it (economyCorrections.test.ts).
const CORRECTED = '20261228000000';

let db: PGlite;
let h: ReturnType<typeof helpers>;

/** Coins for a test user, posted as the server would (a ledger row and the wallet). */
const give = (who: string, n: number) => h.admin(`select private.coin_post($1, $2, 'day', $3)`, [who, `day:gift-${Math.random().toString(36).slice(2)}`, n]);
const buy = (who: string, item: string) => h.one<{ item: string; new: boolean; price?: number; balance: number }>(who, 'select public.shop_buy($1)', [item]);
const mine = (who: string) => h.one<string[]>(who, 'select public.shop_mine()');
const balance = async (who: string) => (await h.one<{ balance: number }>(who, 'select public.coins_mine()')).balance;
const consistent = () =>
  h.admin(`select owner from private.coin_wallets w where balance <> (select coalesce(sum(amount), 0) from private.coin_ledger l where l.owner = w.owner)`);

beforeAll(async () => {
  db = await database(CORRECTED);
  h = helpers(db);
  await h.admin(`insert into private.shop_items (id, category) values ('frame-gold', 'frame'), ('back-wave', 'card_back'), ('theme-night', 'full_theme')`);
}, 60_000);

describe('catalogue', () => {
  it('has the approved category prices and starts without items until they are chosen (E8)', async () => {
    const fresh = await database(CORRECTED);
    const user = await helpers(fresh).user();
    const c = await helpers(fresh).one<{ items: unknown[]; prices: Record<string, number> }>(user, 'select public.shop_catalog()');
    await fresh.close();
    expect(c.items).toEqual([]);
    expect(c.prices).toEqual({
      frame: 250, avatar: 400, background: 600, animated: 1200, card_back: 300, card_collection: 800, deck_theme: 1500,
      table_theme: 700, board_theme: 1000, full_theme: 1800, pack_small: 1000, pack_standard: 2000, pack_large: 3000,
    });
  });

  it('lists items on sale at their category price', async () => {
    const me = await h.user();
    const c = await h.one<{ items: { id: string; price: number }[] }>(me, 'select public.shop_catalog()');
    expect(c.items.map((i) => [i.id, i.price])).toEqual([['back-wave', 300], ['frame-gold', 250], ['theme-night', 1800]]);
  });
});

describe('buying', () => {
  it('takes the category price from the wallet and owns the item', async () => {
    const me = await h.user();
    await give(me, 400);
    expect(await buy(me, 'frame-gold')).toEqual({ item: 'frame-gold', new: true, price: 250, balance: 150 });
    expect(await mine(me)).toEqual(['frame-gold']);
    expect(await h.admin(`select kind, amount from private.coin_ledger where owner = $1 and source = 'shop:frame-gold'`, [me])).toEqual([{ kind: 'shop', amount: -250 }]);
  });

  it('buys and charges once when asked again (a retry, a second phone)', async () => {
    const me = await h.user();
    await give(me, 600);
    await buy(me, 'back-wave');
    expect(await buy(me, 'back-wave')).toMatchObject({ item: 'back-wave', new: false, balance: 300 });
    expect(await balance(me)).toBe(300);
    expect(await mine(me)).toEqual(['back-wave']);
  });

  it('refuses without enough coins and owns nothing', async () => {
    const me = await h.user();
    await give(me, 1799);
    expect(await h.fails(buy(me, 'theme-night'))).toBe('P0004');
    expect(await mine(me)).toEqual([]);
    expect(await balance(me)).toBe(1799);
  });

  it('refuses an unknown item and one taken off sale, which its owners keep', async () => {
    const me = await h.user();
    await give(me, 1000);
    expect(await h.fails(buy(me, 'no-such-item'))).toBe('P0002');
    await h.admin(`insert into private.shop_items (id, category) values ('old-frame', 'frame')`);
    await buy(me, 'old-frame');
    await h.admin(`update private.shop_items set active = false where id = 'old-frame'`);
    const other = await h.user();
    await give(other, 1000);
    expect(await h.fails(buy(other, 'old-frame'))).toBe('P0002');
    expect(await mine(me)).toEqual(['old-frame']);
  });
});

describe('a modified phone', () => {
  it('cannot set a price, own an item or see the tables', async () => {
    const me = await h.user();
    await give(me, 100);
    // There is no price to send: the function takes the item only.
    expect(await h.fails(h.as(me, `select public.shop_buy('frame-gold', 1)`))).toBe('42883');
    expect(await h.fails(h.as(me, `insert into private.shop_owned (owner, item, price) values ($1, 'theme-night', 0)`, [me]))).toBe('42501');
    expect(await h.fails(h.as(me, `update private.shop_prices set price = 1`))).toBe('42501');
    expect(await h.fails(h.as(me, `select * from private.shop_items`))).toBe('42501');
    expect(await h.fails(h.as(null, `select public.shop_buy('frame-gold')`))).toBe('42501');
    expect(await mine(me)).toEqual([]);
  });

  it('gets nothing from Premium: no coins and no shop items', async () => {
    const me = await h.user();
    await h.admin(`insert into public.entitlements (user_id, entitlement) values ($1, 'premium')`, [me]);
    expect(await h.admin(`select private.has_entitlement($1, 'shop_item:frame-gold') ok`, [me])).toEqual([{ ok: false }]);
    expect(await balance(me)).toBe(0);
    expect(await h.fails(buy(me, 'frame-gold'))).toBe('P0004');
  });
});

describe('accounts', () => {
  it('merges items, keeps one of an item both own and pays the guest\'s price back', async () => {
    const guest = await h.user({ guest: true });
    const account = await h.user();
    await give(guest, 600);
    await give(account, 300);
    await buy(guest, 'frame-gold'); // 250
    await buy(guest, 'back-wave'); // 300, guest has 50 left
    await buy(account, 'frame-gold'); // 250, account has 50 left
    const secret = await h.one<string>(guest, 'select public.account_merge_ticket()');
    const moved = await h.one<Record<string, number>>(account, 'select public.account_merge($1)', [secret]);
    expect(moved).toMatchObject({ items: 1, coins: 50 });
    expect((await mine(account)).sort()).toEqual(['back-wave', 'frame-gold']);
    // 50 + the guest's 50 + 250 back for the second Gold frame.
    expect(await balance(account)).toBe(350);
    expect(await h.admin(`select kind, amount from private.coin_ledger where owner = $1 and kind = 'refund'`, [account])).toEqual([{ kind: 'refund', amount: 250 }]);
    expect(await consistent()).toEqual([]);
  });

  it('deletes items with the user\'s data', async () => {
    const me = await h.user();
    await give(me, 300);
    await buy(me, 'frame-gold');
    await h.as(me, 'select public.delete_my_data()');
    expect(await h.admin(`select count(*)::int n from private.shop_owned where owner = $1`, [me])).toEqual([{ n: 0 }]);
  });
});

describe('migration', () => {
  it('rolls back (spent coins come back) and applies again', async () => {
    const me = await h.user();
    await give(me, 300);
    await buy(me, 'frame-gold');
    const fns = ['private.merge_economy', 'private.delete_economy'];
    // A rollback undoes the newest migration: later ones go first, as in a real downgrade.
    for (const m of MIGRATIONS.filter((m) => m > '20261225000000_shop.sql' && m < CORRECTED).reverse()) await db.exec(rollback(m));
    const now = await h.defs(fns);
    const before = await database('20261225000000');
    const old = await helpers(before).defs(fns);
    await before.close();
    await db.exec(rollback('20261225000000_shop.sql'));
    expect(await h.defs(fns)).toBe(old);
    expect(await balance(me)).toBe(300);
    expect(await consistent()).toEqual([]);
    await db.exec(migration('20261225000000_shop.sql'));
    expect(await h.defs(fns)).toBe(now);
  }, 120_000);
});
