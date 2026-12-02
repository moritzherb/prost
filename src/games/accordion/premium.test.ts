import { describe, expect, it } from 'vitest';
import type { Card } from '../../lib/cards';
import { deal, deckFor, newGame, targets, type AccRules, type Game } from './logic';
import { allowedAcc, CLASSIC_ACC, cleanAcc } from './premium';

const c = (value: number, suit: Card['suit'] = 'spades'): Card => ({ value, suit });
const line = (rules: AccRules | undefined, piles: Card[]): Game => ({ ...newGame([], rules), piles: piles.map((x) => [x]) });

describe('Accordion Premium', () => {
  it('only the same rank, or only the same suit', () => {
    const piles = [c(5, 'hearts'), c(9, 'hearts'), c(5, 'clubs')];
    expect(targets(line({ ...CLASSIC_ACC, match: 'rank' }, piles), 1)).toEqual([]);
    expect(targets(line({ ...CLASSIC_ACC, match: 'suit' }, piles), 1)).toEqual([0]);
    expect(targets(line(undefined, piles), 1)).toEqual([0]);
  });
  it('how far a pile may go: classic 1 or 3, easy 1–3, hard only 3, far 1, 3 or 5', () => {
    const piles = [c(2), c(3), c(4), c(5), c(6), c(7)];
    expect(targets(line(undefined, piles), 5)).toEqual([4, 2]);
    expect(targets(line({ ...CLASSIC_ACC, reach: 'easy' }, piles), 5)).toEqual([4, 3, 2]);
    expect(targets(line({ ...CLASSIC_ACC, reach: 'hard' }, piles), 5)).toEqual([2]);
    expect(targets(line({ ...CLASSIC_ACC, reach: 'far' }, piles), 5)).toEqual([4, 2, 0]);
  });
  it('a smaller deck leaves out the low ranks; cards dealt at the start', () => {
    expect(deckFor({ ...CLASSIC_ACC, deck: 32 }).every((x) => x.value >= 7)).toBe(true);
    expect(deckFor({ ...CLASSIC_ACC, deck: 40 })).toHaveLength(40);
    expect(deal(newGame(deckFor({ ...CLASSIC_ACC, start: 4 }), { ...CLASSIC_ACC, start: 4 })).piles).toHaveLength(4);
  });
  it('only real values; without Premium the classic game', () => {
    expect(cleanAcc({ match: 'x', reach: 'y', deck: 50, start: 9 })).toEqual(CLASSIC_ACC);
    const r: AccRules = { match: 'suit', reach: 'far', deck: 32, start: 3 };
    expect(allowedAcc(r, () => false)).toEqual(CLASSIC_ACC);
    expect(allowedAcc(r, (id) => id === 'accordion.rules')).toEqual({ ...CLASSIC_ACC, match: 'suit', reach: 'far' });
    expect(allowedAcc(r, () => true)).toEqual(r);
  });
});
