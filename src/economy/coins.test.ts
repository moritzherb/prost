import { describe, expect, it } from 'vitest';
import { cleanCoins } from './coins';

describe('cleanCoins', () => {
  it('reads the server answer', () => {
    expect(
      cleanCoins({
        balance: 15,
        history: [
          { id: 2, kind: 'game', amount: 10, at: '2026-12-16T10:30:00Z', game: 'trash' },
          { id: 1, kind: 'day', amount: 5, at: '2026-12-16T10:30:00Z', game: null },
        ],
        rules: { short: 5, medium: 10, long: 15, session: null, first_of_day: 5, daily_cap: null },
      }),
    ).toEqual({
      balance: 15,
      history: [
        { id: 2, kind: 'game', amount: 10, at: Date.parse('2026-12-16T10:30:00Z'), game: 'trash' },
        { id: 1, kind: 'day', amount: 5, at: Date.parse('2026-12-16T10:30:00Z'), game: null },
      ],
      rules: { short: 5, medium: 10, long: 15, session: null, firstOfDay: 5 },
    });
  });

  it('refuses what is not a wallet and drops broken rows', () => {
    expect(cleanCoins(null)).toBeNull();
    expect(cleanCoins({ balance: -1, history: [] })).toBeNull();
    expect(cleanCoins({ balance: 1.5, history: [] })).toBeNull();
    expect(cleanCoins({ balance: 3, history: 'x' })).toBeNull();
    expect(cleanCoins({ balance: 3, history: [{ id: 1, kind: 'game', amount: 'ten', at: 'x' }, 7] })).toEqual({
      balance: 3,
      history: [],
      rules: { short: null, medium: null, long: null, session: null, firstOfDay: null },
    });
  });
});
