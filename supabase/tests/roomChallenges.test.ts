import type { PGlite } from '@electric-sql/pglite';
import { randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import { database, helpers, migration, rollback } from './pg';

/*
 * supabase/migrations/20270109000000_room_challenge_participants.sql: a room challenge counts only
 * rooms that another account played too. Everything here goes through the calls a phone makes.
 */

const FILE = '20270109000000_room_challenge_participants.sql';
const DAILY = 'daily-room-1';
const WEEKLY = 'weekly-room-5';
let db: PGlite;
let h: ReturnType<typeof helpers>;

type Challenge = { id: string; progress: number; claimed: boolean };
const claim = (who: string, id = DAILY) => h.one<{ claimed: boolean; coins: number }>(who, 'select public.challenge_claim($1)', [id]);
const refused = (who: string, id = DAILY) => h.fails(claim(who, id));
const progress = async (who: string, id = DAILY) => (await h.one<{ challenges: Challenge[] }>(who, 'select public.challenges_mine()')).challenges.find((c) => c.id === id)!.progress;
/** What challenges have paid an account in all, after what a merge took back. */
const paid = async (who: string) => (await h.admin<{ n: number }>(`select coalesce(sum(amount), 0)::int n from private.coin_ledger where owner = $1 and kind in ('challenge', 'reconcile')`, [who]))[0].n;
const uneven = () => h.admin(`select owner from private.coin_wallets w where balance <> (select coalesce(sum(amount), 0) from private.coin_ledger l where l.owner = w.owner)`);

const open = (host: string, room = true) => h.one<string>(host, `select public.session_open('speed', $1)`, [room]);
const join = (who: string, s: string) => h.as(who, 'select public.session_join($1)', [s]);
const begin = (host: string, s: string) => h.as(host, 'select public.session_begin($1)', [s]);
const finish = (who: string, s: string, completed = true) => h.one<number>(who, 'select public.session_finish($1, $2)', [s, completed]);
/** The game has been running for 20 minutes: long enough to count. */
const age = async (s: string) => {
  await h.admin(`update private.game_sessions set started_at = started_at - interval '20 minutes' where id = $1`, [s]);
  await h.admin(`update private.session_seats set joined_at = joined_at - interval '20 minutes' where session = $1`, [s]);
};
/** One finished room of these accounts, the first one hosting. */
async function room(...who: string[]) {
  const s = await open(who[0]);
  for (const w of who.slice(1)) await join(w, s);
  await begin(who[0], s);
  await age(s);
  for (const w of who) await finish(w, s);
  return s;
}
const merge = async (guest: string, account: string) => h.one(account, 'select public.account_merge($1)', [await h.one<string>(guest, 'select public.account_merge_ticket()')]);

const on = (x: PGlite) => x.exec(`update private.challenge_rules set enabled = true; update private.challenges set active = (metric = 'room')`);

beforeAll(async () => {
  db = await database();
  h = helpers(db);
  await on(db);
}, 60_000);

describe('who can claim a room challenge', () => {
  it('everyone who finished a room together, 15 for the daily one, account or guest', async () => {
    const who = [await h.user(), await h.user({ guest: true }), await h.user()];
    await room(...who);
    for (const w of who) {
      expect(await progress(w)).toBe(1);
      expect(await claim(w)).toMatchObject({ claimed: true, coins: 15 });
      expect(await paid(w)).toBe(15);
    }
  });

  it('the weekly one after five rooms, not after four', async () => {
    const [a, b] = [await h.user(), await h.user()];
    for (let i = 0; i < 4; i++) await room(a, b);
    expect(await progress(a, WEEKLY)).toBe(4);
    expect(await refused(a, WEEKLY)).toBe('22023');
    await room(b, a);
    expect(await claim(a, WEEKLY)).toMatchObject({ claimed: true, coins: 50 });
  });

  it('nobody for a room played alone, however often', async () => {
    const a = await h.user();
    for (let i = 0; i < 5; i++) await room(a);
    expect(await progress(a)).toBe(0);
    expect(await progress(a, WEEKLY)).toBe(0);
    expect(await refused(a)).toBe('22023');
    expect(await refused(a, WEEKLY)).toBe('22023');
    expect(await paid(a)).toBe(0);
  });

  it('nobody for a game on one phone', async () => {
    const a = await h.user();
    const s = await open(a, false);
    await age(s);
    await finish(a, s);
    expect(await refused(a)).toBe('22023');
  });

  it('it counts once the second player has finished too, not before', async () => {
    const [a, b] = [await h.user(), await h.user()];
    const s = await open(a);
    await join(b, s);
    await begin(a, s);
    await age(s);
    await finish(a, s);
    expect(await refused(a)).toBe('22023');
    await finish(b, s);
    expect(await claim(a)).toMatchObject({ claimed: true });
  });

  it('nobody when the only other player left, or stopped before the end', async () => {
    for (const gone of ['other game', 'stopped'] as const) {
      const [a, b] = [await h.user(), await h.user()];
      const s = await open(a);
      await join(b, s);
      await begin(a, s);
      await age(s);
      if (gone === 'other game') await open(b, false);
      await finish(b, s, gone === 'other game');
      await finish(a, s);
      expect([gone, await refused(a), await refused(b)]).toEqual([gone, '22023', '22023']);
    }
  });

  it('nobody for a room that ended under the minimum length', async () => {
    const [a, b] = [await h.user(), await h.user()];
    const s = await open(a);
    await join(b, s);
    await begin(a, s);
    await finish(a, s);
    await finish(b, s);
    expect(await refused(a)).toBe('22023');
    expect(await refused(b)).toBe('22023');
  });
});

describe('players who were not in the room, and made-up records', () => {
  it('an outsider with the room id cannot join late, report or claim', async () => {
    const [a, b, out] = [await h.user(), await h.user(), await h.user()];
    const s = await open(a);
    await join(b, s);
    await begin(a, s);
    await age(s);
    expect(await h.fails(join(out, s))).toBe('55000');
    expect(await finish(out, s)).toBe(0);
    await finish(a, s);
    await finish(b, s);
    expect(await finish(out, s)).toBe(0);
    expect(await h.admin(`select 1 from private.plays where owner = $1`, [out])).toEqual([]);
    expect(await refused(out)).toBe('22023');
    // Nor does an outsider's report give a lone host the second player.
    const lone = await h.user();
    const l = await open(lone);
    await begin(lone, l);
    await age(l);
    await finish(out, l);
    await finish(lone, l);
    expect(await refused(lone)).toBe('22023');
  });

  it('a forged room id is refused everywhere', async () => {
    const a = await h.user();
    const fake = randomUUID();
    expect(await h.fails(join(a, fake))).toBe('P0002');
    expect(await h.fails(begin(a, fake))).toBe('P0002');
    expect(await h.fails(finish(a, fake))).toBe('P0002');
    expect(await h.fails(join(a, await open(await h.user(), false)))).toBe('P0002');
    expect(await refused(a)).toBe('22023');
  });

  it('phones cannot write or change seats, games, wins, challenges or coins, nor ask as someone else', async () => {
    const [a, b] = [await h.user(), await h.user()];
    const s = await room(a);
    for (const [sql, args] of [
      [`insert into private.session_seats (session, account) values ($1, $2)`, [s, b]],
      [`insert into private.plays (owner, session, game, room, full_length, solved, game_day) values ($2, $1, 'speed', true, true, false, current_date)`, [s, b]],
      [`insert into private.wins (session, winner, game_day) values ($1, $2, current_date)`, [s, a]],
      [`update private.game_sessions set room = true where id = $1`, [s]],
      [`update private.challenges set target = 0`, []],
      [`insert into private.coin_ledger (owner, source, kind, amount) values ($1, 'challenge:x:y', 'challenge', 15)`, [a]],
      [`select private.challenge_progress($1, 'room', current_date, current_date)`, [a]],
      [`select private.real_participants($1, 'room')`, [s]],
    ] as [string, string[]][])
      expect([sql, await h.fails(h.as(a, sql, args))]).toEqual([sql, '42501']);
    expect(await h.fails(h.as(null, `select public.challenge_claim($1)`, [DAILY]))).toBe('42501');
    expect(await refused(a)).toBe('22023');
  });
});

describe('paid once', () => {
  it('claims repeated or after more rooms pay nothing again', async () => {
    const [a, b] = [await h.user(), await h.user()];
    await room(a, b);
    expect((await claim(a)).claimed).toBe(true);
    const again = await Promise.all(Array.from({ length: 10 }, () => claim(a)));
    expect(again.every((c) => !c.claimed)).toBe(true);
    await room(a, b);
    expect((await claim(a)).claimed).toBe(false);
    expect(await paid(a)).toBe(15);
  });
});

describe('merging a guest into an account', () => {
  it('a room played with one\'s own guest stops counting', async () => {
    const [guest, account] = [await h.user({ guest: true }), await h.user()];
    await room(account, guest);
    expect(await progress(account)).toBe(1);
    await merge(guest, account);
    expect(await progress(account)).toBe(0);
    expect(await refused(account)).toBe('22023');
    expect(await paid(account)).toBe(0);
  });

  it('claimed by both: one reward stays', async () => {
    const [guest, account] = [await h.user({ guest: true }), await h.user()];
    await room(account, guest);
    await claim(guest);
    await claim(account);
    await merge(guest, account);
    expect(await paid(account)).toBe(15);
    expect(await h.fails(claim(account))).toBe('22023');
    expect(await uneven()).toEqual([]);
  });

  it('claimed by the guest: the account cannot claim it again', async () => {
    const [guest, account, friend] = [await h.user({ guest: true }), await h.user(), await h.user()];
    await room(guest, friend);
    await claim(guest);
    await merge(guest, account);
    await room(account, friend);
    expect((await claim(account)).claimed).toBe(false);
    expect(await paid(account)).toBe(15);
  });

  it('a guest that goes on playing, claims again and merges again adds nothing', async () => {
    const [guest, account, friend] = [await h.user({ guest: true }), await h.user(), await h.user()];
    const merged = [];
    for (let i = 0; i < 3; i++) {
      await room(guest, friend);
      expect((await claim(guest)).claimed).toBe(true);
      merged.push(await h.fails(merge(guest, account)));
      expect([i, await paid(account)]).toEqual([i, 15]);
    }
    // The first brings the reward, the second is taken back, the third is refused as a whole.
    expect(merged).toEqual([null, null, '23505']);
    expect(await uneven()).toEqual([]);
  });

  it('rooms with others keep counting, each once, when a player signs in', async () => {
    const [guest, account, friend] = [await h.user({ guest: true }), await h.user(), await h.user()];
    await room(guest, friend);
    await room(account, guest, friend);
    await merge(guest, account);
    expect(await progress(account, WEEKLY)).toBe(2);
    expect(await progress(friend, WEEKLY)).toBe(2);
  });
});

describe('what stays as it was', () => {
  it('the other metrics, room games as games, and the room achievements', async () => {
    const [a, b, lone] = [await h.user(), await h.user(), await h.user()];
    await room(a, b);
    await room(lone);
    const metric = async (who: string, m: string) => (await h.admin<{ n: number }>(`select private.challenge_progress($1, $2, private.utc_today(), private.utc_today()) n`, [who, m]))[0].n;
    for (const w of [a, lone]) expect([await metric(w, 'games'), await metric(w, 'tried'), await metric(w, 'long'), await metric(w, 'wins')]).toEqual([1, 1, 0, 0]);
    const got = async (who: string) => (await h.admin<{ a: string }>(`select achievement a from private.achievement_unlocks where owner = $1 order by 1`, [who])).map((r) => r.a);
    expect(await got(a)).toEqual(['first-game', 'room-first']);
    expect(await got(lone)).toEqual(['first-game']);
  });

  it('rolls back to the earlier rule and forward again', async () => {
    const fresh = await database(FILE);
    const fh = helpers(fresh);
    const fns = ['private.challenge_progress', 'public.challenge_claim'];
    const before = await fh.defs(fns);
    await fresh.exec(migration(FILE));
    const after = await fh.defs(fns);
    expect(after).not.toBe(before);
    await fresh.exec(rollback(FILE));
    expect(await fh.defs(fns)).toBe(before);
    await fresh.exec(migration(FILE));
    expect(await fh.defs(fns)).toBe(after);
    const may = (role: string, f: string) => fh.admin<{ x: boolean }>(`select has_function_privilege($1, $2::regprocedure, 'execute') x`, [role, f]).then((r) => r[0].x);
    expect(await may('authenticated', 'private.challenge_progress(uuid,text,date,date)')).toBe(false);
    expect(await may('authenticated', 'public.challenge_claim(text)')).toBe(true);
    expect(await may('anon', 'public.challenge_claim(text)')).toBe(false);
    // No later migration has changed them: `db` has every migration.
    expect(await h.defs(fns)).toBe(after);
    await fresh.close();
  }, 60_000);
});
