import type { PGlite } from '@electric-sql/pglite';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { database, helpers, migration, rollback } from './pg';

/*
 * supabase/migrations/20270107000000_reward_claims.sql: a finished game's coins wait until the
 * player collects them or AdMob confirms the game's ad. One connection here; the races run on a
 * real server in supabase/concurrency/run.sh.
 */

const FILE = '20270107000000_reward_claims.sql';
let db: PGlite;
let h: ReturnType<typeof helpers>;

type Ticket = { ticket: string; base: number; multiplier: number; bonus: number; confirmed: boolean; refused: string | null; balance: number };
type Waiting = { session: string; game: string; coins: number; day: number | null; waiting: true; ads: boolean; odds: { multiplier: number; weight: number }[]; ticket: Ticket | null };
type List = { balance: number; rewards: Waiting[] };

const waiting = (who: string) => h.one<List>(who, 'select public.rewards_waiting()');
const collect = (who: string, ...sessions: string[]) => h.one<{ paid: number; balance: number }>(who, 'select public.rewards_collect($1)', [sessions]);
const ticket = (who: string, session: string) => h.one<Ticket>(who, 'select public.ad_ticket($1)', [session]);
const status = (who: string, t: string) => h.one<Ticket>(who, 'select public.ad_status($1)', [t]);
/** AdMob's confirmation, as the Edge Function passes it on after checking Google's signature. */
const confirm = (t: string, who: string, txn = randomUUID()) => h.service<string>('select public.ad_reward($1, $2, $3)', [t, who, txn]);
const balance = async (who: string) => (await h.one<{ balance: number }>(who, 'select public.coins_mine()')).balance;
const ledger = (who: string) => h.admin<{ kind: string; amount: number }>(`select kind, amount from private.coin_ledger where owner = $1 order by id`, [who]).then((r) => r.map((x) => `${x.kind} ${x.amount}`));
const odds = (values: string) => db.exec(`delete from private.wheel_odds; insert into private.wheel_odds values ${values}`);
const inconsistent = (d = h) => d.admin(`select owner from private.coin_wallets w where balance <> (select coalesce(sum(amount), 0) from private.coin_ledger l where l.owner = w.owner)`);

async function play(who: string, game = 'trash', x = h) {
  const s = await x.one<string>(who, 'select public.session_open($1, false)', [game]);
  await x.admin(`update private.game_sessions set started_at = started_at - interval '1800 seconds', opened_at = opened_at - interval '1800 seconds' where id = $1`, [s]);
  await x.admin(`update private.session_seats set joined_at = joined_at - interval '1800 seconds' where session = $1`, [s]);
  await x.one(who, 'select public.session_finish($1, true)', [s]);
  return s;
}

beforeAll(async () => {
  db = await database();
  h = helpers(db);
}, 60_000);
afterAll(() => db.close());
beforeEach(async () => {
  await h.admin(`update private.ad_rules set enabled = true, ticket_minutes = 60`);
  await odds('(2, 50), (3, 30), (5, 20)');
});

describe('a finished game', () => {
  it('sets its coins aside and leaves the wallet alone', async () => {
    const me = await h.user();
    const s = await play(me);
    expect(await waiting(me)).toEqual({
      balance: 0,
      rewards: [{ session: s, game: 'trash', coins: 10, day: 5, waiting: true, ads: true, odds: [{ multiplier: 2, weight: 50 }, { multiplier: 3, weight: 30 }, { multiplier: 5, weight: 20 }], ticket: null }],
    });
    expect(await h.one(me, 'select public.game_reward($1)', [s])).toEqual((await waiting(me)).rewards[0]);
    expect(await ledger(me)).toEqual([]);
  });

  it('gives the day bonus to one game, collected or not', async () => {
    const me = await h.user();
    const [a, b] = [await play(me), await play(me)];
    expect((await waiting(me)).rewards.map((r) => r.day).sort()).toEqual([5, null]);
    await collect(me, a, b);
    await play(me);
    expect((await waiting(me)).rewards.map((r) => r.day)).toEqual([null]);
  });

  it('reported again, before or after collecting, adds nothing', async () => {
    const me = await h.user();
    const s = await play(me);
    await h.one(me, 'select public.session_finish($1, true)', [s]);
    expect((await waiting(me)).rewards).toHaveLength(1);
    await collect(me, s);
    await h.one(me, 'select public.session_finish($1, true)', [s]);
    expect((await waiting(me)).rewards).toEqual([]);
    expect(await balance(me)).toBe(15);
  });

  it('keeps the amount it was earned with when the rules change', async () => {
    const me = await h.user();
    const s = await play(me);
    await h.admin(`update private.coin_rules set medium_game = 1`);
    expect(await collect(me, s)).toEqual({ paid: 15, balance: 15 });
    await h.admin(`update private.coin_rules set medium_game = 10`);
  });
});

describe('collecting', () => {
  it('pays once, however often it is asked', async () => {
    const me = await h.user();
    const s = await play(me);
    expect(await collect(me, s)).toEqual({ paid: 15, balance: 15 });
    expect(await collect(me, s)).toEqual({ paid: 0, balance: 15 });
    expect(await collect(me, s, s)).toEqual({ paid: 0, balance: 15 });
    expect(await ledger(me)).toEqual(['game 10', 'day 5']);
    expect(await h.one(me, 'select public.game_reward($1)', [s])).toMatchObject({ coins: 10, day: 5 });
  });

  it('takes several at once', async () => {
    const me = await h.user();
    const all = [await play(me), await play(me), await play(me, 'speed')];
    expect(await collect(me, ...all)).toEqual({ paid: 30, balance: 30 });
    expect((await waiting(me)).rewards).toEqual([]);
  });

  it("never pays another player's reward, an unknown one, or a signed-out caller", async () => {
    const me = await h.user();
    const other = await h.user();
    const s = await play(me);
    expect(await collect(other, s, randomUUID())).toEqual({ paid: 0, balance: 0 });
    expect((await waiting(other)).rewards).toEqual([]);
    expect((await waiting(me)).rewards).toHaveLength(1);
    expect(await h.fails(h.as(null, 'select public.rewards_collect($1)', [[s]]))).toBe('42501');
    expect(await h.fails(h.as(null, 'select public.rewards_waiting()'))).toBe('42501');
    expect(await h.fails(collect(me))).toBe('22023');
    expect(await h.fails(collect(me, ...Array(51).fill(s)))).toBe('22023');
  });

  it('cannot be reached or changed around the functions', async () => {
    const me = await h.user();
    const s = await play(me);
    expect(await h.fails(h.as(me, 'select * from private.game_rewards'))).toBe('42501');
    expect(await h.fails(h.as(me, 'update private.game_rewards set coins = 1000'))).toBe('42501');
    expect(await h.fails(h.as(me, 'select private.reward_pay($1, $2)', [me, s]))).toBe('42501');
    expect(await h.fails(h.as(me, 'select public.ad_reward($1, $2, $3)', [randomUUID(), me, 'x']))).toBe('42501');
  });
});

describe('the ad', () => {
  it.each([[2, 20], [3, 30], [5, 50]])('x%i pays base times multiplier in total: %i for 10', async (m, total) => {
    const me = await h.user();
    await collect(me, await play(me)); // the day bonus is out of the way
    await odds(`(${m}, 1)`);
    const s = await play(me);
    const t = await ticket(me, s);
    expect(t).toMatchObject({ base: 10, multiplier: m, confirmed: false });
    expect(await balance(me)).toBe(15);
    expect(await confirm(t.ticket, me)).toBe('rewarded');
    expect(await balance(me)).toBe(15 + total);
    expect((await waiting(me)).rewards).toEqual([]);
    expect(await status(me, t.ticket)).toMatchObject({ confirmed: true, refused: null, balance: 15 + total });
  });

  it('pays the day bonus with it, not multiplied', async () => {
    const me = await h.user();
    await odds('(3, 1)');
    const t = await ticket(me, await play(me));
    await confirm(t.ticket, me);
    expect(await ledger(me)).toEqual(['game 10', 'day 5', 'wheel 20']);
  });

  it('opened, skipped or never confirmed leaves the reward to collect; the roll stays', async () => {
    const me = await h.user();
    const s = await play(me);
    const t = await ticket(me, s);
    expect((await waiting(me)).rewards[0].ticket).toMatchObject({ ticket: t.ticket, confirmed: false });
    await odds('(5, 1)');
    expect(await ticket(me, s)).toMatchObject({ ticket: t.ticket, multiplier: t.multiplier });
    expect(await collect(me, s)).toEqual({ paid: 15, balance: 15 });
  });

  it('confirmed after collecting pays nothing, and says why', async () => {
    const me = await h.user();
    const s = await play(me);
    const t = await ticket(me, s);
    await collect(me, s);
    expect(await confirm(t.ticket, me)).toBe('collected');
    expect(await status(me, t.ticket)).toMatchObject({ refused: 'collected', balance: 15 });
    expect(await confirm(t.ticket, me)).toBe('duplicate');
    expect(await balance(me)).toBe(15);
    expect(await inconsistent()).toEqual([]);
  });

  it('collecting after the ad paid adds nothing', async () => {
    const me = await h.user();
    await odds('(3, 1)');
    const s = await play(me);
    await confirm((await ticket(me, s)).ticket, me);
    expect(await collect(me, s)).toEqual({ paid: 0, balance: 35 });
  });

  it('cannot be opened for a collected reward, nor with ads off', async () => {
    const me = await h.user();
    const s = await play(me);
    await collect(me, s);
    expect(await h.fails(ticket(me, s))).toBe('P0002');
    const s2 = await play(me);
    await h.admin(`update private.ad_rules set enabled = false`);
    expect(await h.fails(ticket(me, s2))).toBe('55000');
    expect((await waiting(me)).rewards[0].ads).toBe(false);
    expect(await collect(me, s2)).toEqual({ paid: 10, balance: 25 });
  });

  it('confirmed too late pays nothing and leaves the reward to collect; replays and strangers get nothing', async () => {
    const me = await h.user();
    const other = await h.user();
    const s = await play(me);
    const t = await ticket(me, s);
    expect(await confirm(t.ticket, other)).toBe('mismatch');
    await h.admin(`update private.ad_tickets set expires_at = now() - interval '1 minute' where id = $1`, [t.ticket]);
    // Another try gives the same roll new time.
    expect((await ticket(me, s)).multiplier).toBe(t.multiplier);
    await h.admin(`update private.ad_tickets set expires_at = now() - interval '1 minute' where id = $1`, [t.ticket]);
    expect(await confirm(t.ticket, me, 'late-1')).toBe('expired');
    expect(await confirm(t.ticket, me, 'late-1')).toBe('duplicate');
    expect(await balance(me)).toBe(0);
    expect(await collect(me, s)).toEqual({ paid: 15, balance: 15 });
    // One ad's transaction never pays a second ticket.
    const t2 = await ticket(me, await play(me));
    expect(await confirm(t2.ticket, me, 'late-1')).toBe('duplicate');
  });

  it('rolls the approved odds: about half x2, never x1', async () => {
    const rows = await h.admin<{ m: number; n: number }>(`select m, count(*)::int n from (select private.wheel_spin() m from generate_series(1, 20000)) s group by m order by m`);
    expect(rows.map((r) => r.m)).toEqual([2, 3, 5]);
    [0.5, 0.3, 0.2].forEach((p, i) => expect(Math.abs(rows[i].n / 20000 - p)).toBeLessThan(0.015));
  });
});

describe('accounts', () => {
  it('a guest signing in to an account loses no waiting reward', async () => {
    const guest = await h.user({ guest: true });
    const account = await h.user();
    await play(guest);
    await play(account);
    const secret = await h.one<string>(guest, 'select public.account_merge_ticket()');
    await h.one(account, 'select public.account_merge($1)', [secret]);
    // Two games at 10 and each wallet's day bonus, as merges kept them before.
    expect(await balance(account)).toBe(30);
    expect((await waiting(account)).rewards).toEqual([]);
    expect(await h.admin(`select 1 from private.game_rewards where owner in ($1, $2)`, [guest, account])).toEqual([]);
    expect(await inconsistent()).toEqual([]);
  });

  it('deleting the data deletes them', async () => {
    const me = await h.user();
    await play(me);
    await h.admin(`select private.delete_economy($1)`, [me]);
    expect(await h.admin(`select 1 from private.game_rewards where owner = $1`, [me])).toEqual([]);
  });
});

it('the rollback pays what still waits, then games pay at once again', async () => {
  const old = await database();
  const o = helpers(old);
  const me = await o.user();
  const first = await play(me, 'trash', o);
  const second = await play(me, 'speed', o);
  const times = await o.admin(`select session, at from private.game_rewards order by at`);
  await old.exec(rollback(FILE));
  const bal = async () => (await o.one<{ balance: number }>(me, 'select public.coins_mine()')).balance;
  expect(await bal()).toBe(20);
  // Each game keeps its own time and only the first shows the day bonus, as if paid at the finish.
  expect(await o.admin(`select substr(source, 6)::uuid as session, at from private.coin_ledger where kind = 'game' order by at`)).toEqual(times);
  expect(await o.one(me, 'select public.game_reward($1)', [first])).toMatchObject({ coins: 10, day: 5 });
  expect(await o.one(me, 'select public.game_reward($1)', [second])).toMatchObject({ coins: 5, day: null });
  await play(me, 'trash', o);
  expect(await bal()).toBe(30);
  // Applied again: what was paid before the migration is not offered a second time.
  await old.exec(migration(FILE));
  expect(await o.one(me, 'select public.rewards_waiting()')).toEqual({ balance: 30, rewards: [] });
  expect(await inconsistent(o)).toEqual([]);
  await old.close();
});

it('the rollback refuses while a newer migration is on record, and changes nothing', async () => {
  const old = await database();
  const o = helpers(old);
  const me = await o.user();
  await play(me, 'trash', o);
  await old.exec(`create schema supabase_migrations; create table supabase_migrations.schema_migrations (version text primary key);
    insert into supabase_migrations.schema_migrations values ('20270107000000'), ('20270108000000')`);
  expect(await o.fails(old.exec(rollback(FILE)))).toBe('55000');
  await old.exec('rollback');
  expect(await o.one(me, 'select public.rewards_waiting()')).toMatchObject({ balance: 0, rewards: [{ coins: 10, day: 5 }] });
  await old.exec(`delete from supabase_migrations.schema_migrations where version = '20270108000000'`);
  await old.exec(rollback(FILE));
  expect((await o.one<{ balance: number }>(me, 'select public.coins_mine()')).balance).toBe(15);
  await old.close();
});
