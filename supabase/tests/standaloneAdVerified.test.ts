import type { PGlite } from '@electric-sql/pglite';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { database, helpers, migration, MIGRATIONS, rollback } from './pg';

/* supabase/migrations/20270103000000_standalone_ad_verified.sql: the standalone shop ad is for verified accounts only. */

const FILE = '20270103000000_standalone_ad_verified.sql';
let db: PGlite;
let h: ReturnType<typeof helpers>;

type CoinTicket = { ticket: string; coins: number };
type Offer = { enabled: boolean; verified: boolean; coins: number | null; left: number };

const offer = (who: string) => h.one<Offer>(who, 'select public.ad_coins_offer()');
const coinTicket = (who: string) => h.one<CoinTicket>(who, 'select public.ad_coins_ticket()');
const reward = (t: string, who: string, txn = randomUUID()) => h.service<string>('select public.ad_reward($1, $2, $3)', [t, who, txn]);
const paid = (who: string, kind: string) =>
  h.admin<{ amount: number }>(`select amount from private.coin_ledger where owner = $1 and kind = $2 order by id`, [who, kind]).then((r) => r.map((x) => x.amount));
/** A standalone ticket written straight into the table, as one opened before this migration. */
const oldTicket = (who: string) =>
  h.admin<{ id: string }>(`insert into private.ad_coin_tickets (owner, coins, expires_at) values ($1, 5, now() + interval '1 hour') returning id`, [who]).then((r) => r[0].id);
const verify = async (who: string, how: 'email' | 'apple' | 'google') => {
  if (how === 'email') await h.admin(`update auth.users set email_confirmed_at = now() where id = $1`, [who]);
  await h.admin(`insert into auth.identities (user_id, provider) values ($1, $2)`, [who, how]);
};
async function play(who: string) {
  const s = await h.one<string>(who, 'select public.session_open($1, false)', ['trash']);
  await db.exec(`
    update private.game_sessions set started_at = started_at - interval '1800 seconds', opened_at = opened_at - interval '1800 seconds' where id = '${s}';
    update private.session_seats set joined_at = joined_at - interval '1800 seconds' where session = '${s}';
  `);
  await h.one<number>(who, 'select public.session_finish($1, $2)', [s, true]);
  return s;
}

beforeAll(async () => {
  db = await database();
  h = helpers(db);
  await h.admin(`update private.ad_rules set enabled = true`);
});
afterAll(() => db.close());

describe('standalone shop ad: verified accounts only', () => {
  it('refuses guests and accounts with an unconfirmed email address', async () => {
    const guest = await h.user({ guest: true });
    const unconfirmed = await h.user();
    await h.admin(`insert into auth.identities (user_id, provider) values ($1, 'email')`, [unconfirmed]);
    for (const who of [guest, unconfirmed]) {
      expect(await offer(who)).toMatchObject({ enabled: true, verified: false, coins: 5, left: 3 });
      expect(await h.fails(h.as(who, 'select public.ad_coins_ticket()'))).toBe('P0003');
      expect(await h.admin(`select count(*)::int n from private.ad_coin_tickets where owner = $1`, [who])).toEqual([{ n: 0 }]);
      expect(await paid(who, 'ad')).toEqual([]);
    }
  });

  it('pays 5 a verified ad to confirmed email, Apple and Google accounts, 3 a UTC day', async () => {
    for (const how of ['email', 'apple', 'google'] as const) {
      const me = await h.user();
      await verify(me, how);
      expect(await offer(me)).toMatchObject({ enabled: true, verified: true, coins: 5, left: 3 });
      for (let i = 0; i < 3; i++) expect(await reward((await coinTicket(me)).ticket, me)).toBe('rewarded');
      expect(await paid(me, 'ad')).toEqual([5, 5, 5]);
      expect(await h.fails(h.as(me, 'select public.ad_coins_ticket()'))).toBe('54000');
    }
  });

  it('pays nothing for a standalone ticket of an account that is not verified, and keeps its allowance', async () => {
    const guest = await h.user({ guest: true });
    const t = await oldTicket(guest);
    expect(await reward(t, guest)).toBe('unverified');
    expect(await h.admin(`select refused, utc_day from private.ad_coin_tickets where id = $1`, [t])).toEqual([{ refused: 'unverified', utc_day: null }]);
    expect(await reward(t, guest)).toBe('duplicate');
    expect(await paid(guest, 'ad')).toEqual([]);
    expect((await offer(guest)).left).toBe(3);
  });

  it('opens the offer once a guest upgrades to a verified account, with the full day left', async () => {
    const me = await h.user({ guest: true });
    expect(await reward(await oldTicket(me), me)).toBe('unverified');
    await h.admin(`update auth.users set is_anonymous = false, email = $2 where id = $1`, [me, `${me.slice(0, 8)}@example.com`]);
    await verify(me, 'google');
    expect(await offer(me)).toMatchObject({ verified: true, left: 3 });
    for (let i = 0; i < 3; i++) expect(await reward((await coinTicket(me)).ticket, me)).toBe('rewarded');
    expect(await paid(me, 'ad')).toEqual([5, 5, 5]);
  });

  it('leaves the Wheel of Luck and game coins open to accounts that are not verified', async () => {
    const me = await h.user();
    const games = (await paid(me, 'game')).length;
    for (let i = 0; i < 4; i++) {
      const w = await h.one<{ ticket: string }>(me, 'select public.ad_ticket($1)', [await play(me)]);
      expect(await reward(w.ticket, me)).toBe('rewarded');
    }
    expect(await paid(me, 'wheel')).toHaveLength(4);
    expect((await paid(me, 'game')).length).toBe(games + 4);
    expect(await h.fails(h.as(me, 'select public.ad_coins_ticket()'))).toBe('P0003');
  });

  it('refuses to roll back once an ad was refused as unverified', async () => {
    expect(await h.fails(db.exec(rollback(FILE)))).toBe('55000');
  });

  it('rolls back to the earlier definitions on a clean database and applies again', async () => {
    const fresh = await database();
    const fh = helpers(fresh);
    const fns = ['public.ad_coins_offer', 'public.ad_coins_ticket', 'public.ad_reward'];
    const now = await fh.defs(fns);
    for (const m of MIGRATIONS.filter((m) => m > FILE).reverse()) await fresh.exec(rollback(m));
    const after = await fh.defs(fns);
    await fresh.exec(rollback(FILE));
    const before = await database('20270103');
    const bh = helpers(before);
    expect(await fh.defs(fns)).toBe(await bh.defs(fns));
    const check = `select pg_get_constraintdef(oid) d from pg_constraint where conname = 'ad_coin_tickets_refused_check'`;
    expect(await fh.admin(check)).toEqual(await bh.admin(check));
    await before.close();
    await fresh.exec(migration(FILE));
    expect(await fh.defs(fns)).toBe(after);
    for (const m of MIGRATIONS.filter((m) => m > FILE)) await fresh.exec(migration(m));
    expect(await fh.defs(fns)).toBe(now);
    await fresh.close();
  }, 120_000);
});
