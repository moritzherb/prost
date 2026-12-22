import { describe, expect, it } from 'vitest';
import { addToTurn, canBank, endTurn, nextTurn, startLuck, throwDice, validDice } from './pushLuck';

describe('bank-or-roll turns', () => {
  it('starts everyone on 0 with the starter on turn (a bad starter falls back to the first seat)', () => {
    expect(startLuck(3, 2, 50)).toMatchObject({ scores: [0, 0, 0], current: 2, turn: 0, end: null, winner: null });
    expect(startLuck(3, 7, 50).current).toBe(0);
    expect(() => startLuck(0, 0, 50)).toThrow();
  });

  it('banks the turn, or loses only the turn', () => {
    let g = addToTurn(startLuck(2, 0, 50), 12, [6, 6]);
    expect(canBank(g)).toBe(true);
    expect(endTurn(g, 'x', true)).toMatchObject({ scores: [12, 0], turn: 0, end: { kind: 'x', points: 12 } });
    g = { ...g, scores: [30, 0] };
    expect(endTurn(g, 'x', false)).toMatchObject({ scores: [30, 0], turn: 0, end: { points: 12 } });
  });

  it('a bank reaching the target wins; the turn passes on otherwise', () => {
    const g = { ...addToTurn(startLuck(2, 1, 50), 20, [5]), scores: [0, 30] };
    expect(endTurn(g, 'b', true).winner).toBe(1);
    expect(nextTurn(endTurn(g, 'b', true)).current).toBe(1); // no next turn after a win
    const lower = endTurn({ ...g, turn: 19 }, 'b', true);
    expect(lower.winner).toBe(null);
    expect(nextTurn(lower)).toMatchObject({ current: 0, turn: 0, last: null, end: null });
    expect(nextTurn(g)).toBe(g); // the turn hasn't ended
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
