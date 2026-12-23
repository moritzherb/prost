import type { PGlite } from '@electric-sql/pglite';
import { beforeAll, describe, expect, it } from 'vitest';
import { database, helpers, migration, MIGRATIONS, rollback } from './pg';

/* supabase/migrations/20261229000000_achievement_rewards.sql: reward types (E13), 500 and 1,000 games (E10), verified account (E11). */

const FILE = '20261229000000_achievement_rewards.sql';
let db: PGlite;
let h: ReturnType<typeof helpers>;

type Mine = { unlocked: string[]; verified: boolean; rewards: Record<string, { xp: number | null; coins: number | null }>; stats: Record<string, number> };
const mine = (who: string) => h.one<Mine>(who, 'select public.achievements_mine()');
const coins = (who: string, source: string) => h.admin<{ amount: number }>(`select amount from private.coin_ledger where owner = $1 and source = $2`, [who, source]).then((r) => r.map((x) => x.amount));
const xp = (who: string, source: string) => h.admin<{ xp: number }>(`select xp from private.xp_ledger where owner = $1 and source = $2`, [who, source]).then((r) => r.map((x) => x.xp));
const consistent = () =>
  h.admin(`select owner from private.coin_wallets w where balance <> (select coalesce(sum(amount), 0) from private.coin_ledger l where l.owner = w.owner)`);

/** `n` more verified games, 15 a game day, from long ago (one statement: fast enough for 1,000). */
async function games(who: string, n: number) {
  await h.admin(
    `with s as (
       insert into private.game_sessions (host, game, room, opened_at, started_at, finished_at)
       select $1, 'trash', false, t, t, t from (select now() - make_interval(days => (400 - i / 15)::int) t
         from generate_series((select count(*) from private.plays where owner = $1), (select count(*) from private.plays where owner = $1) + $2 - 1) i) x
       returning id, started_at
     )
     insert into private.plays (owner, session, game, room, full_length, solved, game_day, at)
     select $1, id, 'trash', false, true, false, private.game_day(started_at), started_at from s`,
    [who, n],
  );
}
const identity = (who: string, provider: string) => h.admin(`insert into auth.identities (user_id, provider) values ($1, $2)`, [who, provider]);

beforeAll(async () => {
  db = await database('20270101');
  h = helpers(db);
}, 60_000);

describe('reward types (E13)', () => {
  it('lists each achievement with XP, Dice Coins or nothing, and marks the unapproved values provisional', async () => {
    const me = await h.user();
    const m = await mine(me);
    expect(m.rewards['first-game']).toEqual({ xp: 75, coins: null });
    expect(m.rewards['games-500']).toEqual({ xp: 500, coins: null });
    expect(m.rewards['verified-account']).toEqual({ xp: null, coins: 100 });
    expect(await h.admin(`select id from private.achievements where provisional order by id`)).toEqual([{ id: 'games-1000' }, { id: 'games-500' }, { id: 'verified-account' }]);
    expect(await h.fails(h.admin(`update private.achievements set coins = 0 where id = 'first-game'`))).toBe('23514');
  });

  it('pays XP only, Dice Coins only, both or nothing, each once', async () => {
    await h.admin(`update private.achievements set xp = null, coins = null where id = 'games-10'`);
    await h.admin(`update private.achievements set xp = 200, coins = 40 where id = 'games-50'`);
    await h.admin(`update private.achievements set xp = null, coins = 25 where id = 'tried-5'`);
    const me = await h.user();
    await games(me, 50);
    const m = await mine(me);
    expect(m.unlocked).toEqual(expect.arrayContaining(['first-game', 'games-10', 'games-50']));
    expect(await xp(me, 'ach:first-game')).toEqual([75]);
    expect(await coins(me, 'ach:first-game')).toEqual([]);
    expect(await xp(me, 'ach:games-10')).toEqual([]);
    expect(await coins(me, 'ach:games-10')).toEqual([]);
    expect(await xp(me, 'ach:games-50')).toEqual([200]);
    expect(await coins(me, 'ach:games-50')).toEqual([40]);
    expect(m.unlocked).not.toContain('tried-5');
    // Asking again, or a second phone asking, pays nothing more.
    await mine(me);
    await mine(me);
    expect(await coins(me, 'ach:games-50')).toEqual([40]);
    expect(await h.admin(`select kind from private.coin_ledger where owner = $1 and source like 'ach:%'`, [me])).toEqual([{ kind: 'achievement' }]);
    expect(await consistent()).toEqual([]);
    await db.exec(`update private.achievements set xp = 75, coins = null where id in ('games-10', 'tried-5'); update private.achievements set xp = 200, coins = null where id = 'games-50'`);
  });

  it('gives a guest the unlock but the coins only once it is an account, and never twice through a merge', async () => {
    await h.admin(`update private.achievements set coins = 30 where id = 'games-10'`);
    const guest = await h.user({ guest: true });
    await games(guest, 10);
    expect((await mine(guest)).unlocked).toContain('games-10');
    expect(await coins(guest, 'ach:games-10')).toEqual([]);

    const account = await h.user();
    await games(account, 10);
    await mine(account);
    expect(await coins(account, 'ach:games-10')).toEqual([30]);
    const secret = await h.one<string>(guest, 'select public.account_merge_ticket()');
    await h.one(account, 'select public.account_merge($1)', [secret]);
    await mine(account);
    expect(await h.admin(`select amount from private.coin_ledger where owner = $1 and source like '%ach:games-10'`, [account])).toEqual([{ amount: 30 }]);

    // A guest that becomes an account (same id) is paid at its next check.
    const upgraded = await h.user({ guest: true });
    await games(upgraded, 10);
    await mine(upgraded);
    await h.admin(`update auth.users set is_anonymous = false where id = $1`, [upgraded]);
    await mine(upgraded);
    expect(await coins(upgraded, 'ach:games-10')).toEqual([30]);
    expect(await consistent()).toEqual([]);
    await h.admin(`update private.achievements set coins = null where id = 'games-10'`);
  });

  it('keeps the table and the payment step away from phones', async () => {
    const me = await h.user();
    expect(await h.fails(h.as(me, `select * from private.achievements`))).toBe('42501');
    expect(await h.fails(h.as(me, `select private.achievement_coins('${me}')`))).toBe('42501');
    expect(await h.fails(h.as(me, `select private.verified('${me}')`))).toBe('42501');
  });
});

describe('500 and 1,000 games (E10)', () => {
  it('unlocks from verified games only, at most 15 counted a game day, once', async () => {
    const me = await h.user();
    await games(me, 499);
    let m = await mine(me);
    expect(m.stats.games).toBe(499);
    expect(m.unlocked).not.toContain('games-500');
    await games(me, 1);
    m = await mine(me);
    expect(m.unlocked).toContain('games-500');
    expect(m.unlocked).not.toContain('games-1000');
    await games(me, 500);
    m = await mine(me);
    expect(m.stats.games).toBe(1000);
    expect(m.unlocked).toContain('games-1000');
    await mine(me);
    expect(await xp(me, 'ach:games-500')).toEqual([500]);
    expect(await xp(me, 'ach:games-1000')).toEqual([500]);
  }, 60_000);

  it('does not count more than 15 games on one game day', async () => {
    const me = await h.user();
    // 600 games on a single day count as 15.
    await h.admin(
      `with s as (insert into private.game_sessions (host, game, room, opened_at, started_at, finished_at)
         select $1, 'trash', false, now() - interval '3 days', now() - interval '3 days', now() - interval '3 days' from generate_series(1, 600) returning id, started_at)
       insert into private.plays (owner, session, game, room, full_length, solved, game_day, at)
       select $1, id, 'trash', false, true, false, private.game_day(started_at), started_at from s`,
      [me],
    );
    const m = await mine(me);
    expect(m.stats.games).toBe(15);
    expect(m.unlocked).not.toContain('games-500');
  });
});

describe('verified account (E11)', () => {
  it('needs Apple, Google or a confirmed email, on a permanent account', async () => {
    const plain = await h.user();
    expect((await mine(plain)).verified).toBe(false);
    expect((await mine(plain)).unlocked).not.toContain('verified-account');

    // An email identity whose address is not confirmed yet does not count.
    const unconfirmed = await h.user();
    await identity(unconfirmed, 'email');
    expect((await mine(unconfirmed)).unlocked).not.toContain('verified-account');
    await h.admin(`update auth.users set email_confirmed_at = now() where id = $1`, [unconfirmed]);
    const m = await mine(unconfirmed);
    expect(m.verified).toBe(true);
    expect(m.unlocked).toContain('verified-account');
    expect(await coins(unconfirmed, 'ach:verified-account')).toEqual([100]);
    expect(await xp(unconfirmed, 'ach:verified-account')).toEqual([]);

    for (const provider of ['apple', 'google']) {
      const who = await h.user();
      await identity(who, provider);
      expect((await mine(who)).unlocked).toContain('verified-account');
    }

    // A confirmed address without an email identity (another provider set it) is not enough alone.
    const other = await h.user();
    await identity(other, 'github');
    await h.admin(`update auth.users set email_confirmed_at = now() where id = $1`, [other]);
    expect((await mine(other)).unlocked).not.toContain('verified-account');

    // A guest never counts, whatever its identities say.
    const guest = await h.user({ guest: true });
    await identity(guest, 'google');
    expect((await mine(guest)).verified).toBe(false);
  });

  it('pays once, however often it is checked', async () => {
    const me = await h.user();
    await identity(me, 'apple');
    for (let i = 0; i < 5; i++) await mine(me);
    expect(await coins(me, 'ach:verified-account')).toEqual([100]);
    expect(await h.admin(`select count(*)::int n from private.achievement_unlocks where owner = $1 and achievement = 'verified-account'`, [me])).toEqual([{ n: 1 }]);
  });
});

describe('migration', () => {
  it('refuses to roll back once these achievements are in use', async () => {
    expect(await h.fails(db.exec(rollback(FILE)))).toBe('55000');
    expect(await h.admin(`select count(*)::int n from private.achievements where id = 'verified-account'`)).toEqual([{ n: 1 }]);
  });

  it('rolls back to the earlier definitions on a clean database and applies again', async () => {
    const fresh = await database();
    const fh = helpers(fresh);
    const fns = ['private.achievement_award', 'private.evaluate_achievements', 'public.achievements_mine'];
    const now = await fh.defs(fns);
    for (const m of MIGRATIONS.filter((m) => m > FILE).reverse()) await fresh.exec(rollback(m));
    const after = await fh.defs(fns);
    await fresh.exec(rollback(FILE));
    const before = await database(FILE.slice(0, 14));
    expect(await fh.defs(fns)).toBe(await helpers(before).defs(fns));
    expect(await fh.admin(`select count(*)::int n, bool_and(xp is not null) x from private.achievements`)).toEqual(await helpers(before).admin(`select count(*)::int n, bool_and(xp is not null) x from private.achievements`));
    await before.close();
    await fresh.exec(migration(FILE));
    expect(await fh.defs(fns)).toBe(after);
    for (const m of MIGRATIONS.filter((m) => m > FILE)) await fresh.exec(migration(m));
    expect(await fh.defs(fns)).toBe(now);
    await fresh.close();
  }, 60_000);
});
