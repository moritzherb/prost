import { beforeEach, describe, expect, it, vi } from 'vitest';

// The server, as the queue sees it: every xp_game call, and a hook to act while one is in flight.
const calls: string[] = [];
let during: (() => void) | null = null;
vi.mock('../net/cloud', () => ({
  cloudOn: true,
  cloudFail: (e: unknown) => {
    throw e;
  },
  signedIn: async () => ({
    rpc: async (fn: string, args: { p_event?: string }) => {
      if (fn === 'xp_game') {
        calls.push(args.p_event!);
        const hook = during;
        during = null;
        hook?.();
        await Promise.resolve();
      }
      return { data: null, error: null };
    },
  }),
}));

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  calls.length = 0;
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => store.set(k, v),
    removeItem: (k: string) => store.delete(k),
  });
});

describe('season XP queue', () => {
  it('also sends a game finished while an earlier one is being sent', async () => {
    const { earnXp } = await import('./season');
    store.set('prost:season', JSON.stringify({ until: Date.now() + 86_400_000 }));
    during = () => earnXp(2);
    earnXp(1);
    await vi.waitFor(() => expect(calls).toEqual(['game:1', 'game:2']));
    expect(JSON.parse(store.get('prost:xp-pending') ?? '[]')).toEqual([]);
  });

  it('earns nothing without a joined, running season', async () => {
    const { earnXp } = await import('./season');
    earnXp(3);
    store.set('prost:season', JSON.stringify({ until: Date.now() - 1 }));
    earnXp(4);
    await new Promise((r) => setTimeout(r, 10));
    expect(calls).toEqual([]);
  });
});
