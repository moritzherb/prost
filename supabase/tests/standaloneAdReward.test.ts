import type { PGlite } from '@electric-sql/pglite';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { database, helpers, migration, MIGRATIONS, rollback } from './pg';

/* supabase/migrations/20270102000000_standalone_ad_reward.sql: 5 Dice Coins per verified standalone ad. */

const FILE = '20270102000000_standalone_ad_reward.sql';
let db: PGlite;
let h: ReturnType<typeof helpers>;

type CoinTicket = { ticket: string; coins: number; confirmed: boolean; refused: string | null };
type Offer = { enabled: boolean; coins: number | null; limit: number; left: number };

const ads = (on: boolean) => h.admin(`update private.ad_rules set enabled = $1`, [on]);
const offer = (who: string) => h.one<Offer>(who, 'select public.ad_coins_offer()');
const coinTicket = (who: string) => h.one<CoinTicket>(who, 'select public.ad_coins_ticket()');
const reward = (t: string, who: string, txn = randomUUID()) => h.service<string>('select public.ad_reward($1, $2, $3)', [t, who, txn]);
const paid = (who: string) =>
  h.admin<{ amount: number }>(`select amount from private.coin_ledger where owner = $1 and kind = 'ad' order by id`, [who]).then((r) => r.map((x) => x.amount));
const balance = async (who: string) => (await h.one<{ balance: number }>(who, 'select public.coins_mine()')).balance;

beforeAll(async () => {
  db = await database('20270103');
  h = helpers(db);
});
afterAll(() => db.close());

describe('standalone shop ad reward: 5 Dice Coins', () => {
  it('sets 5 in ad_rules and leaves rewarded ads off', async () => {
    expect(await h.admin(`select enabled, standalone_coins, standalone_daily from private.ad_rules`)).toEqual([
      { enabled: false, standalone_coins: 5, standalone_daily: 3 },
    ]);
    const me = await h.user();
    expect(await offer(me)).toMatchObject({ enabled: false, coins: 5, limit: 3, left: 3 });
    expect(await h.fails(h.as(me, 'select public.ad_coins_ticket()'))).toBe('55000');
  });

  it('pays exactly 5 for each verified ad, 3 a UTC day, 15 in all', async () => {
    await ads(true);
    const me = await h.user();
    expect(await offer(me)).toMatchObject({ enabled: true, coins: 5, left: 3 });
    for (let i = 0; i < 3; i++) {
      const t = await coinTicket(me);
      expect(t.coins).toBe(5);
      expect(await reward(t.ticket, me)).toBe('rewarded');
      expect((await offer(me)).left).toBe(2 - i);
    }
    expect(await paid(me)).toEqual([5, 5, 5]);
    expect(await balance(me)).toBe(15);
    expect(await h.fails(h.as(me, 'select public.ad_coins_ticket()'))).toBe('54000');
    // A ticket opened before the limit and confirmed after it pays nothing.
    const [late] = await h.admin<{ id: string }>(`insert into private.ad_coin_tickets (owner, coins, expires_at) values ($1, 5, now() + interval '1 hour') returning id`, [me]);
    expect(await reward(late.id, me)).toBe('limit');
    expect(await balance(me)).toBe(15);
    // 00:00 UTC: three more.
    await h.admin(`update private.ad_coin_tickets set utc_day = utc_day - 1 where owner = $1 and utc_day is not null`, [me]);
    expect((await offer(me)).left).toBe(3);
    expect(await reward((await coinTicket(me)).ticket, me)).toBe('rewarded');
    expect(await paid(me)).toEqual([5, 5, 5, 5]);
  });

  it('pays nothing and keeps the allowance for failed, unverified or repeated callbacks', async () => {
    await ads(true);
    const me = await h.user();
    const closed = await coinTicket(me);
    await h.admin(`update private.ad_coin_tickets set expires_at = now() - interval '1 second' where id = $1`, [closed.ticket]);
    expect(await reward(closed.ticket, me)).toBe('expired');
    const t = await coinTicket(me);
    expect(await reward(t.ticket, await h.user())).toBe('mismatch');
    expect(await reward(randomUUID(), me)).toBe('unknown');
    expect((await offer(me)).left).toBe(3);
    expect(await paid(me)).toEqual([]);
    // The same ad confirmed again, with the same or another transaction id: paid once.
    const txn = randomUUID();
    expect(await reward(t.ticket, me, txn)).toBe('rewarded');
    expect(await reward(t.ticket, me, txn)).toBe('duplicate');
    expect(await reward(t.ticket, me)).toBe('duplicate');
    expect(await paid(me)).toEqual([5]);
    expect((await offer(me)).left).toBe(2);
  });

  it('takes the amount from the server only', async () => {
    await ads(true);
    const me = await h.user();
    // The phone cannot name an amount, change the rules or write a ticket.
    expect(await h.fails(h.as(me, 'select public.ad_coins_ticket(50)'))).toBe('42883');
    expect(await h.fails(h.as(me, 'update private.ad_rules set standalone_coins = 500'))).toBe('42501');
    expect(await h.fails(h.as(me, `insert into private.ad_coin_tickets (owner, coins, expires_at) values (auth.uid(), 500, now() + interval '1 hour')`))).toBe('42501');
    const t = await coinTicket(me);
    expect(await reward(t.ticket, me)).toBe('rewarded');
    expect(await paid(me)).toEqual([5]);
  });

  it('rolls back to an empty amount and applies again', async () => {
    const fresh = await database();
    const fh = helpers(fresh);
    for (const m of MIGRATIONS.filter((m) => m > FILE).reverse()) await fresh.exec(rollback(m));
    await fresh.exec(rollback(FILE));
    expect(await fh.admin(`select standalone_coins from private.ad_rules`)).toEqual([{ standalone_coins: null }]);
    await fresh.exec(migration(FILE));
    expect(await fh.admin(`select standalone_coins from private.ad_rules`)).toEqual([{ standalone_coins: 5 }]);
    await fresh.close();
  }, 120_000);
});
