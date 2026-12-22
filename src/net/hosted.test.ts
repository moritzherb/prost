import { describe, expect, it } from 'vitest';
import { hostStep, type Hosted } from './hosted';

// A counter only the host may start and anyone may raise; each phone sees the count, not who raised it.
const game: Hosted<{ n: number; by: string[] }, 'start' | 'up', number> = {
  apply: (s, a, from, host) => (a === 'start' ? (host && !s ? { n: 0, by: [] } : null) : s ? { n: s.n + 1, by: [...s.by, from] } : null),
  viewFor: (s) => s?.n ?? -1,
};

describe('hostStep', () => {
  it('applies an allowed action and counts the version up', () => {
    const b = hostStep(game, { s: null, v: 0 }, 'start', 'h', true);
    expect(b).toEqual({ s: { n: 0, by: [] }, v: 1 });
    expect(hostStep(game, b!, 'up', 'g', false)).toEqual({ s: { n: 1, by: ['g'] }, v: 2 });
  });

  it('refuses what the game refuses, without a new version', () => {
    expect(hostStep(game, { s: null, v: 0 }, 'start', 'g', false)).toBeNull();
    expect(hostStep(game, { s: null, v: 3 }, 'up', 'g', false)).toBeNull();
  });

  it('treats an unchanged state as no change', () => {
    const same: Hosted<number, 'x', number> = { apply: (s) => s, viewFor: (s) => s ?? 0 };
    expect(hostStep(same, { s: 4, v: 1 }, 'x', 'g', false)).toBeNull();
  });
});
