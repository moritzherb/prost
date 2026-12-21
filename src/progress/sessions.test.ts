import { beforeEach, describe, expect, it, vi } from 'vitest';

// The server, as the phone sees it: every call, and whether this phone is signed in.
const calls: { fn: string; args: Record<string, unknown> }[] = [];
let signedIn = true;
let fail: string | null = null;
let next = 0;
vi.mock('../net/cloud', () => ({
  cloudOn: true,
  alreadySignedIn: async () =>
    signedIn
      ? {
          rpc: async (fn: string, args: Record<string, unknown>) => {
            calls.push({ fn, args });
            if (fail) return { data: null, error: { code: fail } };
            return { data: fn === 'session_open' ? `s${++next}` : 0, error: null };
          },
        }
      : null,
}));

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  calls.length = 0;
  signedIn = true;
  fail = null;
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

  it('does nothing on a phone that is not signed in (no account is made for it)', async () => {
    signedIn = false;
    const { finishGame, startGame } = await import('./sessions');
    startGame('speed');
    await finishGame('speed');
    expect(calls).toEqual([]);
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
});
