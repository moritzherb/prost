import type { PGlite } from '@electric-sql/pglite';
import { randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import { database, helpers, migration, MIGRATIONS, rollback } from './pg';

/* supabase/migrations/20270101000000_owner_decisions.sql: the owner's final Phase 5 decisions. */

const FILE = '20270101000000_owner_decisions.sql';
let db: PGlite;
let h: ReturnType<typeof helpers>;

type Ticket = { ticket: string; session: string; base: number; multiplier: number; bonus: number; confirmed: boolean; refused: string | null };
type CoinTicket = { ticket: string; coins: number; expires_at: string; confirmed: boolean; refused: string | null; balance: number };
type Offer = { enabled: boolean; coins: number | null; limit: number; left: number; resets_at: string };
type Challenge = { id: string; period: string; metric: string; target: number; progress: number; coins: number; claimed: boolean; ends_at: string };

const balance = async (who: string) => (await h.one<{ balance: number }>(who, 'select public.coins_mine()')).balance;
const ledger = (who: string, kind: string) => h.admin<{ amount: number }>(`select amount from private.coin_ledger where owner = $1 and kind = $2 order by id`, [who, kind]).then((r) => r.map((x) => x.amount));
const consistent = () =>
  h.admin(`select owner from private.coin_wallets w where balance <> (select coalesce(sum(amount), 0) from private.coin_ledger l where l.owner = w.owner)`);
const ads = (on: boolean) => h.admin(`update private.ad_rules set enabled = $1`, [on]);
/** A test amount for the standalone ad: the real one is the owner's decision (empty in the migration). */
const STANDALONE = 20;
const standalone = (coins: number | null) => h.admin(`update private.ad_rules set standalone_coins = $1`, [coins]);
const ticket = (who: string, session: string) => h.one<Ticket>(who, 'select public.ad_ticket($1)', [session]);
const reward = (t: string, who: string, txn = randomUUID()) => h.service<string>('select public.ad_reward($1, $2, $3)', [t, who, txn]);
const offer = (who: string) => h.one<Offer>(who, 'select public.ad_coins_offer()');
const coinTicket = (who: string) => h.one<CoinTicket>(who, 'select public.ad_coins_ticket()');
const utcMidnight = (days: number) => {
  const d = new Date();
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + days));
};
const challenges = (who: string) => h.one<{ challenges: Challenge[] }>(who, 'select public.challenges_mine()').then((r) => r.challenges);
const claim = (who: string, id: string) => h.one<{ claimed: boolean; coins: number; balance: number }>(who, 'select public.challenge_claim($1)', [id]);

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

/**
 * `n` verified plays now (no coins: plays only), each a full long room game won by `who`, over
 * distinct long games: enough for any challenge in the pool.
 */
async function wins(who: string, n: number) {
  await h.admin(
    `with g as (select array_agg(id order by id) a from private.games where length = 'long'),
     s as (
       insert into private.game_sessions (host, game, room, opened_at, started_at, finished_at)
       select $1, g.a[1 + i % array_length(g.a, 1)], true, now(), now(), now() from generate_series(0, $2 - 1) i, g returning id, game
     ),
     p as (
       insert into private.plays (owner, session, game, room, full_length, solved, game_day, at)
       select $1, id, game, true, true, false, private.game_day(now()), now() from s returning session
     )
     insert into private.wins (session, winner, game_day) select session, $1, private.game_day(now()) from p`,
    [who, n],
  );
}

type Row = { product: string; transaction: string; store: string; sandbox?: unknown; purchased_at: string };
const buy = (product: string, sandbox: unknown = false, transaction = `GPA.${randomUUID()}`): Row => ({ product, transaction, store: 'play_store', sandbox, purchased_at: '2026-12-16T10:00:00Z' });
const record = (who: string, rows: Row[]) => h.service<number>('select public.coin_purchases_record($1, $2::jsonb)', [who, JSON.stringify(rows)]);
const refund = (txn: string, reason = 'CUSTOMER_SUPPORT') => h.service<string>('select public.coin_refund_record($1, $2)', [txn, reason]);
const post = (who: string, source: string, kind: string, amount: number) => h.admin(`select private.coin_post($1, $2, $3, $4)`, [who, source, kind, amount]);

beforeAll(async () => {
  db = await database('20270102');
  h = helpers(db);
}, 60_000);

describe('defaults: nothing new is live', () => {
  it('keeps rewarded ads, the standalone offer and challenges off, and production purchases only', async () => {
    expect(await h.admin(`select enabled, standalone_coins, standalone_daily, ticket_minutes from private.ad_rules`)).toEqual([
      { enabled: false, standalone_coins: null, standalone_daily: 3, ticket_minutes: 60 },
    ]);
    expect(await h.admin(`select enabled, daily_coins, weekly_coins from private.challenge_rules`)).toEqual([{ enabled: false, daily_coins: 15, weekly_coins: 50 }]);
    expect(await h.admin(`select environment, credit_sandbox from private.purchase_settings`)).toEqual([{ environment: 'production', credit_sandbox: false }]);
  });

  it('keeps Season 1 unpublished and invisible', async () => {
    const me = await h.user();
    expect(await h.admin(`select count(*)::int n from public.seasons where published`)).toEqual([{ n: 0 }]);
    expect(await h.admin(`select private.current_season() s`)).toEqual([{ s: null }]);
    expect(await h.one(me, 'select public.season_current()')).toBeNull();
  });
});

describe('no daily game-session limit', () => {
  it('opens and finishes a 101st session of the day', async () => {
    const me = await h.user();
    await h.admin(`insert into private.game_sessions (host, game, room, started_at, abandoned) select $1, 'speed', false, now(), true from generate_series(1, 150)`, [me]);
    const s = await play(me, 'trash');
    expect(await h.admin(`select count(*)::int n from private.plays where owner = $1 and session = $2`, [me, s])).toEqual([{ n: 1 }]);
    expect(await h.admin(`select pg_get_functiondef('public.session_open(text,boolean)'::regprocedure) ~ '54000|100' d`)).toEqual([{ d: false }]);
  });

  it('keeps the other protections: one open session, no result twice, a minimum length', async () => {
    const me = await h.user();
    const a = await h.one<string>(me, 'select public.session_open($1, false)', ['trash']);
    const b = await h.one<string>(me, 'select public.session_open($1, false)', ['trash']);
    expect(await h.admin(`select id, abandoned from private.game_sessions where id in ($1, $2) order by abandoned desc`, [a, b])).toEqual([
      { id: a, abandoned: true },
      { id: b, abandoned: false },
    ]);
    // Finished at once: too short to count.
    await h.one<number>(me, 'select public.session_finish($1, $2)', [b, true]);
    expect(await h.admin(`select count(*)::int n from private.plays where session = $1`, [b])).toEqual([{ n: 0 }]);
  });
});

describe('Wheel of Luck: x2 50 %, x3 30 %, x5 20 %, no x1', () => {
  it('holds exactly the approved odds and refuses x1 anywhere', async () => {
    expect(await h.admin(`select multiplier, weight from private.wheel_odds order by multiplier`)).toEqual([
      { multiplier: 2, weight: 50 },
      { multiplier: 3, weight: 30 },
      { multiplier: 5, weight: 20 },
    ]);
    expect(await h.fails(h.admin(`insert into private.wheel_odds values (1, 10)`))).toBe('23514');
    const me = await h.user();
    const s = await play(me, 'trash');
    expect(await h.fails(h.admin(`insert into private.ad_tickets (owner, session, base, multiplier, expires_at) values ($1, $2, 10, 1, now() + interval '1 hour')`, [me, s]))).toBe('23514');
  });

  it('rolls only 2, 3 and 5, close to 50/30/20 over 20,000 spins', async () => {
    const rows = await h.admin<{ m: number; n: number }>(`select private.wheel_spin() m, count(*)::int n from generate_series(1, 20000) group by 1 order by 1`);
    expect(rows.map((r) => r.m)).toEqual([2, 3, 5]);
    const share = Object.fromEntries(rows.map((r) => [r.m, r.n / 20000]));
    expect(share[2]).toBeGreaterThan(0.48);
    expect(share[2]).toBeLessThan(0.52);
    expect(share[3]).toBeGreaterThan(0.28);
    expect(share[3]).toBeLessThan(0.32);
    expect(share[5]).toBeGreaterThan(0.18);
    expect(share[5]).toBeLessThan(0.22);
  });

  it('never falls back to x1 when the odds are missing', async () => {
    await db.exec('begin');
    try {
      await db.exec('delete from private.wheel_odds');
      expect(await h.fails(h.admin(`select private.wheel_spin()`))).toBe('55000');
    } finally {
      await db.exec('rollback');
    }
    expect(await h.admin(`select count(*)::int n from private.wheel_odds`)).toEqual([{ n: 3 }]);
  });

  it('rolls before the ad and pays base x (multiplier - 1) only after the verified callback, once', async () => {
    await ads(true);
    const me = await h.user();
    const s = await play(me, 'trash');
    const t = await ticket(me, s);
    expect([2, 3, 5]).toContain(t.multiplier);
    expect(t.bonus).toBe(t.base * (t.multiplier - 1));
    // Asking again shows the same roll: no reroll.
    expect(await ticket(me, s)).toMatchObject({ ticket: t.ticket, multiplier: t.multiplier });
    const paid = await balance(me);
    expect(await ledger(me, 'wheel')).toEqual([]);
    const txn = randomUUID();
    expect(await reward(t.ticket, me, txn)).toBe('rewarded');
    expect(await ledger(me, 'wheel')).toEqual([t.base * (t.multiplier - 1)]);
    expect((await ledger(me, 'game')).at(-1)! + (await ledger(me, 'wheel'))[0]).toBe(t.base * t.multiplier);
    // Replays: the same transaction, or another one for the same ticket.
    expect(await reward(t.ticket, me, txn)).toBe('duplicate');
    expect(await reward(t.ticket, me)).toBe('duplicate');
    expect(await ledger(me, 'wheel')).toHaveLength(1);
    expect(await balance(me)).toBe(paid + t.base * (t.multiplier - 1));
    expect(await consistent()).toEqual([]);
  });

  it('stays unlimited: ten games in a row, ten paid wheels', async () => {
    await ads(true);
    const me = await h.user();
    for (let i = 0; i < 10; i++) {
      const s = await play(me, 'trash');
      expect(await reward((await ticket(me, s)).ticket, me)).toBe('rewarded');
    }
    expect(await ledger(me, 'wheel')).toHaveLength(10);
    expect((await ledger(me, 'wheel')).every((x) => x >= 10)).toBe(true);
  });

  it('pays nothing for an unconfirmed, expired or foreign callback', async () => {
    await ads(true);
    const me = await h.user();
    const other = await h.user();
    const t = await ticket(me, await play(me, 'trash'));
    expect(await reward(t.ticket, other)).toBe('mismatch');
    expect(await reward(randomUUID(), me)).toBe('unknown');
    await h.admin(`update private.ad_tickets set expires_at = now() - interval '1 second' where id = $1`, [t.ticket]);
    expect(await reward(t.ticket, me)).toBe('expired');
    expect(await ledger(me, 'wheel')).toEqual([]);
  });
});

describe('standalone "watch an ad for coins": 3 paid a UTC day', () => {
  it('is off without the owner\'s amount, and while rewarded ads are off', async () => {
    const me = await h.user();
    await ads(true);
    await standalone(null);
    expect(await offer(me)).toMatchObject({ enabled: false, coins: null, limit: 3, left: 3 });
    expect(await h.fails(h.as(me, 'select public.ad_coins_ticket()'))).toBe('55000');
    await standalone(STANDALONE);
    await ads(false);
    expect((await offer(me)).enabled).toBe(false);
    expect(await h.fails(h.as(me, 'select public.ad_coins_ticket()'))).toBe('55000');
  });

  it('pays the configured amount for each of 3 verified ads, then stops until 00:00 UTC', async () => {
    await ads(true);
    await standalone(STANDALONE);
    const me = await h.user();
    const o = await offer(me);
    expect(o).toMatchObject({ enabled: true, coins: STANDALONE, limit: 3, left: 3 });
    expect(new Date(o.resets_at).getTime()).toBe(utcMidnight(1).getTime());
    for (let i = 0; i < 3; i++) {
      const t = await coinTicket(me);
      // An open ticket is handed out again, not a second one.
      expect((await coinTicket(me)).ticket).toBe(t.ticket);
      expect((await offer(me)).left).toBe(3 - i);
      expect(await reward(t.ticket, me)).toBe('rewarded');
      expect(await reward(t.ticket, me)).toBe('duplicate');
      expect((await offer(me)).left).toBe(2 - i);
    }
    expect(await ledger(me, 'ad')).toEqual([STANDALONE, STANDALONE, STANDALONE]);
    expect(await h.admin(`select count(*)::int n from private.coin_ledger where owner = $1 and source like 'adcoins:%'`, [me])).toEqual([{ n: 3 }]);
    expect(await h.fails(h.as(me, 'select public.ad_coins_ticket()'))).toBe('54000');
    expect(await offer(me)).toMatchObject({ enabled: true, left: 0 });
    expect(await balance(me)).toBe(3 * STANDALONE);

    // A ticket opened before the limit was reached and confirmed after it: recorded, not paid.
    const [late] = await h.admin<{ id: string }>(`insert into private.ad_coin_tickets (owner, coins, expires_at) values ($1, $2, now() + interval '1 hour') returning id`, [me, STANDALONE]);
    expect(await reward(late.id, me)).toBe('limit');
    expect(await h.admin(`select refused, utc_day from private.ad_coin_tickets where id = $1`, [late.id])).toEqual([{ refused: 'limit', utc_day: null }]);
    expect(await reward(late.id, me)).toBe('duplicate');
    expect(await ledger(me, 'ad')).toHaveLength(3);

    // The next UTC day: three more.
    await h.admin(`update private.ad_coin_tickets set utc_day = utc_day - 1 where owner = $1 and utc_day is not null`, [me]);
    expect((await offer(me)).left).toBe(3);
    expect(await reward((await coinTicket(me)).ticket, me)).toBe('rewarded');
    expect(await ledger(me, 'ad')).toHaveLength(4);
    expect(await consistent()).toEqual([]);
  });

  it('counts no failed, skipped, closed or unverified ad', async () => {
    await ads(true);
    await standalone(STANDALONE);
    const me = await h.user();
    // Closed or failed: no callback ever comes. The ticket expires unused.
    const closed = await coinTicket(me);
    await h.admin(`update private.ad_coin_tickets set expires_at = now() - interval '1 second' where id = $1`, [closed.ticket]);
    expect((await offer(me)).left).toBe(3);
    // A callback after expiry is recorded and pays nothing.
    expect(await reward(closed.ticket, me)).toBe('expired');
    // Callbacks that fail verification never reach the database; a wrong user or ticket pays nothing.
    const t = await coinTicket(me);
    expect(t.ticket).not.toBe(closed.ticket);
    expect(await reward(t.ticket, await h.user())).toBe('mismatch');
    expect(await reward(randomUUID(), me)).toBe('unknown');
    expect(await h.fails(h.service('select public.ad_reward($1, $2, $3)', [t.ticket, me, 'bad txn!']))).toBe('22023');
    expect((await offer(me)).left).toBe(3);
    expect(await ledger(me, 'ad')).toEqual([]);
  });

  it('is shared by every phone of the account and kept apart from the wheel', async () => {
    await ads(true);
    await standalone(STANDALONE);
    const me = await h.user();
    for (let i = 0; i < 3; i++) expect(await reward((await coinTicket(me)).ticket, me)).toBe('rewarded');
    expect(await h.fails(h.as(me, 'select public.ad_coins_ticket()'))).toBe('54000');
    // The wheel after a game still pays, however many standalone ads were watched.
    for (let i = 0; i < 4; i++) expect(await reward((await ticket(me, await play(me, 'trash'))).ticket, me)).toBe('rewarded');
    // One AdMob transaction id cannot pay in both systems.
    const txn = randomUUID();
    const w = await ticket(me, await play(me, 'trash'));
    expect(await reward(w.ticket, me, txn)).toBe('rewarded');
    await h.admin(`update private.ad_coin_tickets set utc_day = utc_day - 1 where owner = $1 and utc_day is not null`, [me]);
    const c = await coinTicket(me);
    expect(await reward(c.ticket, me, txn)).toBe('duplicate');
    expect(await h.admin(`select rewarded_at from private.ad_coin_tickets where id = $1`, [c.ticket])).toEqual([{ rewarded_at: null }]);
    expect(await ledger(me, 'wheel')).toHaveLength(5);
    expect(await ledger(me, 'ad')).toHaveLength(3);
  });

  it('pays the amount the offer showed, and keeps tickets away from phones', async () => {
    await ads(true);
    await standalone(STANDALONE);
    const me = await h.user();
    const t = await coinTicket(me);
    await standalone(STANDALONE + 5);
    expect(await reward(t.ticket, me)).toBe('rewarded');
    expect(await ledger(me, 'ad')).toEqual([STANDALONE]);
    await standalone(STANDALONE);
    expect(await h.fails(h.as(me, 'select public.ad_reward($1, $2, $3)', [t.ticket, me, 'x1']))).toBe('42501');
    expect(await h.fails(h.as(me, 'select * from private.ad_coin_tickets'))).toBe('42501');
    expect(await h.fails(h.as(me, 'update private.ad_rules set standalone_daily = 100'))).toBe('42501');
    expect(await h.fails(h.as(await h.user(), 'select public.ad_coins_status($1)', [t.ticket]))).toBe('P0002');
    expect(await h.one<CoinTicket>(me, 'select public.ad_coins_status($1)', [t.ticket])).toMatchObject({ confirmed: true, refused: null });
    expect(await h.fails(h.as(null, 'select public.ad_coins_offer()'))).toBe('42501');
  });
});

describe('no daily Dice cap', () => {
  it('pays well over 100 Dice in one day from games, wheels, standalone ads and a challenge', async () => {
    await ads(true);
    await standalone(STANDALONE);
    await h.admin(`update private.challenge_rules set enabled = true`);
    const me = await h.user();
    for (let i = 0; i < 8; i++) expect(await reward((await ticket(me, await play(me, 'trash'))).ticket, me)).toBe('rewarded');
    for (let i = 0; i < 3; i++) expect(await reward((await coinTicket(me)).ticket, me)).toBe('rewarded');
    await wins(me, 15);
    const daily = (await challenges(me)).find((c) => c.period === 'daily')!;
    expect((await claim(me, daily.id)).claimed).toBe(true);
    const total = await balance(me);
    expect(total).toBeGreaterThan(200);
    const kinds = ['game', 'day', 'wheel', 'ad', 'challenge', 'achievement'];
    expect(total).toBe((await Promise.all(kinds.map((k) => ledger(me, k)))).flat().reduce((a, b) => a + b, 0));
    expect(await ledger(me, 'ad')).toHaveLength(3);
    expect(await ledger(me, 'wheel')).toHaveLength(8);
    expect(await h.admin(`select table_name, column_name from information_schema.columns where table_schema = 'private' and table_name in ('coin_rules', 'ad_rules', 'challenge_rules') and column_name ~ 'cap|max'`)).toEqual([]);
    await h.admin(`update private.challenge_rules set enabled = false`);
  });
});

describe('challenges: UTC periods, one daily and one weekly from the pool', () => {
  it('ships the documented pool, off until challenge_rules.enabled', async () => {
    await h.admin(`update private.challenge_rules set enabled = false`);
    expect(await h.admin(`select id, period, metric, target, active from private.challenges order by period, id`)).toEqual([
      { id: 'daily-games-3', period: 'daily', metric: 'games', target: 3, active: true },
      { id: 'daily-long-1', period: 'daily', metric: 'long', target: 1, active: true },
      { id: 'daily-room-1', period: 'daily', metric: 'room', target: 1, active: true },
      { id: 'daily-tried-2', period: 'daily', metric: 'tried', target: 2, active: true },
      { id: 'weekly-games-15', period: 'weekly', metric: 'games', target: 15, active: true },
      { id: 'weekly-long-3', period: 'weekly', metric: 'long', target: 3, active: true },
      { id: 'weekly-room-5', period: 'weekly', metric: 'room', target: 5, active: true },
      { id: 'weekly-tried-5', period: 'weekly', metric: 'tried', target: 5, active: true },
      { id: 'weekly-wins-2', period: 'weekly', metric: 'wins', target: 2, active: true },
    ]);
    const me = await h.user();
    await wins(me, 15);
    expect(await challenges(me)).toEqual([]);
    expect(await h.fails(h.as(me, `select public.challenge_claim('daily-games-3')`))).toBe('P0002');
  });

  it('runs a day from 00:00 UTC and a week from Monday to Sunday', async () => {
    expect(await h.admin(`select * from private.challenge_period('weekly', '2027-01-03')`)).toEqual([{ key: 'w2026-12-28', first_day: '2026-12-28', last_day: '2027-01-03' }].map((r) => ({ ...r, first_day: new Date(r.first_day), last_day: new Date(r.last_day) })));
    expect(await h.admin(`select key from private.challenge_period('weekly', '2027-01-04')`)).toEqual([{ key: 'w2027-01-04' }]);
    expect(await h.admin(`select key from private.challenge_period('daily', '2027-01-04')`)).toEqual([{ key: '2027-01-04' }]);
    // The session's time zone plays no part.
    await db.exec(`set timezone = 'Pacific/Kiritimati'`);
    expect(await h.admin(`select key from private.challenge_period('weekly', '2027-01-03')`)).toEqual([{ key: 'w2026-12-28' }]);
    await db.exec(`set timezone = 'UTC'`);

    const me = await h.user();
    const s = await h.one<string>(me, 'select public.session_open($1, false)', ['trash']);
    await h.admin(
      `insert into private.plays (owner, session, game, room, full_length, solved, game_day, at) values
         ($1, $2, 'trash', false, true, false, current_date, date_trunc('day', now() at time zone 'UTC') at time zone 'UTC' - interval '1 second')`,
      [me, s],
    );
    expect(await h.admin(`select private.challenge_progress($1, 'games', private.utc_today(), private.utc_today()) n`, [me])).toEqual([{ n: 0 }]);
    expect(await h.admin(`select private.challenge_progress($1, 'games', private.utc_today() - 1, private.utc_today() - 1) n`, [me])).toEqual([{ n: 1 }]);
    await h.admin(`update private.plays set at = date_trunc('day', now() at time zone 'UTC') at time zone 'UTC' where session = $1`, [s]);
    expect(await h.admin(`select private.challenge_progress($1, 'games', private.utc_today(), private.utc_today()) n`, [me])).toEqual([{ n: 1 }]);
  });

  it('takes the pool in turn: every daily one over 4 days, every weekly one over 5 weeks', async () => {
    const days = await h.admin<{ id: string }>(`select private.challenge_pick('daily', d::date) id from generate_series(date '2027-01-01', date '2027-01-08', interval '1 day') d`);
    expect(days.map((r) => r.id)).toEqual(['daily-games-3', 'daily-long-1', 'daily-room-1', 'daily-tried-2', 'daily-games-3', 'daily-long-1', 'daily-room-1', 'daily-tried-2']);
    // Before the first day too (today is earlier than 2027-01-01).
    expect((await h.admin(`select private.challenge_pick('daily', date '2026-12-31') id`))[0]).toEqual({ id: 'daily-tried-2' });
    const weeks = await h.admin<{ id: string }>(`select private.challenge_pick('weekly', d::date) id from generate_series(date '2026-12-28', date '2027-01-25', interval '7 days') d`);
    expect(weeks.map((r) => r.id)).toEqual(['weekly-games-15', 'weekly-long-3', 'weekly-room-5', 'weekly-tried-5', 'weekly-wins-2']);
  });

  it('shows this period\'s two, pays 15 and 50 once each, and refuses others', async () => {
    await h.admin(`update private.challenge_rules set enabled = true`);
    const me = await h.user();
    const list = await challenges(me);
    expect(list.map((c) => c.period)).toEqual(['daily', 'weekly']);
    const [today] = await h.admin<{ d: string; w: string; monday: string }>(
      `select private.challenge_pick('daily', private.utc_today()) d, p.first_day::text monday, private.challenge_pick('weekly', p.first_day) w
       from private.challenge_period('weekly', private.utc_today()) p`,
    );
    expect(list.map((c) => c.id)).toEqual([today.d, today.w]);
    expect(list[0]).toMatchObject({ coins: 15, progress: 0, claimed: false });
    expect(list[1]).toMatchObject({ coins: 50, progress: 0, claimed: false });
    expect(new Date(list[0].ends_at).getTime()).toBe(utcMidnight(1).getTime());
    expect(new Date(list[1].ends_at).getTime()).toBe(new Date(`${today.monday}T00:00:00Z`).getTime() + 7 * 86_400_000);

    expect(await h.fails(h.as(me, 'select public.challenge_claim($1)', [today.d]))).toBe('22023');
    await wins(me, 15);
    const before = await balance(me);
    expect(await claim(me, today.d)).toMatchObject({ claimed: true, coins: 15, balance: before + 15 });
    expect(await claim(me, today.w)).toMatchObject({ claimed: true, coins: 50, balance: before + 65 });
    expect(await claim(me, today.d)).toMatchObject({ claimed: false, balance: before + 65 });
    expect(await claim(me, today.w)).toMatchObject({ claimed: false, balance: before + 65 });
    expect(await ledger(me, 'challenge')).toEqual([15, 50]);
    expect((await challenges(me)).every((c) => c.claimed)).toBe(true);
    // Another challenge of the pool is not this period's.
    const other = (await h.admin<{ id: string }>(`select id from private.challenges where period = 'daily' and id <> $1 limit 1`, [today.d]))[0].id;
    expect(await h.fails(h.as(me, 'select public.challenge_claim($1)', [other]))).toBe('P0002');
    expect(await consistent()).toEqual([]);
  });
});

describe('achievements: Regular, Veteran, All Set!', () => {
  it('has the approved rewards, no longer provisional', async () => {
    expect(await h.admin(`select id, xp, coins, provisional from private.achievements where id in ('games-500', 'games-1000', 'verified-account') order by id`)).toEqual([
      { id: 'games-1000', xp: 500, coins: null, provisional: false },
      { id: 'games-500', xp: 500, coins: null, provisional: false },
      { id: 'verified-account', xp: null, coins: 100, provisional: false },
    ]);
  });

  it('pays All Set! once, only after a guest upgrades to a verified account', async () => {
    const guest = await h.user({ guest: true });
    await h.admin(`insert into auth.identities (user_id, provider) values ($1, 'google')`, [guest]);
    await h.one(guest, 'select public.achievements_mine()');
    expect(await ledger(guest, 'achievement')).toEqual([]);
    await h.admin(`update auth.users set is_anonymous = false where id = $1`, [guest]);
    for (let i = 0; i < 4; i++) await h.one(guest, 'select public.achievements_mine()');
    expect(await h.admin(`select amount from private.coin_ledger where owner = $1 and source = 'ach:verified-account'`, [guest])).toEqual([{ amount: 100 }]);

    // A verified account that takes in a guest's data still holds one All Set! reward.
    const account = await h.user();
    await h.admin(`insert into auth.identities (user_id, provider) values ($1, 'apple')`, [account]);
    await h.one(account, 'select public.achievements_mine()');
    const other = await h.user({ guest: true });
    const secret = await h.one<string>(other, 'select public.account_merge_ticket()');
    await h.one(account, 'select public.account_merge($1)', [secret]);
    await h.one(account, 'select public.achievements_mine()');
    expect(await h.admin(`select count(*)::int n from private.coin_ledger where owner = $1 and source like '%ach:verified-account'`, [account])).toEqual([{ n: 1 }]);
  });
});

describe('administrator review of refunds and merge duplicates', () => {
  it('shows flagged refunds to administrators only, and records one decision without moving coins', async () => {
    const me = await h.user();
    const p = buy('dice_coins_500');
    await record(me, [p]);
    await post(me, 'shop:test-item', 'shop', -400);
    expect(await refund(p.transaction)).toBe('review');
    expect(await balance(me)).toBe(0);

    const stranger = await h.user();
    expect(await h.fails(h.as(stranger, 'select public.admin_economy_reviews()'))).toBe('42501');
    expect(await h.fails(h.as(stranger, `select public.admin_review_resolve('refund', $1, 'ok')`, [p.transaction]))).toBe('42501');
    expect(await h.fails(h.as(me, 'select * from private.economy_reviews'))).toBe('42501');
    expect(await h.fails(h.as(null, 'select public.admin_economy_reviews()'))).toBe('42501');

    const boss = await h.user();
    await h.admin(`insert into private.admins (user_id) values ($1)`, [boss]);
    const open = await h.one<Record<string, unknown>[]>(boss, 'select public.admin_economy_reviews()');
    expect(open.find((c) => c.case_id === p.transaction)).toMatchObject({
      kind: 'refund', owner: me, product: 'dice_coins_500', store: 'play_store', purchased_coins: 500, refunded_coins: 500,
      deducted: 100, not_recovered: 400, spent_since_purchase: 400, reason: 'CUSTOMER_SUPPORT: coins already spent', status: 'review',
      reviewed_at: null, reviewed_by: null, decision: null,
    });

    expect(await h.fails(h.as(boss, `select public.admin_review_resolve('refund', $1, '  ')`, [p.transaction]))).toBe('22023');
    expect(await h.one(boss, `select public.admin_review_resolve('refund', $1, 'Contacted the player; no action.')`, [p.transaction])).toBe('resolved');
    expect(await h.one(boss, `select public.admin_review_resolve('refund', $1, 'again')`, [p.transaction])).toBe('already_reviewed');
    expect(await h.one(boss, `select public.admin_review_resolve('refund', 'GPA.none', 'x')`)).toBe('unknown');
    expect(await h.one(boss, `select public.admin_review_resolve('merge', 'abc', 'x')`)).toBe('unknown');
    expect(await balance(me)).toBe(0);
    expect((await h.one<Record<string, unknown>[]>(boss, 'select public.admin_economy_reviews()')).some((c) => c.case_id === p.transaction)).toBe(false);
    const all = await h.one<Record<string, unknown>[]>(boss, 'select public.admin_economy_reviews(false)');
    expect(all.find((c) => c.case_id === p.transaction)).toMatchObject({ reviewed_by: boss, decision: 'Contacted the player; no action.', reviewed_at: expect.any(String) });
    // The history stays: purchase, refund and spending.
    expect(await h.admin(`select kind, amount from private.coin_ledger where owner = $1 order by id`, [me])).toEqual([
      { kind: 'iap', amount: 500 },
      { kind: 'shop', amount: -400 },
      { kind: 'revoke', amount: -100 },
    ]);
  });
});

describe('account merge: a challenge claimed by both in the same period', () => {
  async function both() {
    await h.admin(`update private.challenge_rules set enabled = true`);
    const guest = await h.user({ guest: true });
    const account = await h.user();
    await wins(guest, 15);
    await wins(account, 15);
    const daily = (await challenges(account)).find((c) => c.period === 'daily')!.id;
    expect((await claim(guest, daily)).claimed).toBe(true);
    expect((await claim(account, daily)).claimed).toBe(true);
    return { guest, account, daily };
  }
  const merge = async (guest: string, account: string) => {
    const secret = await h.one<string>(guest, 'select public.account_merge_ticket()');
    return h.one<Record<string, unknown>>(account, 'select public.account_merge($1)', [secret]);
  };
  /** Every coin but achievement rewards, which a merge may add for the combined games. */
  const earned = (who: string) =>
    h.admin<{ n: number }>(`select coalesce(sum(amount), 0)::int n from private.coin_ledger where owner = $1 and kind <> 'achievement'`, [who]).then((r) => r[0].n);
  const reviews = (guest: string) => h.admin(`select account, source, amount, taken, status from private.merge_reviews where guest = $1`, [guest]);

  it('reverses an unspent duplicate and keeps both claim rows', async () => {
    const { guest, account, daily } = await both();
    await post(account, 'game:extra', 'game', 40);
    const before = await earned(account);
    const brought = await earned(guest);
    await merge(guest, account);
    // The guest's own coins arrive; its duplicate 15 goes back out.
    expect(await earned(account)).toBe(before + brought - 15);
    const source = (await h.admin<{ source: string }>(`select source from private.coin_ledger where owner = $1 and kind = 'challenge' and source like 'challenge:%'`, [account]))[0].source;
    expect(source).toMatch(new RegExp(`^challenge:${daily}:`));
    expect(await h.admin(`select source, amount from private.coin_ledger where owner = $1 and kind in ('challenge', 'reconcile') order by id`, [account])).toEqual([
      { source: `merged:${guest}:${source}`, amount: 15 },
      { source, amount: 15 },
      { source: `reconcile:${guest}:${source}`, amount: -15 },
    ]);
    expect(await reviews(guest)).toEqual([{ account, source, amount: 15, taken: 15, status: 'reversed' }]);
    expect(await consistent()).toEqual([]);

    // A retry of the merge step changes nothing.
    const total = await balance(account);
    await h.admin(`select private.merge_economy($1, $2)`, [guest, account]);
    expect(await balance(account)).toBe(total);
    expect(await earned(account)).toBe(before + brought - 15);
    expect(await reviews(guest)).toHaveLength(1);
    expect(await h.admin(`select count(*)::int n from private.coin_ledger where source like 'reconcile:%' and owner = $1`, [account])).toEqual([{ n: 1 }]);
  });

  it('flags a spent duplicate for review, never takes other coins and never goes below zero', async () => {
    const { guest, account } = await both();
    // Spending counts against the duplicate first: 20 spent covers all of it, so nothing is taken.
    await post(guest, 'game:other', 'game', 10);
    await post(guest, 'shop:thing', 'shop', -20);
    const own = await earned(account);
    const brought = await earned(guest);
    await merge(guest, account);
    expect(await earned(account)).toBe(own + brought);
    expect(await reviews(guest)).toEqual([expect.objectContaining({ amount: 15, taken: 0, status: 'review' })]);
    expect(await h.admin(`select count(*)::int n from private.coin_ledger where owner = $1 and kind = 'reconcile'`, [account])).toEqual([{ n: 0 }]);

    const boss = await h.user();
    await h.admin(`insert into private.admins (user_id) values ($1)`, [boss]);
    const open = await h.one<Record<string, unknown>[]>(boss, 'select public.admin_economy_reviews()');
    const c = open.find((x) => x.kind === 'merge' && x.owner === account)!;
    expect(c).toMatchObject({ refunded_coins: 15, deducted: 0, not_recovered: 15, status: 'review', reason: expect.stringMatching(/^DUPLICATE_CHALLENGE challenge:.*: coins already spent$/) });
    expect(await h.one(boss, `select public.admin_review_resolve('merge', $1, 'Small amount; left as is.')`, [c.case_id])).toBe('resolved');
    expect(await earned(account)).toBe(own + brought);
    expect(await consistent()).toEqual([]);
  });

  it('takes back only the part still unspent', async () => {
    const { guest, account } = await both();
    await post(guest, 'game:other', 'game', 10);
    await post(guest, 'shop:thing', 'shop', -5);
    const own = await earned(account);
    const brought = await earned(guest);
    await merge(guest, account);
    // Of the duplicate 15, 5 counts as spent and 10 is taken back; the guest's game coins stay.
    expect(await reviews(guest)).toEqual([expect.objectContaining({ amount: 15, taken: 10, status: 'review' })]);
    expect(await earned(account)).toBe(own + brought - 10);
    expect(await consistent()).toEqual([]);
  });

  it('keeps review records when an account is deleted, without its id', async () => {
    const { guest, account } = await both();
    await merge(guest, account);
    await h.one(account, 'select public.delete_my_data()');
    expect(await h.admin(`select guest, account, status from private.merge_reviews where source like 'challenge:%' and account is null and guest = $1`, [guest])).toEqual([
      { guest, account: null, status: 'reversed' },
    ]);
    await h.admin(`update private.challenge_rules set enabled = false`);
  });
});

describe('E15: sandbox purchases never pay production Dice', () => {
  it('refuses credit_sandbox in production and pays sandbox only in a staging database', async () => {
    expect(await h.fails(h.admin(`update private.purchase_settings set credit_sandbox = true`))).toBe('23514');
    const me = await h.user();
    await record(me, [buy('dice_coins_500', true)]);
    expect(await balance(me)).toBe(0);
    // The client cannot claim a sandbox purchase is real: the flag comes from RevenueCat, via the server.
    expect(await h.fails(h.as(me, 'select public.coin_purchases_record($1, $2::jsonb)', [me, JSON.stringify([buy('dice_coins_500')])]))).toBe('42501');
    expect(await h.fails(h.as(me, `update private.purchase_settings set environment = 'staging'`))).toBe('42501');

    await h.admin(`update private.purchase_settings set environment = 'staging', credit_sandbox = true`);
    await record(me, [buy('dice_coins_500', true)]);
    expect(await balance(me)).toBe(500);
    expect(await h.fails(h.admin(`update private.purchase_settings set environment = 'production'`))).toBe('23514');
    await h.admin(`update private.purchase_settings set credit_sandbox = false, environment = 'production'`);
  });
});

describe('grants', () => {
  it('lets phones use the offer and ticket calls and nothing that pays', async () => {
    const fn = (sig: string, role: string) => h.admin<{ x: boolean }>(`select has_function_privilege($1, $2::regprocedure, 'execute') x`, [role, sig]).then((r) => r[0].x);
    for (const sig of ['public.ad_coins_offer()', 'public.ad_coins_ticket()', 'public.ad_coins_status(uuid)', 'public.admin_economy_reviews(boolean)', 'public.admin_review_resolve(text,text,text)']) {
      expect(await fn(sig, 'authenticated')).toBe(true);
      expect(await fn(sig, 'anon')).toBe(false);
    }
    expect(await fn('public.ad_reward(uuid,uuid,text)', 'authenticated')).toBe(false);
    expect(await fn('public.ad_reward(uuid,uuid,text)', 'service_role')).toBe(true);
  });
});

describe('migration', () => {
  it('refuses to roll back once its records exist', async () => {
    expect(await h.fails(db.exec(rollback(FILE)))).toBe('55000');
    expect(await h.admin(`select to_regprocedure('public.ad_coins_ticket()') f`)).not.toEqual([{ f: null }]);
  });

  it('rolls back to the earlier definitions on a clean database and applies again', async () => {
    const fresh = await database();
    const fh = helpers(fresh);
    const fns = [
      'public.session_open', 'private.wheel_spin', 'public.ad_reward', 'private.challenge_period', 'private.challenge_progress',
      'public.challenges_mine', 'public.challenge_claim', 'private.merge_economy', 'private.delete_economy',
    ];
    const now = await fh.defs(fns);
    for (const m of MIGRATIONS.filter((m) => m > FILE).reverse()) await fresh.exec(rollback(m));
    const after = await fh.defs(fns);
    await fresh.exec(rollback(FILE));
    const before = await database('20270101');
    const bh = helpers(before);
    expect(await fh.defs(fns)).toBe(await bh.defs(fns));
    const state = (x: ReturnType<typeof helpers>) =>
      Promise.all([
        x.admin(`select multiplier, weight from private.wheel_odds order by multiplier`),
        x.admin(`select id, provisional from private.achievements order by id`),
        x.admin(`select id from private.challenges order by id`),
        x.admin(`select column_name from information_schema.columns where table_schema = 'private' and table_name in ('ad_rules', 'challenge_rules', 'coin_refunds', 'purchase_settings') order by table_name, column_name`),
        x.admin(`select conname from pg_constraint where conrelid in ('private.ad_tickets'::regclass, 'private.wheel_odds'::regclass, 'private.coin_ledger'::regclass, 'private.purchase_settings'::regclass) order by conname`),
        x.admin(`select pg_get_constraintdef(oid) d from pg_constraint where conname in ('coin_ledger_kind_check', 'wheel_odds_multiplier_check') order by conname`),
        x.admin(`select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'private' order by 1`),
        x.admin(`select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname in ('public', 'private') order by 1`),
      ]);
    expect(await state(fh)).toEqual(await state(bh));
    await before.close();
    await fresh.exec(migration(FILE));
    expect(await fh.defs(fns)).toBe(after);
    for (const m of MIGRATIONS.filter((m) => m > FILE)) await fresh.exec(migration(m));
    expect(await fh.defs(fns)).toBe(now);
    await fresh.close();
  }, 120_000);
});
