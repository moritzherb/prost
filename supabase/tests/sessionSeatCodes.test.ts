import type { PGlite } from '@electric-sql/pglite';
import { beforeAll, describe, expect, it } from 'vitest';
import { database, helpers, migration, rollback } from './pg';

const FILE = '20270108000000_session_seat_codes.sql';
let db: PGlite;
let h: ReturnType<typeof helpers>;
beforeAll(async () => {
  db = await database();
  h = helpers(db);
}, 60_000);

/** Four established accounts play one room game of Gin; each names `winner(codes)`. */
async function room(name: (codes: string[], who: string[]) => unknown, opts: { guest?: number; beforeLast?: (who: string[]) => Promise<unknown> } = {}) {
  const who = await Promise.all([0, 1, 2, 3].map((i) => h.user({ guest: i === opts.guest })));
  for (const w of who)
    for (let i = 0; i < 5; i++) {
      const [{ id }] = await h.admin<{ id: string }>(`insert into private.game_sessions (host, game, room, opened_at, started_at, finished_at) values ($1, 'war', false, now() - interval '2 days', now() - interval '2 days', now() - interval '1 day') returning id`, [w]);
      await h.admin(`insert into private.plays (owner, session, game, room, full_length, solved, game_day, at) values ($1, $2, 'war', false, true, false, current_date - 2, now() - interval '2 days')`, [w, id]);
    }
  const id = await h.one<string>(who[0], `select public.session_open('gin', true)`);
  for (const w of who.slice(1)) await h.as(w, `select public.session_join($1)`, [id]);
  await h.as(who[0], `select public.session_begin($1)`, [id]);
  await h.admin(`update private.game_sessions set started_at = now() - interval '15 minutes' where id = $1`, [id]);
  await h.admin(`update private.session_seats set joined_at = now() - interval '20 minutes' where session = $1`, [id]);
  const codes = await Promise.all(who.map((w) => h.one<string>(w, `select public.session_seat($1)`, [id])));
  for (const w of who) {
    if (w === who[3]) await opts.beforeLast?.(who);
    await h.as(w, `select public.session_finish($1, true, $2::uuid)`, [id, name(codes, who)]);
  }
  const won = await h.admin<{ winner: string }>(`select winner from private.wins where session = $1`, [id]);
  return { who, id, codes, won: won.map((r) => who.indexOf(r.winner)) };
}

describe('seat codes', () => {
  it('a room names its winner by code: the win goes to the account behind it, with its achievements', async () => {
    const r = await room((codes) => codes[2]);
    expect(r.won).toEqual([2]);
    const got = async (i: number) => (await h.admin<{ achievement: string }>(`select achievement from private.achievement_unlocks where owner = $1`, [r.who[i]])).map((a) => a.achievement);
    expect(await got(2)).toEqual(expect.arrayContaining(['room-first', 'win-1']));
    expect(await got(1)).toContain('room-first');
    expect(await got(1)).not.toContain('win-1');
  });

  it('an account id still names the winner; a code of another room, or a made-up one, names nobody', async () => {
    const a = await room((_c, who) => who[1]);
    expect(a.won).toEqual([1]);
    expect((await room(() => a.codes[1])).won).toEqual([]);
    expect((await room(() => '00000000-0000-4000-8000-000000000009')).won).toEqual([]);
  });

  it('a winner who signs in before the last phone reports keeps the win, once', async () => {
    const account = await h.user();
    const r = await room((codes) => codes[1], {
      guest: 1,
      beforeLast: async (who) => h.as(account, `select public.account_merge($1)`, [await h.one<string>(who[1], `select public.account_merge_ticket()`)]),
    });
    expect(await h.admin(`select winner from private.wins where session = $1`, [r.id])).toEqual([{ winner: account }]);
    expect(await h.admin(`select distinct winner from private.session_seats where session = $1`, [r.id])).toEqual([{ winner: account }]);
  });

  it('a phone gets the code of its own seat only, and no code is an account id', async () => {
    const r = await room(() => null);
    expect(r.won).toEqual([]);
    expect(new Set([...r.codes, ...r.who]).size).toBe(8);
    expect(await h.one(await h.user(), `select public.session_seat($1)`, [r.id])).toBeNull();
    expect(await h.fails(h.as(null, `select public.session_seat($1)`, [r.id]))).toBe('42501');
    expect(await h.fails(h.as(r.who[0], `select code from private.session_seats`))).toBe('42501');
  });

  it('rolls back and forward; stored winners stay', async () => {
    const before = await h.admin(`select session, account, winner from private.session_seats order by 1, 2`);
    await db.exec(rollback(FILE));
    expect((await h.admin<{ n: number }>(`select count(*)::int n from pg_proc where proname in ('session_seat', 'seat_winner')`))[0].n).toBe(0);
    expect(await h.admin(`select session, account, winner from private.session_seats order by 1, 2`)).toEqual(before);
    await db.exec(migration(FILE));
    expect((await room((codes) => codes[0])).won).toEqual([0]);
  });
});
