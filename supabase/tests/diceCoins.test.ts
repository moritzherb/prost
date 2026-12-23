import type { PGlite } from '@electric-sql/pglite';
import { beforeAll, describe, expect, it } from 'vitest';
import { database, helpers, migration, rollback } from './pg';

/* supabase/migrations/20261224000000_dice_coins.sql: wallets, ledger, coins for verified games. */

// This file tests the migration as written; 20261228000000_economy_corrections.sql changes it (economyCorrections.test.ts).
const CORRECTED = '20261228000000';

let db: PGlite;
let h: ReturnType<typeof helpers>;

const open = (who: string, game: string) => h.one<string>(who, 'select public.session_open($1, false)', [game]);
/** Moves a session's start into the past, as if the game had been running that long. */
const ran = (session: string, seconds: number) =>
  db.exec(`
    update private.game_sessions set started_at = started_at - interval '${seconds} seconds', opened_at = opened_at - interval '${seconds} seconds' where id = '${session}';
    update private.session_seats set joined_at = joined_at - interval '${seconds} seconds' where session = '${session}';
  `);
const finish = (who: string, session: string, completed = true) => h.one<number>(who, 'select public.session_finish($1, $2)', [session, completed]);
async function play(who: string, game: string, seconds = 1800, completed = true) {
  const s = await open(who, game);
  await ran(s, seconds);
  await finish(who, s, completed);
  return s;
}
type Coins = { balance: number; history: { id: number; kind: string; amount: number; game: string | null }[]; rules: Record<string, number | null> };
const coins = (who: string, before?: number) => h.one<Coins>(who, 'select public.coins_mine($1)', [before ?? null]);
const balance = async (who: string) => (await coins(who)).balance;
/** The wallet always equals the sum of its ledger rows, for everyone. */
const consistent = async () =>
  h.admin<{ owner: string }>(
    `select w.owner from private.coin_wallets w left join (select owner, sum(amount) s from private.coin_ledger group by owner) l using (owner)
     where w.balance <> coalesce(l.s, 0)
     union all select owner from private.coin_ledger where owner not in (select owner from private.coin_wallets)`,
  );

beforeAll(async () => {
  db = await database(CORRECTED);
  h = helpers(db);
}, 60_000);

describe('coins for verified games', () => {
  it('pays the approved amounts by length class and the first game of the day once', async () => {
    const me = await h.user();
    await play(me, 'speed'); // short: 5, first of the day: 5
    expect(await balance(me)).toBe(10);
    await play(me, 'trash'); // medium: 10
    await play(me, 'party'); // long: 15
    expect(await balance(me)).toBe(35);
    const c = await coins(me);
    expect(c.history.map((x) => [x.kind, x.amount, x.game])).toEqual([
      ['game', 15, 'party'],
      ['game', 10, 'trash'],
      ['day', 5, null],
      ['game', 5, 'speed'],
    ]);
    expect(c.rules).toEqual({ short: 5, medium: 10, long: 15, session: null, first_of_day: 5, daily_cap: null });
  });

  it('pays nothing for a session-length game while its amount is open (E5), but it still counts as the day\'s first game', async () => {
    const me = await h.user();
    await play(me, 'who-drinks');
    expect((await coins(me)).history.map((x) => [x.kind, x.amount])).toEqual([['day', 5]]);
  });

  it('pays nothing for a rushed or unfinished game, and nothing twice for a repeated report', async () => {
    const me = await h.user();
    await play(me, 'trash', 60); // under the 300 s minimum
    await play(me, 'trash', 1800, false); // not completed
    expect(await balance(me)).toBe(0);
    const s = await play(me, 'trash');
    expect(await balance(me)).toBe(15);
    await finish(me, s); // the end screen tapped again, a reconnect, a retry
    await finish(me, s);
    expect(await balance(me)).toBe(15);
    expect((await coins(me)).history).toHaveLength(2);
  });

  it('pays the day bonus again on the next game day', async () => {
    const me = await h.user();
    await play(me, 'speed');
    // A verified game from the game day before (as session_finish would have recorded it).
    const [{ id }] = await h.admin<{ id: string }>(`insert into private.game_sessions (host, game, room, opened_at, started_at, finished_at) values ($1, 'speed', false, now(), now(), now()) returning id`, [me]);
    await h.admin(`insert into private.plays (owner, session, game, room, full_length, solved, game_day) values ($1, $2, 'speed', false, true, false, private.game_day(now()) - 1)`, [me, id]);
    expect(await balance(me)).toBe(20);
  });

  it('caps game coins per game day once a cap is set (E7), without touching the day bonus', async () => {
    await h.admin(`update private.coin_rules set daily_game_cap = 12`);
    try {
      const me = await h.user();
      await play(me, 'trash'); // 10 + day 5
      await play(me, 'trash'); // 2 left under the cap
      await play(me, 'trash'); // nothing left
      expect(await balance(me)).toBe(17);
      expect((await coins(me)).history.map((x) => x.amount)).toEqual([2, 5, 10]);
    } finally {
      await h.admin(`update private.coin_rules set daily_game_cap = null`);
    }
  });
});

describe('a modified phone', () => {
  it('cannot post, read or change wallets and ledgers directly', async () => {
    const me = await h.user();
    await play(me, 'trash');
    expect(await h.fails(h.as(me, `select private.coin_post($1, 'play:x', 'game', 1000)`, [me]))).toBe('42501');
    expect(await h.fails(h.as(me, `update private.coin_wallets set balance = 999999 where owner = $1`, [me]))).toBe('42501');
    expect(await h.fails(h.as(me, `insert into private.coin_ledger (owner, source, kind, amount) values ($1, 'day:x', 'day', 500)`, [me]))).toBe('42501');
    expect(await h.fails(h.as(me, `select * from private.coin_ledger`))).toBe('42501');
    expect(await h.fails(h.as(me, `update private.coin_rules set short_game = 1000`))).toBe('42501');
    expect(await h.fails(h.as(null, 'select public.coins_mine()'))).toBe('42501');
    expect(await balance(me)).toBe(15);
  });

  it('sees only its own wallet', async () => {
    const a = await h.user();
    const b = await h.user();
    await play(a, 'party');
    expect(await balance(a)).toBe(20);
    expect(await coins(b)).toMatchObject({ balance: 0, history: [] });
  });
});

describe('the ledger', () => {
  it('posts a source once and never lets a wallet go below zero', async () => {
    const me = await h.user();
    await play(me, 'trash');
    // The same spend sent twice (a retry) takes the coins once.
    expect(await h.admin(`select private.coin_post($1, 'day:spend-test', 'day', -10) b`, [me])).toEqual([{ b: 5 }]);
    expect(await h.admin(`select private.coin_post($1, 'day:spend-test', 'day', -10) b`, [me])).toEqual([{ b: null }]);
    // More than the wallet holds: refused, and nothing is written.
    expect(await h.fails(h.admin(`select private.coin_post($1, 'day:spend-two', 'day', -6)`, [me]))).toBe('P0004');
    expect(await balance(me)).toBe(5);
    expect(await h.fails(h.admin(`update private.coin_wallets set balance = -1 where owner = $1`, [me]))).toBe('23514');
    expect(await consistent()).toEqual([]);
  });

  it('pages the history, newest first', async () => {
    const me = await h.user();
    for (let i = 0; i < 34; i++) await h.admin(`select private.coin_post($1, $2, 'game', 1)`, [me, `play:page-${i}`]);
    const first = await coins(me);
    expect(first.history).toHaveLength(30);
    const rest = await coins(me, first.history[29].id);
    expect(rest.history).toHaveLength(4);
    expect(new Set([...first.history, ...rest.history].map((x) => x.id)).size).toBe(34);
    expect(first.balance).toBe(34);
  });
});

describe('accounts', () => {
  it('a guest\'s coins join the account on a merge, each earned row kept, the balance the sum of both', async () => {
    const guest = await h.user({ guest: true });
    const account = await h.user();
    await play(guest, 'trash'); // 10 + day 5
    await play(account, 'speed'); // 5 + day 5 (the same game day: the source day:<date> is on both)
    const secret = await h.one<string>(guest, 'select public.account_merge_ticket()');
    const moved = await h.one<Record<string, number>>(account, 'select public.account_merge($1)', [secret]);
    expect(moved).toMatchObject({ coin_rows: 2, coins: 15 });
    expect(await balance(account)).toBe(25);
    expect((await coins(account)).history).toHaveLength(4);
    expect(await h.admin(`select count(*)::int n from private.coin_ledger where owner = $1 and source like 'merged:%'`, [account])).toEqual([{ n: 1 }]);
    expect(await h.admin(`select count(*)::int n from private.coin_wallets where owner = $1`, [guest])).toEqual([{ n: 0 }]);
    // A merge moves plays with an update: no game pays again.
    expect(await balance(account)).toBe(25);
    expect(await consistent()).toEqual([]);
  });

  it('a guest with no coins merges without a wallet appearing', async () => {
    const guest = await h.user({ guest: true });
    const account = await h.user();
    const secret = await h.one<string>(guest, 'select public.account_merge_ticket()');
    expect(await h.one<Record<string, number>>(account, 'select public.account_merge($1)', [secret])).toMatchObject({ coin_rows: 0, coins: 0 });
    expect(await balance(account)).toBe(0);
  });

  it('"Delete my data" and account deletion remove the wallet and its history', async () => {
    const me = await h.user();
    await play(me, 'trash');
    await h.as(me, 'select public.delete_my_data()');
    expect(await h.admin(`select (select count(*) from private.coin_wallets where owner = $1)::int w, (select count(*) from private.coin_ledger where owner = $1)::int l`, [me])).toEqual([{ w: 0, l: 0 }]);
    const other = await h.user();
    await play(other, 'trash');
    const email = (await h.admin<{ email: string }>(`select email from auth.users where id = $1`, [other]))[0].email;
    expect(await h.service<boolean>('select public.account_delete($1, $2)', [other, email])).toBe(true);
    expect(await h.admin(`select count(*)::int n from private.coin_ledger where owner = $1`, [other])).toEqual([{ n: 0 }]);
  });
});

describe('migration', () => {
  it('rolls back to the earlier definitions and applies again', async () => {
    const fns = ['public.account_merge', 'private.delete_data'];
    const now = await h.defs(fns);
    const before = await database('20261224000000');
    const old = await helpers(before).defs(fns);
    await before.close();
    await db.exec(rollback('20261224000000_dice_coins.sql'));
    expect(await h.defs(fns)).toBe(old);
    expect(await h.admin(`select to_regclass('private.coin_ledger') t, to_regprocedure('public.coins_mine(bigint)') f`)).toEqual([{ t: null, f: null }]);
    // Games still finish without the trigger.
    const me = await h.user();
    await play(me, 'trash');
    await db.exec(migration('20261224000000_dice_coins.sql'));
    expect(await h.defs(fns)).toBe(now);
    // The trash game before paid nothing; this one pays its 5 and the day's first-game bonus.
    await play(me, 'speed');
    expect(await balance(me)).toBe(10);
  }, 120_000);
});
