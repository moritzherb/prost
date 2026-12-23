import { beforeEach, describe, expect, it, vi } from 'vitest';

/** Friends by username, "active now" and verified stats (batch 4.4), against a fake backend. */
const fake = vi.hoisted(() => {
  const s = { calls: [] as [string, unknown][], data: {} as Record<string, unknown>, signedIn: true, store: new Map<string, unknown>() };
  const client = {
    rpc: async (fn: string, args: unknown) => {
      s.calls.push([fn, args]);
      const d = s.data[fn];
      return typeof d === 'function' ? (d as (a: unknown) => unknown)(args) : { data: d ?? null, error: null };
    },
  };
  return { s, client };
});
vi.mock('./cloud', async (original) => ({
  ...(await original<typeof import('./cloud')>()),
  cloudOn: true,
  signedIn: async () => fake.client,
  alreadySignedIn: async () => (fake.s.signedIn ? fake.client : null),
}));
vi.mock('../lib/storage', () => ({
  load: (k: string, f: unknown) => (fake.s.store.has(k) ? fake.s.store.get(k) : f),
  save: (k: string, v: unknown) => void fake.s.store.set(k, v),
}));

import { addFriendTyped, addTarget, listFriends, profileStats, readVerified, socialMe, watchPresence } from './social';

const s = fake.s;
beforeEach(() => {
  s.calls = [];
  s.data = {};
  s.signedIn = true;
  s.store.clear();
});

describe('adding by code or username', () => {
  it('tells a friend code from a username', () => {
    expect(addTarget('ABCD-EFGH')).toBe('code');
    expect(addTarget('abcd efgh')).toBe('code');
    expect(addTarget('@ann_w')).toBe('username');
    expect(addTarget('ann.w')).toBe('username');
    // O, I, L, 0 and 1 aren't in the code alphabet: an 8-letter word with one is a username.
    expect(addTarget('partyboy')).toBe('username');
    expect(addTarget('ABCDEFGH')).toBe('both');
    expect(addTarget('ab')).toBeNull();
    expect(addTarget('@a')).toBeNull();
    expect(addTarget('not a name!')).toBeNull();
  });

  it('asks by username without the @, and by code first when it could be either', async () => {
    s.data.friend_add_username = 'requested';
    expect(await addFriendTyped('@Ann_W')).toBe('requested');
    expect(s.calls).toEqual([['friend_add_username', { p_name: 'Ann_W' }]]);

    s.calls = [];
    s.data.friend_add = 'not-found';
    expect(await addFriendTyped('ABCDEFGH')).toBe('requested');
    expect(s.calls.map((c) => c[0])).toEqual(['friend_add', 'friend_add_username']);

    s.calls = [];
    s.data.friend_add = 'friends';
    expect(await addFriendTyped('ABCD-EFGH')).toBe('friends');
    expect(s.calls).toEqual([['friend_add', { p_handle: 'ABCDEFGH' }]]);

    s.calls = [];
    expect(await addFriendTyped('!!')).toBe('not-found');
    expect(s.calls).toEqual([]);
  });
});

describe('what the server says', () => {
  it('reads usernames and active now, only for friends', async () => {
    s.data.social_friends = [
      { handle: 'AAAAAAAA', name: 'A', color: '#112233', state: 'friend', username: 'ann_w', online: true },
      { handle: 'BBBBBBBB', name: 'B', color: '#112233', state: 'outgoing', username: null, online: true },
      { handle: 'CCCCCCCC', name: 'C', color: '#112233', state: 'friend', username: 'bad name!', online: null },
    ];
    expect((await listFriends()).map((f) => [f.name, f.username, f.online])).toEqual([
      ['A', 'ann_w', true],
      ['B', null, null],
      ['C', null, null],
    ]);
  });

  it('reads the online switch and the username on your own profile', async () => {
    s.data.social_me = [{ handle: 'AAAAAAAA', name: 'A', color: '#112233', show_activity: true, show_stats: false, show_online: false, username: 'ann_w' }];
    expect(await socialMe()).toMatchObject({ showStats: false, showOnline: false, username: 'ann_w' });
  });

  it('keeps verified stats to whole, non-negative numbers', () => {
    expect(readVerified({ games: 3, wins: 1.7, losses: -2, achievements: 'x', by_game: { trash: 2, speed: 0, bad: 'y' } })).toEqual({ games: 3, wins: 1, losses: 0, achievements: 0, byGame: { trash: 2 } });
    expect(readVerified(null)).toBeNull();
  });

  it("never signs in just to read stats, and passes a friend's code", async () => {
    s.signedIn = false;
    expect(await profileStats()).toBeNull();
    expect(s.calls).toEqual([]);
    s.signedIn = true;
    s.data.profile_stats = { games: 1, wins: 0, losses: 0, achievements: 0 };
    expect(await profileStats('ABCDEFGH')).toEqual({ games: 1, wins: 0, losses: 0, achievements: 0, byGame: {} });
    expect(s.calls).toEqual([['profile_stats', { p_handle: 'ABCDEFGH' }]]);
  });
});

describe('active now heartbeat', () => {
  function env(visible: boolean) {
    const timers = new Map<number, () => void>();
    let id = 0;
    let listener: (() => void) | null = null;
    const doc = {
      visibilityState: visible ? 'visible' : 'hidden',
      addEventListener: (_: string, fn: () => void) => void (listener = fn),
      removeEventListener: () => void (listener = null),
    } as unknown as Document;
    const win = {
      setInterval: (fn: () => void) => (timers.set(++id, fn), id),
      clearInterval: (n: number) => void timers.delete(n),
    } as unknown as Window;
    return { doc, win, timers, fire: () => listener?.(), tick: () => [...timers.values()].forEach((f) => f()) };
  }
  const flush = () => new Promise((r) => setTimeout(r, 0));
  const beats = () => s.calls.filter((c) => c[0] === 'social_heartbeat').length;

  it('beats only on a joined phone in front, again on every tick, and stops when hidden', async () => {
    const e = env(true);
    const stop = watchPresence(e.win, e.doc);
    await flush();
    expect(beats()).toBe(0); // not joined yet
    s.store.set('social', 'ABCDEFGH');
    e.tick();
    await flush();
    expect(beats()).toBe(1);
    (e.doc as { visibilityState: string }).visibilityState = 'hidden';
    e.fire();
    expect(e.timers.size).toBe(0);
    (e.doc as { visibilityState: string }).visibilityState = 'visible';
    e.fire();
    await flush();
    expect(beats()).toBe(2);
    expect(e.timers.size).toBe(1);
    stop();
    expect(e.timers.size).toBe(0);
  });

  it('does nothing while the app starts hidden', () => {
    s.store.set('social', 'ABCDEFGH');
    const e = env(false);
    watchPresence(e.win, e.doc);
    expect(beats()).toBe(0);
    expect(e.timers.size).toBe(0);
  });
});
