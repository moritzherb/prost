import type { PGlite } from '@electric-sql/pglite';
import { beforeAll, describe, expect, it } from 'vitest';
import { database, helpers, migration, MIGRATIONS, rollback } from './pg';

/* supabase/migrations/20261231000000_challenges.sql: daily 15 and weekly 50 Dice Coins, verified, once per period (E6). */

const FILE = '20261231000000_challenges.sql';
let db: PGlite;
let h: ReturnType<typeof helpers>;

type Challenge = { id: string; period: string; metric: string; target: number; progress: number; coins: number; claimed: boolean; ends_at: string };
const mine = (who: string) => h.one<{ challenges: Challenge[] }>(who, 'select public.challenges_mine()').then((r) => r.challenges);
const claim = (who: string, id: string) => h.one<{ claimed: boolean; coins: number; balance: number }>(who, 'select public.challenge_claim($1)', [id]);
const balance = async (who: string) => (await h.one<{ balance: number }>(who, 'select public.coins_mine()')).balance;

/** `n` verified plays of a game, `back` game days ago (0: today). */
async function plays(who: string, n: number, back = 0, game = 'trash', room = false) {
  await h.admin(
    `with s as (
       insert into private.game_sessions (host, game, room, opened_at, started_at, finished_at)
       select $1, $3, $5, now(), now(), now() from generate_series(1, $2) returning id
     )
     insert into private.plays (owner, session, game, room, full_length, solved, game_day, at)
     select $1, id, $3, $5, true, false, private.game_day(now()) - $4::int, now() - make_interval(days => $4::int) from s`,
    [who, n, game, back, room],
  );
}

beforeAll(async () => {
  db = await database('20270101');
  h = helpers(db);
}, 60_000);

describe('challenges', () => {
  it('start empty: no challenge is decided yet', async () => {
    const me = await h.user();
    expect(await mine(me)).toEqual([]);
    expect(await h.admin(`select daily_coins, weekly_coins from private.challenge_rules`)).toEqual([{ daily_coins: 15, weekly_coins: 50 }]);
  });

  it('pay 15 for a daily one, once, after verified games only', async () => {
    await h.admin(`insert into private.challenges (id, period, metric, target) values ('daily-3', 'daily', 'games', 3)`);
    const me = await h.user();
    await plays(me, 2);
    expect(await mine(me)).toEqual([expect.objectContaining({ id: 'daily-3', progress: 2, target: 3, coins: 15, claimed: false })]);
    expect(await h.fails(h.as(me, `select public.challenge_claim('daily-3')`))).toBe('22023');
    // Yesterday's games don't count today.
    await plays(me, 5, 1);
    expect(await h.fails(h.as(me, `select public.challenge_claim('daily-3')`))).toBe('22023');
    await plays(me, 1);
    const before = await balance(me);
    expect(await claim(me, 'daily-3')).toMatchObject({ claimed: true, coins: 15, balance: before + 15 });
    expect(await claim(me, 'daily-3')).toMatchObject({ claimed: false, balance: before + 15 });
    expect((await mine(me))[0]).toMatchObject({ claimed: true, progress: 3 });
    expect(await h.admin(`select source, kind, amount from private.coin_ledger where owner = $1 and kind = 'challenge'`, [me])).toEqual([
      { source: expect.stringMatching(/^challenge:daily-3:\d{4}-\d{2}-\d{2}$/), kind: 'challenge', amount: 15 },
    ]);
    await h.admin(`update private.challenges set active = false where id = 'daily-3'`);
  });

  it('pay 50 for a weekly one, counted over the game-day week', async () => {
    await h.admin(`insert into private.challenges (id, period, metric, target) values ('week-tried', 'weekly', 'tried', 2)`);
    const me = await h.user();
    await plays(me, 1, 0, 'trash');
    await plays(me, 1, 0, 'speed');
    expect(await claim(me, 'week-tried')).toMatchObject({ claimed: true, coins: 50 });
    const [c] = await mine(me);
    expect(c).toMatchObject({ period: 'weekly', claimed: true });
    // Ends at 10:00 UTC on the Monday after.
    const end = new Date(c.ends_at);
    expect([end.getUTCDay(), end.getUTCHours()]).toEqual([1, 10]);
    await h.admin(`update private.challenges set active = false where id = 'week-tried'`);
  });

  it('count each metric from server records', async () => {
    const [{ d }] = await h.admin<{ d: string }>(`select private.game_day(now())::text d`);
    const me = await h.user();
    await plays(me, 2, 0, 'trash', true);
    await plays(me, 1, 0, 'pub-quiz');
    await h.admin(`insert into private.wins (winner, session, game_day) select $1, session, game_day from private.plays where owner = $1 and room limit 1`, [me]);
    const progress = (m: string) => h.admin<{ n: number }>(`select private.challenge_progress($1, $2, $3::date, $3::date) n`, [me, m, d]).then((r) => r[0].n);
    expect(await progress('games')).toBe(3);
    expect(await progress('tried')).toBe(2);
    expect(await progress('room')).toBe(2);
    expect(await progress('long')).toBe(1);
    expect(await progress('wins')).toBe(1);
  });

  it('take amounts from the rules, and refuse what is not there or not active', async () => {
    await h.admin(`update private.challenge_rules set daily_coins = 20`);
    await h.admin(`insert into private.challenges (id, period, metric, target) values ('daily-1', 'daily', 'games', 1)`);
    const me = await h.user();
    await plays(me, 1);
    expect(await claim(me, 'daily-1')).toMatchObject({ coins: 20 });
    expect(await h.fails(h.as(me, `select public.challenge_claim('nope')`))).toBe('P0002');
    expect(await h.fails(h.as(me, `select public.challenge_claim('daily-3')`))).toBe('P0002');
    await db.exec(`update private.challenge_rules set daily_coins = 15; update private.challenges set active = false where id = 'daily-1'`);
  });

  it('stay away from phones: no direct reads, no rules, no claims for others', async () => {
    const me = await h.user();
    expect(await h.fails(h.as(me, `select * from private.challenges`))).toBe('42501');
    expect(await h.fails(h.as(me, `update private.challenge_rules set daily_coins = 1000`))).toBe('42501');
    expect(await h.fails(h.as(me, `select private.challenge_progress('${me}', 'games', current_date, current_date)`))).toBe('42501');
    expect(await h.fails(h.as(null, `select public.challenges_mine()`))).toBe('42501');
  });
});

describe('migration', () => {
  it('refuses to roll back once a challenge has paid', async () => {
    expect(await h.fails(db.exec(rollback(FILE)))).toBe('55000');
  });

  it('rolls back on a clean database and applies again', async () => {
    const fresh = await database();
    for (const m of MIGRATIONS.filter((m) => m > FILE).reverse()) await fresh.exec(rollback(m));
    await fresh.exec(rollback(FILE));
    const fh = helpers(fresh);
    expect(await fh.admin(`select to_regprocedure('public.challenge_claim(text)') f, to_regclass('private.challenges') t`)).toEqual([{ f: null, t: null }]);
    await fresh.exec(migration(FILE));
    for (const m of MIGRATIONS.filter((m) => m > FILE)) await fresh.exec(migration(m));
    expect(await fh.admin(`select count(*)::int n from private.challenge_rules`)).toEqual([{ n: 1 }]);
    await fresh.close();
  }, 60_000);
});
