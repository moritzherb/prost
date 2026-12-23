import { describe, expect, it } from 'vitest';
import { nextTurn } from '../../lib/pushLuck';
import { bank, newGame, roll, rollPoints, TARGET } from './logic';

describe('Sevens Out', () => {
  it('a roll adds the sum, a double twice the sum, a seven nothing', () => {
    expect(rollPoints(2, 3)).toBe(5);
    expect(rollPoints(4, 4)).toBe(16);
    expect(rollPoints(1, 1)).toBe(4);
    expect(rollPoints(3, 4)).toBe(0);
    expect(rollPoints(6, 1)).toBe(0);
  });

  it('adds up the turn without banking it', () => {
    let g = newGame(3, 0);
    g = roll(g, [2, 3]);
    g = roll(g, [5, 5]);
    expect(g).toMatchObject({ turn: 25, scores: [0, 0, 0], last: [5, 5], end: null });
  });

  it('a seven banks the points from before it and ends the turn', () => {
    let g = roll(roll(newGame(2, 0), [6, 6]), [2, 2]);
    expect(g.turn).toBe(32);
    g = roll(g, [3, 4]);
    expect(g).toMatchObject({ scores: [32, 0], turn: 0, end: { kind: 'seven', points: 32 }, last: [3, 4] });
    // The turn is over: no more rolls, no bank.
    expect(roll(g, [2, 2])).toBe(g);
    expect(bank(g)).toBe(g);
    g = nextTurn(g);
    expect(g).toMatchObject({ current: 1, turn: 0, end: null });
  });

  it('a seven on the first roll banks nothing', () => {
    const g = roll(newGame(2, 1), [1, 6]);
    expect(g).toMatchObject({ scores: [0, 0], end: { kind: 'seven', points: 0 } });
  });

  it('banking early keeps the turn; nothing to bank, no bank', () => {
    const g = newGame(2, 0);
    expect(bank(g)).toBe(g);
    const b = bank(roll(g, [6, 5]));
    expect(b).toMatchObject({ scores: [11, 0], end: { kind: 'banked', points: 11 } });
  });

  it('first to 500 banked wins, by a bank or by a seven', () => {
    const near = { ...newGame(2, 0), scores: [490, 480] };
    expect(roll(roll(near, [6, 4]), [3, 4]).winner).toBe(0);
    expect(bank(roll(near, [5, 4])).winner).toBe(null); // 499
    expect(bank(roll(near, [5, 5])).winner).toBe(0); // 510
    const won = bank(roll(near, [5, 5]));
    expect(roll(won, [2, 2])).toBe(won);
    expect(TARGET).toBe(500);
  });

  it('ignores bad dice', () => {
    const g = newGame(2, 0);
    expect(roll(g, [7, 1])).toBe(g);
    expect(roll(g, [3])).toBe(g);
    expect(roll(g, [1.5, 2])).toBe(g);
  });

  it('passes the turn round the table from the starter', () => {
    let g = newGame(3, 2);
    const order: number[] = [];
    for (let i = 0; i < 4; i++) {
      order.push(g.current);
      g = nextTurn(roll(g, [3, 4]));
    }
    expect(order).toEqual([2, 0, 1, 2]);
  });
});
