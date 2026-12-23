import type { PGlite } from '@electric-sql/pglite';
import { randomUUID } from 'node:crypto';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { database, helpers, migration, MIGRATIONS, rollback } from './pg';

/* supabase/migrations/20261226000000_rewarded_ads.sql: rewarded ads and the Wheel of Luck. */

// This file tests the migration as written; 20261228000000_economy_corrections.sql changes it (economyCorrections.test.ts).
const CORRECTED = '20261228000000';

let db: PGlite;
let h: ReturnType<typeof helpers>;

type Ticket = { ticket: string; purpose: string; coins: number | null; expires_at: string };
type Status = { confirmed: boolean; refused: string | null; coins: number | null; multiplier: number | null; balance: number };
type Offer = { coins: number | null; wheel: boolean; left: number | null; next_at: string | null; multiplier: { value: number } | null; odds: { multiplier: number; weight: number }[] | null };

const ticket = (who: string, purpose: string) => h.one<Ticket>(who, 'select public.ad_ticket($1)', [purpose]);
const status = (who: string, t: string) => h.one<Status>(who, 'select public.ad_status($1)', [t]);
const offer = (who: string) => h.one<Offer>(who, 'select public.ad_offer()');
/** AdMob's confirmation, as the Edge Function passes it on after checking Google's signature. */
const reward = (t: string, who: string, txn = randomUUID()) => h.service<string>('select public.ad_reward($1, $2, $3)', [t, who, txn]);
const balance = async (who: string) => (await h.one<{ balance: number }>(who, 'select public.coins_mine()')).balance;
const ledger = (who: string, kind: string) => h.admin<{ amount: number }>(`select amount from private.coin_ledger where owner = $1 and kind = $2 order by id`, [who, kind]).then((r) => r.map((x) => x.amount));
/** Replaces the wheel's odds (one value only: the roll is known). */
const odds = (values: string) => db.exec(`delete from private.wheel_odds; insert into private.wheel_odds values ${values}`);
const rules = (set: string) => h.admin(`update private.ad_rules set ${set}`);
const ON = `ad_coins = 20, daily_limit = 3, cooldown_seconds = 0, wheel = true, multiplier_hours = 24, ticket_minutes = 60`;
const consistent = () =>
  h.admin(`select owner from private.coin_wallets w where balance <> (select coalesce(sum(amount), 0) from private.coin_ledger l where l.owner = w.owner)`);

const open = (who: string, game: string) => h.one<string>(who, 'select public.session_open($1, false)', [game]);
async function play(who: string, game: string) {
  const s = await open(who, game);
  await db.exec(`
    update private.game_sessions set started_at = started_at - interval '1800 seconds', opened_at = opened_at - interval '1800 seconds' where id = '${s}';
    update private.session_seats set joined_at = joined_at - interval '1800 seconds' where session = '${s}';
  `);
  await h.one<number>(who, 'select public.session_finish($1, $2)', [s, true]);
}

beforeAll(async () => {
  db = await database(CORRECTED);
  h = helpers(db);
}, 60_000);

beforeEach(async () => {
  await rules(ON);
  await odds(`(1, 40), (2, 30), (3, 20), (5, 10)`);
});

describe('off until decided', () => {
  it('starts with no ad reward, no limit, no wheel and the approved odds', async () => {
    const fresh = await database(CORRECTED);
    const fh = helpers(fresh);
    const me = await fh.user();
    expect(await fh.one(me, 'select public.ad_offer()')).toEqual({ coins: null, wheel: false, left: null, next_at: null, multiplier: null, odds: null });
    expect(await fh.fails(fh.one(me, `select public.ad_ticket('coins')`))).toBe('55000');
    expect(await fh.fails(fh.one(me, `select public.ad_ticket('wheel')`))).toBe('55000');
    expect(await fh.admin(`select multiplier, weight from private.wheel_odds order by multiplier`)).toEqual([
      { multiplier: 1, weight: 40 }, { multiplier: 2, weight: 30 }, { multiplier: 3, weight: 20 }, { multiplier: 5, weight: 10 },
    ]);
    await fresh.close();
  });

  it('keeps each kind off while one of its values is missing', async () => {
    const me = await h.user();
    await rules('ad_coins = null');
    expect(await h.fails(ticket(me, 'coins'))).toBe('55000');
    expect((await ticket(me, 'wheel')).purpose).toBe('wheel');
    await rules(ON);
    await rules(`multiplier_hours = null`);
    expect(await h.fails(ticket(me, 'wheel'))).toBe('55000');
    await rules(ON);
    await rules(`daily_limit = null`);
    expect(await h.fails(ticket(me, 'coins'))).toBe('55000');
    expect(await h.fails(ticket(me, 'nonsense'))).toBe('22023');
  });
});

describe('coins for an ad', () => {
  it('says the reward before the ad and pays it once AdMob confirms', async () => {
    const me = await h.user();
    const t = await ticket(me, 'coins');
    expect(t.coins).toBe(20);
    expect(await ticket(me, 'coins')).toEqual(t); // the open ticket again, not a second one
    expect(await status(me, t.ticket)).toMatchObject({ confirmed: false, balance: 0 });
    expect(await reward(t.ticket, me, 'txn-1')).toBe('rewarded');
    expect(await status(me, t.ticket)).toMatchObject({ confirmed: true, refused: null, coins: 20, balance: 20 });
    expect(await ledger(me, 'ad')).toEqual([20]);
  });

  it('pays the amount the offer showed, even if the rule changes before the confirmation', async () => {
    const me = await h.user();
    const t = await ticket(me, 'coins');
    await rules('ad_coins = 5');
    await reward(t.ticket, me);
    expect(await balance(me)).toBe(20);
  });

  it('pays nothing for a replayed callback, a second transaction for one ticket, another user or an unknown ticket', async () => {
    const me = await h.user();
    const other = await h.user();
    const t = await ticket(me, 'coins');
    expect(await reward(t.ticket, other, 'txn-a')).toBe('mismatch');
    expect(await reward(randomUUID(), me, 'txn-b')).toBe('unknown');
    expect(await reward(t.ticket, me, 'txn-c')).toBe('rewarded');
    expect(await reward(t.ticket, me, 'txn-c')).toBe('duplicate');
    expect(await reward(t.ticket, me, 'txn-d')).toBe('duplicate');
    // A transaction id already used pays nothing on another ticket.
    const t2 = await ticket(me, 'coins');
    expect(await reward(t2.ticket, me, 'txn-c')).toBe('duplicate');
    expect(await balance(me)).toBe(20);
    expect(await balance(other)).toBe(0);
    expect(await h.fails(reward(t2.ticket, me, 'bad transaction id'))).toBe('22023');
  });

  it('pays nothing for a ticket confirmed after it expired', async () => {
    const me = await h.user();
    const t = await ticket(me, 'coins');
    await h.admin(`update private.ad_tickets set expires_at = now() - interval '1 minute' where id = $1`, [t.ticket]);
    expect(await reward(t.ticket, me)).toBe('expired');
    expect(await balance(me)).toBe(0);
    expect((await offer(me)).left).toBe(3);
  });

  it('keeps to the daily limit, also when two tickets are confirmed after the last place', async () => {
    const me = await h.user();
    await rules('daily_limit = 2');
    await reward((await ticket(me, 'coins')).ticket, me);
    const coinT = await ticket(me, 'coins');
    const wheelT = await ticket(me, 'wheel');
    expect(await reward(coinT.ticket, me)).toBe('rewarded');
    expect(await reward(wheelT.ticket, me)).toBe('limit');
    expect(await h.fails(ticket(me, 'coins'))).toBe('54000');
    expect((await offer(me)).left).toBe(0);
    expect(await balance(me)).toBe(40);
  });

  it('waits the cooldown between two ads', async () => {
    const me = await h.user();
    await rules('cooldown_seconds = 600');
    const t = await ticket(me, 'coins');
    await reward(t.ticket, me);
    expect(await h.fails(ticket(me, 'coins'))).toBe('54000');
    expect((await offer(me)).next_at).not.toBeNull();
    await h.admin(`update private.ad_tickets set rewarded_at = rewarded_at - interval '601 seconds' where owner = $1`, [me]);
    expect((await ticket(me, 'coins')).ticket).not.toBe(t.ticket);
  });

  it('cannot be paid, read or changed from a modified phone', async () => {
    const me = await h.user();
    const t = await ticket(me, 'coins');
    expect(await h.fails(h.one(me, 'select public.ad_reward($1, $2, $3)', [t.ticket, me, 'txn-x']))).toBe('42501');
    expect(await h.fails(h.as(null, 'select public.ad_reward($1, $2, $3)', [t.ticket, me, 'txn-y']))).toBe('42501');
    expect(await h.fails(h.one(me, `select public.ad_ticket('coins', 500)`))).toBe('42883');
    for (const table of ['ad_rules', 'wheel_odds', 'ad_tickets', 'coin_multipliers']) {
      expect(await h.fails(h.as(me, `select * from private.${table}`))).toBe('42501');
    }
    expect(await h.fails(h.as(me, `select private.wheel_spin()`))).toBe('42501');
    expect(await h.fails(h.as(null, 'select public.ad_offer()'))).toBe('42501');
    const other = await h.user();
    expect(await h.fails(status(other, t.ticket))).toBe('P0002');
    expect(await balance(me)).toBe(0);
  });
});

describe('the wheel', () => {
  it('rolls on the server with the approved odds', async () => {
    const rows = await h.admin<{ m: number; n: number }>(`select m, count(*)::int n from (select private.wheel_spin() m from generate_series(1, 20000)) s group by m order by m`);
    const share = Object.fromEntries(rows.map((r) => [r.m, r.n / 20000]));
    expect(Object.keys(share)).toEqual(['1', '2', '3', '5']);
    // 20,000 spins: about 0.35 to 0.4 percentage points is one standard deviation; allowed 1.5 points.
    expect(Math.abs(share[1] - 0.4)).toBeLessThan(0.015);
    expect(Math.abs(share[2] - 0.3)).toBeLessThan(0.015);
    expect(Math.abs(share[3] - 0.2)).toBeLessThan(0.015);
    expect(Math.abs(share[5] - 0.1)).toBeLessThan(0.015);
  });

  it('rolls once per confirmed ad; the phone only reads the result', async () => {
    const me = await h.user();
    await odds(`(3, 1)`);
    const t = await ticket(me, 'wheel');
    expect(t.coins).toBeNull();
    expect(await reward(t.ticket, me)).toBe('rewarded');
    const first = await status(me, t.ticket);
    expect(first.multiplier).toBe(3);
    await odds(`(5, 1)`);
    expect(await reward(t.ticket, me)).toBe('duplicate');
    expect(await status(me, t.ticket)).toEqual(first);
    expect((await offer(me)).multiplier).toMatchObject({ value: 3 });
    // Multipliers don't stack: no new wheel while one waits.
    expect(await h.fails(ticket(me, 'wheel'))).toBe('55000');
    expect(await balance(me)).toBe(0);
  });

  it('multiplies the next paying game only, never the day bonus, and is used once', async () => {
    const me = await h.user();
    await odds(`(3, 1)`);
    await reward((await ticket(me, 'wheel')).ticket, me);
    await play(me, 'who-drinks'); // a session-length game pays no game coins (E5): the multiplier waits
    expect((await offer(me)).multiplier).toMatchObject({ value: 3 });
    await play(me, 'trash'); // medium: 10, x3 adds 20
    expect(await ledger(me, 'game')).toEqual([10]);
    expect(await ledger(me, 'wheel')).toEqual([20]);
    expect(await ledger(me, 'day')).toEqual([5]);
    expect((await offer(me)).multiplier).toBeNull();
    await play(me, 'trash');
    expect(await ledger(me, 'wheel')).toEqual([20]);
    expect(await balance(me)).toBe(45);
    expect(await consistent()).toEqual([]);
  });

  it('x1 leaves nothing waiting, and an expired multiplier pays nothing', async () => {
    const me = await h.user();
    await odds(`(1, 1)`);
    await reward((await ticket(me, 'wheel')).ticket, me);
    expect((await offer(me)).multiplier).toBeNull();
    await odds(`(2, 1)`);
    await reward((await ticket(me, 'wheel')).ticket, me);
    await h.admin(`update private.coin_multipliers set expires_at = now() - interval '1 minute' where owner = $1`, [me]);
    await play(me, 'trash');
    expect(await ledger(me, 'wheel')).toEqual([]);
  });
});

describe('accounts', () => {
  it('merges tickets and a waiting multiplier, never two multipliers', async () => {
    await odds(`(2, 1)`);
    const guest = await h.user({ guest: true });
    const account = await h.user();
    await reward((await ticket(guest, 'wheel')).ticket, guest);
    await reward((await ticket(guest, 'coins')).ticket, guest);
    const secret = await h.one<string>(guest, 'select public.account_merge_ticket()');
    await h.one(account, 'select public.account_merge($1)', [secret]);
    expect((await offer(account)).multiplier).toMatchObject({ value: 2 });
    expect(await balance(account)).toBe(20);
    expect((await offer(account)).left).toBe(1);

    const guest2 = await h.user({ guest: true });
    await odds(`(5, 1)`);
    await reward((await ticket(guest2, 'wheel')).ticket, guest2);
    const secret2 = await h.one<string>(guest2, 'select public.account_merge_ticket()');
    await h.one(account, 'select public.account_merge($1)', [secret2]);
    expect((await offer(account)).multiplier).toMatchObject({ value: 2 });
    expect(await h.admin(`select count(*)::int n from private.coin_multipliers where owner in ($1, $2)`, [account, guest2])).toEqual([{ n: 1 }]);
    expect(await consistent()).toEqual([]);
  });

  it('"Delete my data" removes tickets and multipliers', async () => {
    await odds(`(2, 1)`);
    const me = await h.user();
    await reward((await ticket(me, 'wheel')).ticket, me);
    await h.one(me, 'select public.delete_my_data()');
    expect(await h.admin(`select (select count(*)::int from private.ad_tickets where owner = $1) t, (select count(*)::int from private.coin_multipliers where owner = $1) m`, [me])).toEqual([{ t: 0, m: 0 }]);
  });
});

describe('migration', () => {
  it('rolls back (ad coins and bonuses leave the wallet) and applies again', async () => {
    const me = await h.user();
    await reward((await ticket(me, 'coins')).ticket, me);
    await play(me, 'trash');
    // A rollback undoes the newest migration: later ones go first, as in a real downgrade.
    for (const m of MIGRATIONS.filter((m) => m > '20261226000000_rewarded_ads.sql' && m < CORRECTED).reverse()) await db.exec(rollback(m));
    const fns = ['private.coins_for_play', 'private.merge_economy', 'private.delete_economy'];
    const now = await h.defs(fns);
    const before = await database('20261226000000');
    const old = await helpers(before).defs(fns);
    await before.close();
    await db.exec(rollback('20261226000000_rewarded_ads.sql'));
    expect(await h.defs(fns)).toBe(old);
    expect(await balance(me)).toBe(15);
    expect(await consistent()).toEqual([]);
    await db.exec(migration('20261226000000_rewarded_ads.sql'));
    expect(await h.defs(fns)).toBe(now);
  }, 120_000);
});
