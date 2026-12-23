import { addToTurn, canBank, canRoll, endTurn, startLuck, validDice, type LuckGame } from '../../lib/pushLuck';

/*
 * Sevens Out (approved rules, Phase 3 Q13): two dice. Each roll adds its points to the turn: the sum
 * of the dice, a double counting twice its sum. A total of 7 adds nothing and banks the points
 * collected before it; the turn is over. A player may bank earlier. First to 500 banked wins.
 */

export const TARGET = 500;
export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 5;

export type Game = LuckGame<'seven' | 'banked'>;

export const newGame = (players: number, starter: number): Game => startLuck(players, starter, TARGET);

/** What a roll adds to the turn: the sum, twice the sum for a double; a seven adds nothing. */
export function rollPoints(a: number, b: number) {
  if (a + b === 7) return 0;
  return a === b ? (a + b) * 2 : a + b;
}

export function roll(g: Game, dice: number[]): Game {
  if (!canRoll(g) || !validDice(dice, 2)) return g;
  const [a, b] = dice;
  if (a + b === 7) return endTurn(g, 'seven', true, dice);
  return addToTurn(g, rollPoints(a, b), dice);
}

export const bank = (g: Game): Game => (canBank(g) ? endTurn(g, 'banked', true) : g);
