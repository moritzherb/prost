import { describe, expect, it } from 'vitest';
import { cleanChallenges } from './challenges';

const row = { id: 'daily-3', period: 'daily', metric: 'games', target: 3, progress: 2, coins: 15, claimed: false, ends_at: '2026-12-17T10:00:00Z' };

describe('challenges', () => {
  it('takes the server rows as they are', () => {
    expect(cleanChallenges({ challenges: [row] })).toEqual([
      { id: 'daily-3', period: 'daily', metric: 'games', target: 3, progress: 2, coins: 15, claimed: false, endsAt: Date.parse('2026-12-17T10:00:00Z') },
    ]);
  });

  it('leaves out rows it does not understand, and caps progress at the target', () => {
    expect(cleanChallenges({ challenges: [{ ...row, metric: 'drinks' }, { ...row, period: 'monthly' }, { ...row, target: 0 }, { ...row, coins: -1 }, { ...row, ends_at: 'soon' }, null] })).toEqual([]);
    expect(cleanChallenges({ challenges: [{ ...row, progress: 9 }] })[0].progress).toBe(3);
    expect(cleanChallenges(null)).toEqual([]);
    expect(cleanChallenges({ challenges: 'all' })).toEqual([]);
  });
});
