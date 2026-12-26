import { describe, expect, it } from 'vitest';
import { cleanHandle, handleText, headToHead, ranked, type BoardRow } from './social';

const row = (name: string, played: Record<string, number>, mine = false): BoardRow => ({ handle: 'ABCDEFGH', name, color: '#ffffff', mine, played });

describe('social helpers', () => {
  it('reads a friend code out in two groups and cleans what is typed', () => {
    expect(handleText('ABCDEFGH')).toBe('ABCD-EFGH');
    expect(cleanHandle(' abcd-efgh ')).toBe('ABCDEFGH');
    expect(cleanHandle('ABCDEFGHJK').length).toBe(8);
  });

  it('ranks a board by total games, ties by name', () => {
    const out = ranked([row('Cleo', { a: 1 }), row('Bea', { a: 2, b: 3 }), row('Al', { b: 1 }, true)]);
    expect(out.map((r) => [r.name, r.total])).toEqual([['Bea', 5], ['Al', 1], ['Cleo', 1]]);
    expect(out[1].mine).toBe(true);
  });

  it('puts two people side by side over every game either played', () => {
    expect(headToHead({ a: 2, c: 1 }, { b: 4, c: 1 })).toEqual([
      { game: 'b', a: 0, b: 4 },
      { game: 'a', a: 2, b: 0 },
      { game: 'c', a: 1, b: 1 },
    ]);
    expect(headToHead({}, {})).toEqual([]);
  });
});
