import { addToTurn, canBank, canRoll, endTurn, startLuck, validDice, type LuckGame } from '../../lib/pushLuck';

/*
 * Pigs' dice mode (approved rules, Phase 3 Q1): one or two dice, picked before the start. Roll on
 * to add to the turn, or bank it. A 1 (on either die, with two) loses the turn's unbanked points
 * and ends the turn; banked points are never lost. Otherwise the dice's sum is added. As with the
 * pigs, the rounds are picked before the start and the most points win (owner, 2026-12-25; before:
 * first to 50).
 */

export type DiceCount = 1 | 2;

export interface DiceGame extends LuckGame<'one' | 'banked'> {
  dice: DiceCount;
}

export const cleanDiceCount = (raw: unknown): DiceCount => (raw === 2 ? 2 : 1);

export const newDiceGame = (players: number, starter: number, dice: DiceCount, rounds: number): DiceGame => ({ ...startLuck(players, starter, rounds), dice });

export function rollDice(g: DiceGame, values: number[]): DiceGame {
  if (!canRoll(g) || !validDice(values, g.dice)) return g;
  if (values.includes(1)) return endTurn(g, 'one', false, values);
  return addToTurn(g, values.reduce((s, v) => s + v, 0), values);
}

export const bankDice = (g: DiceGame): DiceGame => (canBank(g) ? endTurn(g, 'banked', true) : g);
