import type { PGlite } from '@electric-sql/pglite';
import { randomUUID } from 'node:crypto';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { database, helpers, migration, MIGRATIONS, rollback } from './pg';

/* supabase/migrations/20261228000000_economy_corrections.sql: the owner's Phase 5 decisions E2 to E15. */

const FILE = '20261228000000_economy_corrections.sql';
let db: PGlite;
let h: ReturnType<typeof helpers>;

type Ticket = { ticket: string; session: string; base: number; multiplier: number; bonus: number; confirmed: boolean; refused: string | null; balance: number };
type Reward = { session: string; coins: number; day: number | null; ads: boolean; odds: { multiplier: number; weight: number }[]; ticket: Ticket | null };

const balance = async (who: string) => (await h.one<{ balance: number }>(who, 'select public.coins_mine()')).balance;
const ledger = (who: string, kind: string) => h.admin<{ amount: number }>(`select amount from private.coin_ledger where owner = $1 and kind = $2 order by id`, [who, kind]).then((r) => r.map((x) => x.amount));
const consistent = () =>
  h.admin(`select owner from private.coin_wallets w where balance <> (select coalesce(sum(amount), 0) from private.coin_ledger l where l.owner = w.owner)`);
const ads = (on: boolean) => h.admin(`update private.ad_rules set enabled = $1`, [on]);
/** One value only: the wheel's roll is known. */
const odds = (values: string) => db.exec(`delete from private.wheel_odds; insert into private.wheel_odds values ${values}`);
const ticket = (who: string, session: string) => h.one<Ticket>(who, 'select public.ad_ticket($1)', [session]);
const reward = (t: string, who: string, txn = randomUUID()) => h.service<string>('select public.ad_reward($1, $2, $3)', [t, who, txn]);
const gameReward = (who: string, session: string) => h.one<Reward | null>(who, 'select public.game_reward($1)', [session]);

/** A verified game, as session_finish records it; returns its session. */
async function play(who: string, game: string) {
  const s = await h.one<string>(who, 'select public.session_open($1, false)', [game]);
  await db.exec(`
    update private.game_sessions set started_at = started_at - interval '1800 seconds', opened_at = opened_at - interval '1800 seconds' where id = '${s}';
    update private.session_seats set joined_at = joined_at - interval '1800 seconds' where session = '${s}';
  `);
  await h.one<number>(who, 'select public.session_finish($1, $2)', [s, true]);
  return s;
}

type Row = { product: string; transaction: string; store: string; sandbox?: unknown; purchased_at: string };
const buy = (product: string, sandbox: unknown = false, transaction = `GPA.${randomUUID()}`): Row => ({ product, transaction, store: 'play_store', sandbox, purchased_at: '2026-12-16T10:00:00Z' });
const record = (who: string, rows: Row[]) => h.service<number>('select public.coin_purchases_record($1, $2::jsonb)', [who, JSON.stringify(rows)]);
const refund = (txn: string, reason = 'CUSTOMER_SUPPORT') => h.service<string>('select public.coin_refund_record($1, $2)', [txn, reason]);

beforeAll(async () => {
  db = await database('20270101');
  h = helpers(db);
}, 60_000);

beforeEach(async () => {
  await ads(true);
  await odds(`(1, 40), (2, 30), (3, 20), (5, 10)`);
});

describe('E7: no daily cap on game coins', () => {
  it('pays every verified game of a day, well over 100 coins', async () => {
    const me = await h.user();
    for (let i = 0; i < 12; i++) await play(me, 'trash');
    // 12 medium games at 10, and 5 for the first game of the day.
    expect(await balance(me)).toBe(125);
    expect(await ledger(me, 'game')).toEqual(Array(12).fill(10));
    expect(await h.admin(`select column_name from information_schema.columns where table_schema = 'private' and table_name = 'coin_rules' and column_name like '%cap%'`)).toEqual([]);
    expect(Object.keys((await h.one<{ rules: object }>(me, 'select public.coins_mine()')).rules).sort()).toEqual(['first_of_day', 'long', 'medium', 'session', 'short']);
  });

  it('keeps the approved starting amounts in one adjustable row', async () => {
    expect(await h.admin(`select short_game, medium_game, long_game, session_game, first_game_of_day from private.coin_rules`)).toEqual([
      { short_game: 5, medium_game: 10, long_game: 15, session_game: null, first_game_of_day: 5 },
    ]);
    const me = await h.user();
    await h.admin(`update private.coin_rules set short_game = 7`);
    await play(me, 'speed');
    expect(await ledger(me, 'game')).toEqual([7]);
    await h.admin(`update private.coin_rules set short_game = 5`);
  });

  it('pays with ads too: more than 100 coins in a day from games and their ads', async () => {
    const me = await h.user();
    await odds(`(5, 1)`);
    for (let i = 0; i < 3; i++) {
      const s = await play(me, 'trash');
      expect(await reward((await ticket(me, s)).ticket, me)).toBe('rewarded');
    }
    // 3 x (10 + 40 from x5) + 5 for the day.
    expect(await balance(me)).toBe(155);
  });
});

describe('E2, E3, E4: the Wheel of Luck belongs to one finished game', () => {
  it('stays off until the owner turns it on, and the game still pays', async () => {
    const fresh = await database('20270101');
    const fh = helpers(fresh);
    expect(await fh.admin(`select enabled, ticket_minutes from private.ad_rules`)).toEqual([{ enabled: false, ticket_minutes: 60 }]);
    expect(await fh.admin(`select multiplier, weight from private.wheel_odds order by multiplier`)).toEqual([
      { multiplier: 1, weight: 40 }, { multiplier: 2, weight: 30 }, { multiplier: 3, weight: 20 }, { multiplier: 5, weight: 10 },
    ]);
    await fresh.close();
    await ads(false);
    const me = await h.user();
    const s = await play(me, 'trash');
    expect(await gameReward(me, s)).toMatchObject({ coins: 10, day: 5, ads: false, ticket: null });
    expect(await h.fails(ticket(me, s))).toBe('55000');
    expect(await balance(me)).toBe(15);
  });

  it('rolls the wheel before the ad, pays base x multiplier once after AdMob confirms', async () => {
    const me = await h.user();
    await odds(`(3, 1)`);
    const s = await play(me, 'trash');
    expect(await gameReward(me, s)).toMatchObject({ coins: 10, day: 5, ads: true, odds: [{ multiplier: 3, weight: 1 }], ticket: null });
    const t = await ticket(me, s);
    expect(t).toMatchObject({ session: s, base: 10, multiplier: 3, bonus: 20, confirmed: false });
    // Shown before the ad, not paid: only the game's coins so far.
    expect(await balance(me)).toBe(15);
    expect(await reward(t.ticket, me, 'txn-1')).toBe('rewarded');
    expect(await h.one<Ticket>(me, 'select public.ad_status($1)', [t.ticket])).toMatchObject({ confirmed: true, refused: null, balance: 35 });
    // The game: 10, and 20 from the wheel = 30, never 10 + 30.
    expect(await ledger(me, 'game')).toEqual([10]);
    expect(await ledger(me, 'wheel')).toEqual([20]);
    expect(await reward(t.ticket, me, 'txn-1')).toBe('duplicate');
    expect(await reward(t.ticket, me, 'txn-2')).toBe('duplicate');
    expect(await balance(me)).toBe(35);
    expect(await consistent()).toEqual([]);
  });

  it('has no reroll: asking again gives the same ticket and multiplier, open, paid or expired', async () => {
    const me = await h.user();
    await odds(`(2, 1)`);
    const s = await play(me, 'trash');
    const t = await ticket(me, s);
    await odds(`(5, 1)`);
    expect(await ticket(me, s)).toEqual(t);
    await h.admin(`update private.ad_tickets set expires_at = now() - interval '1 minute' where id = $1`, [t.ticket]);
    expect((await ticket(me, s)).ticket).toBe(t.ticket);
    expect((await ticket(me, s)).multiplier).toBe(2);
    expect(await h.admin(`select count(*)::int n from private.ad_tickets where session = $1`, [s])).toEqual([{ n: 1 }]);
  });

  it('keeps the game coins when the ad is cancelled, and pays nothing for a confirmation after expiry', async () => {
    const me = await h.user();
    await odds(`(5, 1)`);
    const s = await play(me, 'trash');
    const t = await ticket(me, s);
    // The ad was closed early: no callback. The game's coins stay.
    expect(await balance(me)).toBe(15);
    await h.admin(`update private.ad_tickets set expires_at = now() - interval '1 minute' where id = $1`, [t.ticket]);
    expect(await reward(t.ticket, me)).toBe('expired');
    expect(await balance(me)).toBe(15);
    expect(await ledger(me, 'wheel')).toEqual([]);
  });

  it('never carries a multiplier to another game', async () => {
    const me = await h.user();
    await odds(`(5, 1)`);
    const first = await play(me, 'trash');
    const t = await ticket(me, first);
    await reward(t.ticket, me);
    const second = await play(me, 'trash');
    const open = await play(me, 'trash');
    await ticket(me, open); // opened, never confirmed
    const fourth = await play(me, 'trash');
    expect(await ledger(me, 'game')).toEqual([10, 10, 10, 10]);
    expect(await ledger(me, 'wheel')).toEqual([40]);
    expect((await gameReward(me, second))?.ticket).toBeNull();
    expect((await gameReward(me, fourth))?.ticket).toBeNull();
    // A ticket is for its own game: confirming the open one pays that game's base only.
    expect(await reward((await ticket(me, open)).ticket, me)).toBe('rewarded');
    expect(await ledger(me, 'wheel')).toEqual([40, 40]);
  });

  it('lets a player watch an ad after every game, with no limit and no wait', async () => {
    const me = await h.user();
    await odds(`(2, 1)`);
    for (let i = 0; i < 8; i++) {
      const s = await play(me, 'speed');
      expect(await reward((await ticket(me, s)).ticket, me)).toBe('rewarded');
    }
    expect(await ledger(me, 'wheel')).toEqual(Array(8).fill(5));
    expect(await h.admin(`select column_name from information_schema.columns where table_schema = 'private' and table_name = 'ad_rules' order by 1`)).toEqual([
      { column_name: 'enabled' }, { column_name: 'id' }, { column_name: 'ticket_minutes' },
    ]);
  });

  it('settles an x1 ticket without paying anything extra', async () => {
    const me = await h.user();
    await odds(`(1, 1)`);
    const s = await play(me, 'speed');
    const t = await ticket(me, s);
    expect(t).toMatchObject({ multiplier: 1, bonus: 0 });
    expect(await reward(t.ticket, me)).toBe('rewarded');
    expect(await balance(me)).toBe(10);
  });

  it('refuses another account, an unknown ticket, a game the player did not play and a game that paid nothing', async () => {
    const me = await h.user();
    const other = await h.user();
    const s = await play(me, 'trash');
    expect(await h.fails(ticket(other, s))).toBe('P0002');
    const t = await ticket(me, s);
    expect(await reward(t.ticket, other)).toBe('mismatch');
    expect(await reward(randomUUID(), me)).toBe('unknown');
    expect(await h.fails(h.one(other, 'select public.ad_status($1)', [t.ticket]))).toBe('P0002');
    expect(await gameReward(other, s)).toBeNull();
    const nothing = await play(me, 'who-drinks');
    expect(await gameReward(me, nothing)).toBeNull();
    expect(await h.fails(ticket(me, nothing))).toBe('P0002');
    // A transaction id used once pays nothing on another ticket.
    expect(await reward(t.ticket, me, 'txn-x')).toBe('rewarded');
    const t2 = await ticket(me, await play(me, 'trash'));
    expect(await reward(t2.ticket, me, 'txn-x')).toBe('duplicate');
    expect(await h.fails(reward(t2.ticket, me, 'bad id'))).toBe('22023');
  });

  it('gives a modified phone no way to pay itself or touch the tickets', async () => {
    const me = await h.user();
    const s = await play(me, 'trash');
    const t = await ticket(me, s);
    expect(await h.fails(h.as(me, 'select public.ad_reward($1, $2, $3)', [t.ticket, me, 'txn-phone']))).toBe('42501');
    expect(await h.fails(h.as(me, 'select * from private.ad_tickets'))).toBe('42501');
    expect(await h.fails(h.as(me, `update private.ad_tickets set multiplier = 5`))).toBe('42501');
    expect(await h.fails(h.as(null, 'select public.game_reward($1)', [s]))).toBe('42501');
    expect(await h.fails(h.as(me, 'select public.ad_ticket($1, $2)', [s, 5]))).not.toBeNull();
  });

  it('rolls the approved odds', async () => {
    const rows = await h.admin<{ m: number; n: number }>(`select m, count(*)::int n from (select private.wheel_spin() m from generate_series(1, 20000)) x group by m order by m`);
    const share = Object.fromEntries(rows.map((r) => [r.m, (r.n / 20000) * 100]));
    expect(Object.keys(share)).toEqual(['1', '2', '3', '5']);
    for (const [m, want] of [[1, 40], [2, 30], [3, 20], [5, 10]]) expect(Math.abs(share[m] - want)).toBeLessThan(1.5);
  });
});

describe('E8: shop categories', () => {
  it('has the approved categories and prices only', async () => {
    expect(await h.admin(`select category, price from private.shop_prices order by category`)).toEqual([
      { category: 'avatar', price: 400 }, { category: 'background', price: 600 }, { category: 'board_theme', price: 1000 },
      { category: 'card_back', price: 300 }, { category: 'card_collection', price: 800 }, { category: 'frame', price: 250 },
      { category: 'full_theme', price: 1800 }, { category: 'pack_large', price: 3000 }, { category: 'pack_small', price: 1000 },
      { category: 'pack_standard', price: 2000 }, { category: 'table_theme', price: 700 },
    ]);
  });
});

describe('E12, E15: coin packages and sandbox purchases', () => {
  it('pays the approved product ids, and not the old ones', async () => {
    expect(await h.admin(`select product, coins from private.coin_packages order by coins`)).toEqual([
      { product: 'dice_coins_500', coins: 500 }, { product: 'dice_coins_1500', coins: 1500 },
      { product: 'dice_coins_4000', coins: 4000 }, { product: 'dice_coins_10000', coins: 10000 },
    ]);
    const me = await h.user();
    expect(await record(me, [buy('dice_coins_1500'), buy('prost_coins_500')])).toBe(1500);
    expect(await ledger(me, 'iap')).toEqual([1500]);
  });

  it('records a sandbox purchase without paying production coins, and skips one with no environment', async () => {
    const me = await h.user();
    const test = buy('dice_coins_10000', true);
    const { sandbox: _, ...unknown } = buy('dice_coins_500'); // RevenueCat sent no is_sandbox
    const garbled = buy('dice_coins_500', 'false');
    expect(await record(me, [test, unknown as Row, garbled])).toBe(0);
    expect(await balance(me)).toBe(0);
    expect(await h.admin(`select transaction, sandbox, credited_at from private.coin_purchases where owner = $1`, [me])).toEqual([
      { transaction: test.transaction, sandbox: true, credited_at: null },
    ]);
    // A restore later lists it again: still nothing.
    expect(await record(me, [test])).toBe(0);
    // A real purchase after it pays as usual.
    expect(await record(me, [buy('dice_coins_500')])).toBe(500);
  });

  it('pays sandbox purchases only in a database that is a test project (credit_sandbox)', async () => {
    const me = await h.user();
    await h.admin(`update private.purchase_settings set credit_sandbox = true`);
    expect(await record(me, [buy('dice_coins_500', true)])).toBe(500);
    await h.admin(`update private.purchase_settings set credit_sandbox = false`);
  });

  it('keeps the settings out of reach of phones', async () => {
    const me = await h.user();
    expect(await h.fails(h.as(me, `update private.purchase_settings set credit_sandbox = true`))).toBe('42501');
    expect(await h.fails(h.as(me, `select public.coin_refund_record('GPA.1', null)`))).toBe('42501');
    expect(await h.fails(h.as(me, `select * from private.coin_refunds`))).toBe('42501');
  });
});

describe('E14: refunds', () => {
  it('takes an unspent purchase back once; a repeated webhook changes nothing', async () => {
    const me = await h.user();
    const p = buy('dice_coins_1500');
    await record(me, [p]);
    await play(me, 'trash');
    expect(await refund(p.transaction)).toBe('taken');
    expect(await balance(me)).toBe(15);
    expect(await ledger(me, 'revoke')).toEqual([-1500]);
    expect(await refund(p.transaction)).toBe('duplicate');
    expect(await balance(me)).toBe(15);
    expect(await h.admin(`select coins, taken, status, reason from private.coin_refunds where transaction = $1`, [p.transaction])).toEqual([
      { coins: 1500, taken: 1500, status: 'taken', reason: 'CUSTOMER_SUPPORT' },
    ]);
    // RevenueCat would no longer list it, but even if it did, it never pays again.
    expect(await record(me, [p])).toBe(0);
    expect(await consistent()).toEqual([]);
  });

  it('takes only what is provably left after spending, never earned coins, and flags the rest', async () => {
    const me = await h.user();
    for (let i = 0; i < 3; i++) await play(me, 'trash'); // 35 earned
    const p = buy('dice_coins_500');
    await record(me, [p]);
    await h.admin(`select private.coin_post($1, 'shop:test-look', 'shop', -400)`, [me]);
    expect(await balance(me)).toBe(135);
    expect(await refund(p.transaction, 'CHARGEBACK')).toBe('review');
    // 135 - 35 earned = 100 bought coins provably left; the 35 earned stay.
    expect(await balance(me)).toBe(35);
    expect(await h.admin(`select coins, taken, status from private.coin_refunds where transaction = $1`, [p.transaction])).toEqual([{ coins: 500, taken: 100, status: 'review' }]);
  });

  it('never takes another purchase or goes below zero', async () => {
    const me = await h.user();
    const keep = buy('dice_coins_500');
    const back = buy('dice_coins_1500');
    await record(me, [keep, back]);
    await h.admin(`select private.coin_post($1, 'shop:big', 'shop', -1800)`, [me]);
    expect(await balance(me)).toBe(200);
    expect(await refund(back.transaction)).toBe('review');
    // The 200 left could all be from the 500 that was not refunded.
    expect(await balance(me)).toBe(200);
    expect(await h.admin(`select taken from private.coin_refunds where transaction = $1`, [back.transaction])).toEqual([{ taken: 0 }]);
    expect(await ledger(me, 'revoke')).toEqual([]);
  });

  it('records refunds of sandbox, unknown and deleted-owner purchases without touching any wallet', async () => {
    const me = await h.user();
    const test = buy('dice_coins_500', true);
    await record(me, [test]);
    expect(await refund(test.transaction)).toBe('not_credited');
    expect(await refund('GPA.never-seen')).toBe('unknown');
    const gone = await h.user();
    const p = buy('dice_coins_4000');
    await record(gone, [p]);
    await h.one(gone, 'select public.delete_my_data()');
    expect(await refund(p.transaction)).toBe('no_owner');
    expect(await balance(me)).toBe(0);
    expect(await h.fails(refund('bad id'))).toBe('22023');
  });
});

describe('accounts', () => {
  it('moves tickets and refund records with a merge; deletion keeps purchases and refunds without an owner', async () => {
    const guest = await h.user({ guest: true });
    const account = await h.user();
    await odds(`(2, 1)`);
    const s = await play(guest, 'trash');
    const t = await ticket(guest, s);
    const p = buy('dice_coins_500');
    await record(guest, [p]);
    await refund(p.transaction);
    const secret = await h.one<string>(guest, 'select public.account_merge_ticket()');
    await h.one(account, 'select public.account_merge($1)', [secret]);
    // The guest's game moved with its ticket: AdMob's later confirmation names the account now.
    expect(await reward(t.ticket, guest)).toBe('mismatch');
    expect(await reward(t.ticket, account)).toBe('rewarded');
    expect(await balance(account)).toBe(25);
    expect(await h.admin(`select owner from private.coin_refunds where transaction = $1`, [p.transaction])).toEqual([{ owner: account }]);
    await h.one(account, 'select public.delete_my_data()');
    expect(await h.admin(`select (select count(*)::int from private.ad_tickets where owner = $1) t, (select owner from private.coin_refunds where transaction = $2) r`, [account, p.transaction])).toEqual([{ t: 0, r: null }]);
  });
});

describe('migration', () => {
  it('refuses to roll back once its records exist', async () => {
    // The tests above left tickets, wheel coins and refunds behind.
    expect(await h.fails(db.exec(rollback(FILE)))).toBe('55000');
    expect(await h.admin(`select to_regprocedure('public.coin_refund_record(text,text)') f`)).not.toEqual([{ f: null }]);
  });

  it('rolls back to the earlier definitions on a clean database and applies again', async () => {
    const fresh = await database();
    const fh = helpers(fresh);
    const fns = ['private.coins_for_play', 'public.coins_mine', 'public.ad_reward', 'public.coin_purchases_record', 'private.merge_economy', 'private.delete_economy'];
    const now = await fh.defs(fns);
    for (const m of MIGRATIONS.filter((m) => m > FILE).reverse()) await fresh.exec(rollback(m));
    const after = await fh.defs(fns);
    await fresh.exec(rollback(FILE));
    const before = await database('20261228000000');
    expect(await fh.defs([...fns, 'public.ad_offer', 'public.ad_ticket', 'public.ad_status'])).toBe(await helpers(before).defs([...fns, 'public.ad_offer', 'public.ad_ticket', 'public.ad_status']));
    expect(await fh.admin(`select category from private.shop_prices order by category`)).toEqual(await helpers(before).admin(`select category from private.shop_prices order by category`));
    expect(await fh.admin(`select product from private.coin_packages order by coins`)).toEqual([
      { product: 'prost_coins_500' }, { product: 'prost_coins_1500' }, { product: 'prost_coins_4000' }, { product: 'prost_coins_10000' },
    ]);
    await before.close();
    await fresh.exec(migration(FILE));
    expect(await fh.defs(fns)).toBe(after);
    for (const m of MIGRATIONS.filter((m) => m > FILE)) await fresh.exec(migration(m));
    expect(await fh.defs(fns)).toBe(now);
    await fresh.close();
  }, 120_000);
});
