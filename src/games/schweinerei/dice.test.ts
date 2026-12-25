import { describe, expect, it } from 'vitest';
import { nextTurn } from '../../lib/pushLuck';
import { bankDice, cleanDiceCount, newDiceGame, rollDice } from './dice';

describe('Pigs: dice mode', () => {
  it('one die: adds it to the turn; a 1 loses the turn only', () => {
    let g = { ...newDiceGame(2, 0, 1, 10), scores: [20, 0] };
    g = rollDice(g, [5]);
    g = rollDice(g, [6]);
    expect(g).toMatchObject({ turn: 11, scores: [20, 0] });
    g = rollDice(g, [1]);
    expect(g).toMatchObject({ turn: 0, scores: [20, 0], end: { kind: 'one', points: 11 }, dice: 1 });
    expect(rollDice(g, [4])).toBe(g); // the turn is over
    expect(nextTurn(g).current).toBe(1);
  });

  it('two dice: the sum counts; a 1 on either die resets the turn subtotal, never the bank', () => {
    let g = { ...newDiceGame(2, 0, 2, 10), scores: [30, 0] };
    g = rollDice(g, [4, 6]);
    expect(g.turn).toBe(10);
    expect(rollDice(g, [1, 6])).toMatchObject({ turn: 0, scores: [30, 0], end: { kind: 'one', points: 10 } });
    expect(rollDice(g, [5, 1])).toMatchObject({ turn: 0, scores: [30, 0] });
    expect(rollDice(g, [1, 1])).toMatchObject({ turn: 0, scores: [30, 0] });
  });

  it('banks; over the rounds, not up to a number of points', () => {
    let g = { ...newDiceGame(2, 1, 2, 10), scores: [0, 98] };
    g = bankDice(rollDice(g, [3, 4]));
    expect(g).toMatchObject({ scores: [0, 105], winner: null, end: { kind: 'banked', points: 7 }, rounds: 10 });
    expect(nextTurn(g)).toMatchObject({ winner: null, round: 1, current: 0 });
  });

  it('after the last round the most banked points win; points on the turn count only once banked', () => {
    let g = { ...newDiceGame(2, 0, 2, 1), scores: [0, 0] };
    g = nextTurn(bankDice(rollDice(g, [2, 3])));
    g = rollDice(rollDice(g, [6, 6]), [1, 4]);
    expect(g).toMatchObject({ scores: [5, 0], winner: null, end: { kind: 'one', points: 12 } });
    expect(nextTurn(g)).toMatchObject({ winner: 0, winners: [0] });
  });

  it('nothing to bank, no bank; the wrong number of dice or a bad value changes nothing', () => {
    const g = newDiceGame(3, 0, 2, 10);
    expect(bankDice(g)).toBe(g);
    expect(rollDice(g, [3])).toBe(g);
    expect(rollDice(g, [3, 7])).toBe(g);
    expect(rollDice(newDiceGame(3, 0, 1, 10), [3, 3])).toMatchObject({ turn: 0, end: null });
  });

  it('reads the number of dice as 1 or 2', () => {
    expect(cleanDiceCount(2)).toBe(2);
    expect(cleanDiceCount(1)).toBe(1);
    expect(cleanDiceCount('2')).toBe(1);
    expect(cleanDiceCount(undefined)).toBe(1);
  });
});
