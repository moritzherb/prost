import { describe, expect, it } from 'vitest';
import { nextTurn } from '../../lib/pushLuck';
import { bankDice, cleanDiceCount, DICE_TARGET, newDiceGame, rollDice } from './dice';

describe('Pigs: dice mode', () => {
  it('one die: adds it to the turn; a 1 loses the turn only', () => {
    let g = { ...newDiceGame(2, 0, 1), scores: [20, 0] };
    g = rollDice(g, [5]);
    g = rollDice(g, [6]);
    expect(g).toMatchObject({ turn: 11, scores: [20, 0] });
    g = rollDice(g, [1]);
    expect(g).toMatchObject({ turn: 0, scores: [20, 0], end: { kind: 'one', points: 11 }, dice: 1 });
    expect(rollDice(g, [4])).toBe(g); // the turn is over
    expect(nextTurn(g).current).toBe(1);
  });

  it('two dice: the sum counts; a 1 on either die resets the turn subtotal, never the bank', () => {
    let g = { ...newDiceGame(2, 0, 2), scores: [30, 0] };
    g = rollDice(g, [4, 6]);
    expect(g.turn).toBe(10);
    expect(rollDice(g, [1, 6])).toMatchObject({ turn: 0, scores: [30, 0], end: { kind: 'one', points: 10 } });
    expect(rollDice(g, [5, 1])).toMatchObject({ turn: 0, scores: [30, 0] });
    expect(rollDice(g, [1, 1])).toMatchObject({ turn: 0, scores: [30, 0] });
  });

  it('banks; first to 50 banked wins', () => {
    let g = { ...newDiceGame(2, 1, 2), scores: [0, 40] };
    g = rollDice(g, [3, 4]);
    expect(bankDice(g)).toMatchObject({ scores: [0, 47], winner: null, end: { kind: 'banked', points: 7 } });
    g = rollDice(g, [2, 2]);
    expect(bankDice(g)).toMatchObject({ scores: [0, 51], winner: 1 });
    expect(DICE_TARGET).toBe(50);
  });

  it('points on the turn don’t win until they are banked', () => {
    const g = rollDice({ ...newDiceGame(2, 0, 2), scores: [45, 0] }, [6, 6]);
    expect(g).toMatchObject({ turn: 12, winner: null, scores: [45, 0] });
  });

  it('nothing to bank, no bank; the wrong number of dice or a bad value changes nothing', () => {
    const g = newDiceGame(3, 0, 2);
    expect(bankDice(g)).toBe(g);
    expect(rollDice(g, [3])).toBe(g);
    expect(rollDice(g, [3, 7])).toBe(g);
    expect(rollDice(newDiceGame(3, 0, 1), [3, 3])).toMatchObject({ turn: 0, end: null });
  });

  it('reads the number of dice as 1 or 2', () => {
    expect(cleanDiceCount(2)).toBe(2);
    expect(cleanDiceCount(1)).toBe(1);
    expect(cleanDiceCount('2')).toBe(1);
    expect(cleanDiceCount(undefined)).toBe(1);
  });
});
