import { describe, expect, it } from 'vitest';
import { newDeck, type Card } from '../../lib/cards';
import { canFlip, flip, flipBoth, held, newWar, total, WAR_DOWN, type War } from './logic';

const c = (value: number, suit: Card['suit'] = 'hearts'): Card => ({ value, suit });

/** A game where the piles are exactly these (top first). */
const game = (a: number[], b: number[]): War => ({ ...newWar([...a.map((v) => c(v)), ...b.map((v) => c(v, 'spades'))]), piles: [a.map((v) => c(v)), b.map((v) => c(v, 'spades'))] });

describe('War', () => {
  it('deals 26 cards to each player', () => {
    const g = newWar();
    expect(g.piles[0]).toHaveLength(26);
    expect(g.piles[1]).toHaveLength(26);
    expect(total(g)).toBe(52);
  });

  it('gives both cards to the higher one, Ace high and 2 low', () => {
    let g = flip(game([14, 5], [13, 9]), 0);
    expect(g.done).toBe(false);
    g = flip(g, 1);
    expect(g.done).toBe(true);
    expect(g.taker).toBe(0);
    expect(g.won[0].map((x) => x.value).sort()).toEqual([13, 14]);
    expect(g.battles).toBe(1);
    g = flipBoth(g);
    expect(g.taker).toBe(1);
    g = flipBoth(game([2], [3]));
    expect(g.taker).toBe(1);
  });

  it('lets each player flip only once per battle', () => {
    const g = flip(game([5, 6], [7, 8]), 0);
    expect(canFlip(g, 0)).toBe(false);
    expect(flip(g, 0)).toBe(g);
  });

  it('starts a war on a tie: three face down and one face up each, winner takes all ten', () => {
    let g = flipBoth(game([9, 2, 2, 2, 10, 4], [9, 3, 3, 3, 5, 4]));
    expect(g.taker).toBeNull();
    expect(g.wars).toBe(1);
    expect(g.pot).toHaveLength(2);
    g = flip(g, 0);
    expect(g.pot).toHaveLength(2 + WAR_DOWN);
    expect(g.face[0]?.value).toBe(10);
    g = flip(g, 1);
    expect(g.taker).toBe(0);
    expect(g.won[0]).toHaveLength(10);
    expect(g.pot).toEqual([]);
    expect(g.wars).toBe(0);
    expect(total(g)).toBe(12);
  });

  it('plays a second war when the war cards tie too', () => {
    let g = flipBoth(game([9, 2, 2, 2, 10, 2, 2, 2, 6], [9, 3, 3, 3, 10, 3, 3, 3, 5]));
    g = flipBoth(g);
    expect(g.wars).toBe(2);
    g = flipBoth(g);
    expect(g.taker).toBe(0);
    expect(g.won[0]).toHaveLength(18);
  });

  it('a player who cannot lay down a whole war loses', () => {
    const g = flipBoth(game([9, 2, 2], [9, 3, 3, 3, 4]));
    expect(g.winner).toBe(1);
    expect(canFlip(g, 0)).toBe(false);
    expect(canFlip(g, 1)).toBe(false);
  });

  it('counts winnings toward a war and reuses them when the pile is empty', () => {
    let g = game([9], [9, 3, 3, 3, 4]);
    g = { ...g, won: [[c(2), c(2, 'clubs'), c(2, 'diamonds'), c(12)], []] };
    g = flipBoth(g);
    expect(g.winner).toBeNull();
    expect(held(g, 0)).toBe(4);
    g = flip(g, 0);
    expect(g.won[0]).toEqual([]);
    expect(g.face[0]).not.toBeNull();
  });

  it('ends when one player holds every card', () => {
    let g = game([14], [2]);
    g = flipBoth(g);
    expect(g.winner).toBe(0);
    expect(held(g, 0)).toBe(2);
  });

  it('Flip for both flips once for each player who has not flipped yet', () => {
    let g = flip(game([5, 6], [7, 8]), 1);
    g = flipBoth(g);
    expect(g.taker).toBe(1);
    expect(g.piles[1]).toHaveLength(1);
    expect(g.piles[0]).toHaveLength(1);
  });

  it('keeps all 52 cards in play through a whole random game', () => {
    let g = newWar(newDeck());
    for (let i = 0; i < 5000 && g.winner == null; i++) {
      g = flipBoth(g);
      expect(total(g)).toBe(52);
    }
  });
});
