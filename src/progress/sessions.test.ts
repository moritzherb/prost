import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// The server, as the phone sees it: every call, and whether this phone is signed in.
const calls: { fn: string; args: Record<string, unknown> }[] = [];
let signedIn = true;
/** Signing in (or making the guest) fails: offline, or the server's limit. */
let refused: false | string = false;
let guests = 0;
let fail: string | null = null;
let reward: unknown = null;
let next = 0;
const server = {
  rpc: async (fn: string, args: Record<string, unknown>) => {
    calls.push({ fn, args });
    if (fail) return { data: null, error: { code: fail } };
    return { data: fn === 'session_open' ? `s${++next}` : fn === 'game_reward' ? reward : 0, error: null };
  },
};
const { CloudError } = vi.hoisted(() => ({
  CloudError: class extends Error {
    constructor(readonly kind: string) {
      super(kind);
    }
  },
}));
vi.mock('../net/cloud', () => ({
  CloudError,
  cloudOn: true,
  alreadySignedIn: async () => (signedIn ? server : null),
  signedIn: async () => {
    if (!signedIn) {
      if (refused) throw new CloudError(refused);
      guests++;
      signedIn = true;
    }
    return server;
  },
}));

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  calls.length = 0;
  signedIn = true;
  refused = false;
  guests = 0;
  fail = null;
  reward = null;
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => store.set(k, v),
    removeItem: (k: string) => store.delete(k),
  });
});

const names = () => calls.map((c) => c.fn);

describe('verified sessions on the phone', () => {
  it('opens a session at the start and reports only the session at the end: no XP, no times, no counts', async () => {
    const { finishGame, startGame } = await import('./sessions');
    startGame('trash');
    await finishGame('trash');
    await vi.waitFor(() => expect(names()).toHaveLength(3));
    // The report first: opening a session abandons the host's unfinished one on the server.
    expect(names()).toEqual(['session_open', 'session_finish', 'session_open']);
    const finish = calls.find((c) => c.fn === 'session_finish')!;
    expect(finish.args).toEqual({ p_session: expect.any(String), p_completed: true, p_winner: null, p_solved: false });
    expect(calls[0].args).toEqual({ p_game: 'trash', p_room: false });
  });

  it('makes the guest at the first game on a phone that is not signed in, and counts that game', async () => {
    signedIn = false;
    const { finishGame, startGame } = await import('./sessions');
    startGame('speed');
    await finishGame('speed');
    startGame('trash');
    await vi.waitFor(() => expect(names().filter((n) => n === 'session_open')).toHaveLength(2));
    expect(guests).toBe(1);
    expect(names().slice(0, 2)).toEqual(['session_open', 'session_finish']);
  });

  it('never starts the clock of a running game over, but does for the next one', async () => {
    const { finishGame, leaveGame, startGame } = await import('./sessions');
    const tick = () => new Promise((r) => setTimeout(r, 0));
    leaveGame('trash');
    startGame('pub-quiz');
    await tick();
    startGame('pub-quiz');
    await tick();
    expect(names()).toEqual(['session_open']);
    await finishGame('pub-quiz');
    await tick();
    calls.length = 0;
    startGame('pub-quiz');
    await tick();
    startGame('pub-quiz');
    await tick();
    expect(names()).toEqual(['session_open']);
  });

  it('makes no guest just to look for reports to send', async () => {
    signedIn = false;
    const { flushFinishes } = await import('./sessions');
    await flushFinishes();
    expect(guests).toBe(0);
  });

  it('reports a session once, and never another game\'s', async () => {
    const { finishGame, startGame } = await import('./sessions');
    startGame('speed');
    await finishGame('trash');
    await finishGame('speed');
    await finishGame('speed');
    expect(names().filter((n) => n === 'session_finish')).toHaveLength(2);
    expect(new Set(calls.filter((c) => c.fn === 'session_finish').map((c) => c.args.p_session)).size).toBe(2);
  });

  it('keeps a report the network dropped, and sends it later', async () => {
    const { finishGame, flushFinishes, startGame } = await import('./sessions');
    startGame('palace');
    await new Promise((r) => setTimeout(r, 0));
    fail = 'network';
    await finishGame('palace');
    expect(JSON.parse(store.get('prost:session-finish') ?? '[]')).toHaveLength(1);
    fail = null;
    await flushFinishes();
    expect(JSON.parse(store.get('prost:session-finish') ?? '[]')).toEqual([]);
  });

  it('sends a report kept from before ahead of opening the next session, and opens only the latest', async () => {
    const { finishGame, startGame } = await import('./sessions');
    startGame('palace');
    await new Promise((r) => setTimeout(r, 0));
    fail = 'network';
    await finishGame('palace', false, false);
    fail = null;
    calls.length = 0;
    startGame('trash');
    startGame('speed');
    await vi.waitFor(() => expect(names()).toContain('session_open'));
    await new Promise((r) => setTimeout(r, 0));
    expect(names()).toEqual(['session_finish', 'session_open']);
    expect(calls[1].args.p_game).toBe('speed');
  });

  it('reports a game without a final screen once it is left, and opens nothing after', async () => {
    const { leaveGame, reachedEnd, startGame } = await import('./sessions');
    startGame('who-drinks');
    reachedEnd('who-drinks');
    leaveGame('who-drinks');
    await vi.waitFor(() => expect(names()).toContain('session_finish'));
    expect(names().filter((n) => n === 'session_open')).toHaveLength(1);
    leaveGame('who-drinks');
    await new Promise((r) => setTimeout(r, 0));
    expect(names().filter((n) => n === 'session_finish')).toHaveLength(1);
  });

  describe('when the server is not reachable at the start', () => {
    beforeEach(() => void vi.useFakeTimers());
    afterEach(async () => {
      const { leaveGame } = await import('./sessions');
      leaveGame('war');
      vi.useRealTimers();
    });
    const lost = async () => {
      const { onUncounted } = await import('./sessions');
      const seen = vi.fn();
      return { seen, stop: onUncounted(seen) };
    };

    it('keeps trying while the game runs, and counts it from then on', async () => {
      signedIn = false;
      refused = 'offline';
      const { finishGame, startGame } = await import('./sessions');
      const { seen, stop } = await lost();
      startGame('war');
      await vi.advanceTimersByTimeAsync(6000);
      expect(calls).toEqual([]);
      refused = false;
      await vi.advanceTimersByTimeAsync(20_000);
      expect(names()).toEqual(['session_open']);
      expect(guests).toBe(1);
      reward = { coins: 5 };
      await finishGame('war', false, false);
      expect(names()).toEqual(['session_open', 'session_finish', 'game_reward']);
      expect(seen).not.toHaveBeenCalled();
      stop();
    });

    it.each([
      ['offline', 'server'],
      ['captcha', 'captcha'],
      ['captcha-down', 'captcha-down'],
    ])('no guest because of "%s": the note says "%s"', async (kind, why) => {
      signedIn = false;
      refused = kind;
      const { finishGame, startGame } = await import('./sessions');
      const { seen, stop } = await lost();
      startGame('war');
      await vi.advanceTimersByTimeAsync(6000);
      await finishGame('war', false, false);
      expect(seen.mock.calls).toEqual([[why]]);
      stop();
    });

    it('says so when a finished game never got a session', async () => {
      signedIn = false;
      refused = 'offline';
      const { finishGame, startGame } = await import('./sessions');
      const { seen, stop } = await lost();
      startGame('war');
      await vi.advanceTimersByTimeAsync(60_000);
      await finishGame('war', false, false);
      expect(seen).toHaveBeenCalledTimes(1);
      stop();
    });

    it('says so when the session came too late for the game to count', async () => {
      refused = 'offline';
      signedIn = false;
      const { finishGame, startGame } = await import('./sessions');
      const { seen, stop } = await lost();
      startGame('war');
      await vi.advanceTimersByTimeAsync(4000);
      refused = false;
      await vi.advanceTimersByTimeAsync(4000);
      await finishGame('war', false, false);
      expect(names()).toContain('session_finish');
      expect(seen).toHaveBeenCalledTimes(1);
      stop();
    });

    it('says nothing about a game that was too short, or one the server does not count', async () => {
      const { finishGame, startGame } = await import('./sessions');
      const { seen, stop } = await lost();
      startGame('war');
      await finishGame('war', false, false);
      fail = '22023';
      startGame('war');
      await vi.advanceTimersByTimeAsync(120_000);
      await finishGame('war', false, false);
      expect(names().filter((n) => n === 'session_open')).toHaveLength(2);
      expect(seen).not.toHaveBeenCalled();
      stop();
    });

    it('stops trying once the game is left', async () => {
      signedIn = false;
      refused = 'offline';
      const { leaveGame, startGame } = await import('./sessions');
      startGame('war');
      await vi.advanceTimersByTimeAsync(1000);
      leaveGame('war');
      refused = false;
      await vi.advanceTimersByTimeAsync(120_000);
      expect(guests).toBe(0);
      expect(calls).toEqual([]);
    });

    it('does not open the next session over a report that is still waiting (that would abandon the finished game)', async () => {
      const { finishGame, startGame } = await import('./sessions');
      startGame('war');
      await vi.advanceTimersByTimeAsync(0);
      fail = 'network';
      await finishGame('war');
      await vi.advanceTimersByTimeAsync(3000);
      expect(names().filter((n) => n === 'session_open')).toHaveLength(1);
      fail = null;
      await vi.advanceTimersByTimeAsync(20_000);
      expect(names().slice(-2)).toEqual(['session_finish', 'session_open']);
    });

    it('says so when the server no longer knows a finished game', async () => {
      const { finishGame, startGame } = await import('./sessions');
      const { seen, stop } = await lost();
      startGame('war');
      await vi.advanceTimersByTimeAsync(0);
      fail = 'P0002';
      await finishGame('war', false, false);
      expect(seen).toHaveBeenCalledTimes(1);
      expect(JSON.parse(store.get('prost:session-finish') ?? '[]')).toEqual([]);
      stop();
    });
  });
});
