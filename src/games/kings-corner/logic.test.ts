import { describe, expect, it } from 'vitest';
import type { Card } from '../../lib/cards';
import type { Seat } from '../hands/seats';
import { apply, fits, movesFor, newGame, placesFor, viewFor, type Game } from './logic';

const seats: Seat[] = ['a', 'b'].map((id) => ({ id, name: id, avatar: '', color: '' }));
const c = (value: number, suit: Card['suit'] = 'spades'): Card => ({ value, suit });
const empty = () => Array.from({ length: 8 }, () => [] as Card[]);

function rigged(hands: Card[][], piles: Card[][], deck: Card[] = [c(2, 'hearts'), c(3, 'hearts')]): Game {
  return { ...newGame(seats), hands, piles, deck, turn: 0, winner: null, moves: 0 };
}

describe('King’s Corner', () => {
  it('deals seven each, four sides face up, and the first player draws', () => {
    const g = newGame(seats);
    expect(g.hands.map((h) => h.length)).toEqual([8, 7]);
    expect(g.piles.slice(0, 4).every((p) => p.length === 1)).toBe(true);
    expect(g.piles.slice(4).every((p) => p.length === 0)).toBe(true);
    expect(g.deck).toHaveLength(52 - 14 - 4 - 1);
  });

  it('builds down one rank in the other colour, Ace low; Kings only into empty corners', () => {
    expect(fits([c(8, 'hearts')], c(7), 0)).toBe(true);
    expect(fits([c(8, 'hearts')], c(7, 'diamonds'), 0)).toBe(false);
    expect(fits([c(8, 'hearts')], c(6), 0)).toBe(false);
    expect(fits([c(2, 'hearts')], c(14), 0)).toBe(true);
    expect(fits([], c(13), 4)).toBe(true);
    expect(fits([], c(12), 4)).toBe(false);
    expect(fits([], c(12), 1)).toBe(true);
    expect(fits([c(14, 'hearts')], c(13), 0)).toBe(false);
  });

  it('plays cards from the hand, and wins with the last one', () => {
    const piles = empty();
    piles[0] = [c(9, 'hearts')];
    let g = rigged([[c(8), c(13, 'hearts')], [c(5)]], piles);
    expect(placesFor(g.piles, c(13, 'hearts'))).toEqual([1, 2, 3, 4, 5, 6, 7]);
    g = apply(g, { k: 'play', card: c(8), pile: 0 }, 'a', false)!;
    expect(g.piles[0]).toHaveLength(2);
    expect(apply(g, { k: 'play', card: c(13, 'hearts'), pile: 0 }, 'a', false)).toBeNull();
    g = apply(g, { k: 'play', card: c(13, 'hearts'), pile: 5 }, 'a', false)!;
    expect(g.winner).toBe(0);
    expect(apply(g, { k: 'end' }, 'a', false)).toBeNull();
  });

  it('moves a whole pile when its bottom card fits on the other pile', () => {
    const piles = empty();
    piles[0] = [c(7, 'hearts'), c(6)];
    piles[1] = [c(8)];
    piles[2] = [c(9, 'hearts')];
    const g = rigged([[c(2)], [c(5)]], piles);
    expect(movesFor(g.piles, 0)).toEqual([1]);
    const m = apply(g, { k: 'move', from: 0, to: 1 }, 'a', false)!;
    expect(m.piles[1]).toEqual([c(8), c(7, 'hearts'), c(6)]);
    expect(m.piles[0]).toEqual([]);
    expect(apply(g, { k: 'move', from: 0, to: 2 }, 'a', false)).toBeNull();
    // The freed side space takes any card.
    expect(apply(m, { k: 'play', card: c(2), pile: 0 }, 'a', false)!.piles[0]).toEqual([c(2)]);
  });

  it('ending the turn passes it on, and the next player draws', () => {
    const g = rigged([[c(2)], [c(5)]], empty());
    expect(apply(g, { k: 'end' }, 'b', false)).toBeNull();
    const n = apply(g, { k: 'end' }, 'a', false)!;
    expect(n.turn).toBe(1);
    expect(n.hands[1]).toHaveLength(2);
    expect(n.deck).toHaveLength(1);
  });

  it('a phone sees the piles and its own hand, never the other hand or the deck', () => {
    const g = newGame(seats);
    const v = viewFor(g, 'b')!;
    const json = JSON.stringify(v);
    for (const card of [...g.hands[0], ...g.deck]) expect(json).not.toContain(JSON.stringify(card));
    expect(v.hand).toEqual(g.hands[1]);
    expect(v.cards).toEqual([8, 7]);
  });
});
