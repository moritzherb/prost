import { describe, expect, it } from 'vitest';
import { addToTurn, canBank, endTurn, nextTurn, startLuck, throwDice, validDice } from './pushLuck';

describe('bank-or-roll turns', () => {
  it('starts everyone on 0 with the starter on turn (a bad starter falls back to the first seat)', () => {
    expect(startLuck(3, 2, 5)).toMatchObject({ scores: [0, 0, 0], current: 2, turn: 0, end: null, winner: null });
    expect(startLuck(3, 7, 5).current).toBe(0);
    expect(() => startLuck(0, 0, 5)).toThrow();
  });

  it('banks the turn, or loses only the turn', () => {
    let g = addToTurn(startLuck(2, 0, 5), 12, [6, 6]);
    expect(canBank(g)).toBe(true);
    expect(endTurn(g, 'x', true)).toMatchObject({ scores: [12, 0], turn: 0, end: { kind: 'x', points: 12 } });
    g = { ...g, scores: [30, 0] };
    expect(endTurn(g, 'x', false)).toMatchObject({ scores: [30, 0], turn: 0, end: { points: 12 } });
  });

  it('goes round until the last round is over; then the most points win', () => {
    // Seat 1 starts, two rounds: 1, 0, 1, 0.
    let g = startLuck(2, 1, 2);
    const turn = (points: number) => (g = nextTurn(endTurn(addToTurn(g, points, [points]), 'b', true)));
    expect(turn(60)).toMatchObject({ current: 0, round: 1, turn: 0, last: null, end: null, winner: null });
    expect(turn(5)).toMatchObject({ current: 1, round: 2, winner: null });
    expect(turn(4)).toMatchObject({ current: 0, round: 2, winner: null });
    const last = endTurn(addToTurn(g, 6, [6]), 'b', true);
    expect(last.winner).toBe(null); // the last points are seen before it ends
    expect(nextTurn(last)).toMatchObject({ scores: [11, 64], winner: 1, winners: [1] });
    expect(nextTurn(nextTurn(last)).winner).toBe(1);
    expect(nextTurn(g)).toBe(g); // the turn hasn't ended
  });

  it('level after the last round: they win together', () => {
    let g = startLuck(3, 0, 1);
    for (const points of [7, 7, 3]) g = nextTurn(endTurn(addToTurn(g, points, [points]), 'b', true));
    expect(g).toMatchObject({ winner: 0, winners: [0, 1] });
  });

  it('checks dice', () => {
    expect(validDice([1, 6], 2)).toBe(true);
    expect(validDice([1], 2)).toBe(false);
    expect(validDice([0, 3], 2)).toBe(false);
    expect(validDice([2.5], 1)).toBe(false);
    expect(validDice('3', 1)).toBe(false);
    expect(throwDice(2, () => 0.999)).toEqual([6, 6]);
    expect(throwDice(1, () => 0)).toEqual([1]);
  });
});
