import { describe, expect, it } from 'vitest';
import { achievements, wornTitle } from './achievements';

const at = (day: number) => new Date(2026, 0, day, 21).getTime();

describe('achievements', () => {
  it('starts with nothing unlocked', () => {
    const list = achievements({ played: {}, history: [], games: 27 });
    expect(list.every((a) => !a.done && a.now === 0)).toBe(true);
  });

  it('counts games, different games, crew size and nights', () => {
    const played = { a: 6, b: 4, c: 1, d: 1, e: 1 };
    const history = [1, 2, 2, 3].map((d, i) => ({ g: 'a', at: at(d), n: i === 0 ? 8 : 3 }));
    const list = achievements({ played, history, games: 5 });
    const by = Object.fromEntries(list.map((a) => [a.id, a]));
    expect(by['first-game'].done).toBe(true);
    expect(by['games-10'].done).toBe(true);
    expect(by['games-50']).toMatchObject({ done: false, now: 13, target: 50 });
    expect(by['tried-5'].done).toBe(true);
    expect(by['tried-all'].done).toBe(true);
    expect(by['big-crew'].done).toBe(true);
    expect(by['nights-10']).toMatchObject({ now: 3, done: false });
  });

  it('wears only an unlocked title', () => {
    const list = achievements({ played: { a: 1 }, history: [], games: 27 });
    expect(wornTitle('first-game', list)?.title).toBe('Rookie');
    expect(wornTitle('games-100', list)).toBeNull();
    expect(wornTitle(42, list)).toBeNull();
  });
});
