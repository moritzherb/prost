import { describe, expect, it } from 'vitest';
import { allowedMode, canGrow, dailyRolls, flaps, isMove, loseLives, moves, oneDieAllowed, ranking, roundPoints, score, standings } from './logic';

describe('moves', () => {
  it('normal: any open flaps that add up to the roll', () => {
    expect(moves(flaps(9), [3, 4], 'normal')).toEqual([[1, 2, 4], [1, 6], [2, 5], [3, 4], [7]]);
    expect(moves([1, 2, 9], [3, 4], 'normal')).toEqual([]);
  });

  it('hard: only the total, or the two dice', () => {
    expect(moves(flaps(9), [3, 4], 'hard')).toEqual([[7], [3, 4]]);
    // A double only gives its total.
    expect(moves(flaps(9), [3, 3], 'hard')).toEqual([[6]]);
    // On 1–9, a 12 has no flap: only the dice.
    expect(moves(flaps(9), [6, 6], 'hard')).toEqual([]);
    expect(moves(flaps(9), [5, 6], 'hard')).toEqual([[5, 6]]);
    expect(moves(flaps(12), [6, 6], 'hard')).toEqual([[12]]);
    // One die: its own flap.
    expect(moves([1, 2, 5], [5], 'hard')).toEqual([[5]]);
  });

  it('checks picks', () => {
    expect(isMove(flaps(9), [3, 4], 'normal', [4, 3])).toBe(true);
    expect(isMove(flaps(9), [3, 4], 'hard', [1, 6])).toBe(false);
    expect(canGrow(flaps(9), [3, 4], 'normal', [1])).toBe(true);
    expect(canGrow(flaps(9), [3, 4], 'normal', [8])).toBe(false);
    expect(canGrow(flaps(9), [3, 4], 'hard', [1])).toBe(false);
  });
});

describe('the rest', () => {
  it('one die once everything above 6 is down', () => {
    expect(oneDieAllowed([1, 4, 6])).toBe(true);
    expect(oneDieAllowed([1, 7])).toBe(false);
    expect(oneDieAllowed([])).toBe(false);
  });

  it('scores what is left open', () => {
    expect(score([2, 5])).toBe(7);
    expect(score([])).toBe(0);
  });

  it('gives everyone the same daily dice, another day others', () => {
    expect(dailyRolls('2026-11-13', 9)).toEqual(dailyRolls('2026-11-13', 9));
    expect(dailyRolls('2026-11-13', 9)).not.toEqual(dailyRolls('2026-11-14', 9));
    expect(dailyRolls('2026-11-13', 9).flat().every((n) => n >= 1 && n <= 6)).toBe(true);
  });

  it('ranks and takes lives from the highest', () => {
    expect(ranking({ a: 3, b: 9, c: 3 })).toEqual({ best: ['a', 'c'], worst: ['b'] });
    expect(ranking({ a: 4, b: 4 })).toEqual({ best: ['a', 'b'], worst: [] });
    expect(loseLives({ a: 3, b: 1 }, { a: 2, b: 10 })).toEqual({ a: 3, b: 0 });
  });
});

describe('allowedMode (Premium)', () => {
  it('turns a Premium mode into Classic for a free user (an old saved setup)', () => {
    expect(allowedMode('survival', () => false)).toBe('classic');
    expect(allowedMode('daily', () => false)).toBe('classic');
    expect(allowedMode('time', () => false)).toBe('classic');
    expect(allowedMode('tournament' as never, () => true)).toBe('classic');
  });

  it('keeps a Premium mode when unlocked', () => {
    expect(allowedMode('survival', () => true)).toBe('survival');
  });

  it('asks for the right feature', () => {
    const asked: string[] = [];
    allowedMode('time', (id) => (asked.push(id), true));
    expect(asked).toEqual(['number-flip.time-attack']);
  });

  it('keeps Classic always', () => {
    expect(allowedMode('classic', () => false)).toBe('classic');
  });
});

describe('Classic tournament', () => {
  it('gives each place its points by player count', () => {
    expect(roundPoints({ a: 3, b: 10 })).toEqual({ a: 1, b: 0 });
    expect(roundPoints({ a: 3, b: 10, c: 0 })).toEqual({ a: 1, b: 0, c: 2 });
    expect(roundPoints({ a: 4, b: 1, c: 9, d: 7 })).toEqual({ a: 2, b: 3, c: 0, d: 1 });
    expect(roundPoints({ a: 1, b: 2, c: 3, d: 4, e: 5, f: 6 })).toEqual({ a: 3, b: 2, c: 1, d: 0, e: 0, f: 0 });
  });

  it('lets tied players share the better place in a round', () => {
    expect(roundPoints({ a: 5, b: 5 })).toEqual({ a: 1, b: 1 });
    expect(roundPoints({ a: 2, b: 2, c: 8 })).toEqual({ a: 2, b: 2, c: 0 });
    // 2nd place shared: nobody is 3rd, the next is 4th.
    expect(roundPoints({ a: 0, b: 6, c: 6, d: 9, e: 12 })).toEqual({ a: 3, b: 2, c: 2, d: 0, e: 0 });
    expect(roundPoints({ a: 7, b: 7, c: 7, d: 7 })).toEqual({ a: 3, b: 3, c: 3, d: 3 });
  });

  it('adds the rounds up and ranks by points, then by the lower box total', () => {
    const table = standings([
      { a: 3, b: 10, c: 0 },
      { a: 1, b: 2, c: 9 },
    ]);
    // a: 1 + 2 = 3 points; b: 0 + 1 = 1; c: 2 + 0 = 2.
    expect(table.map((s) => [s.id, s.points, s.place])).toEqual([
      ['a', 3, 0],
      ['c', 2, 1],
      ['b', 1, 2],
    ]);
    // Level on points: the lower box total wins it.
    const tied = standings([
      { a: 2, b: 9 },
      { a: 8, b: 4 },
    ]);
    expect(tied.map((s) => [s.id, s.points, s.boxes, s.place])).toEqual([
      ['a', 1, 10, 0],
      ['b', 1, 13, 1],
    ]);
  });

  it('shares a place when points and boxes are both level', () => {
    const table = standings([
      { a: 2, b: 9, c: 12 },
      { a: 9, b: 2, c: 12 },
    ]);
    // a and b: 2 + 1 = 3 points and 11 in the boxes each; c: 0 points.
    expect(table.map((s) => [s.id, s.points, s.place])).toEqual([
      ['a', 3, 0],
      ['b', 3, 0],
      ['c', 0, 2],
    ]);
  });
});
