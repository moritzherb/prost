import { describe, expect, it } from 'vitest';
import type { Card } from '../../lib/cards';
import type { Seat } from '../hands/seats';
import { apply, captures, legal, newGame, viewFor, type Game } from './logic';

const seats: Seat[] = ['a', 'b', 'c'].map((id) => ({ id, name: id, avatar: '', color: '' }));
const c = (value: number, suit: Card['suit'] = 'spades'): Card => ({ value, suit });

function rigged(hands: Card[][], middle: Card[], deck: Card[] = []): Game {
  return { ...newGame(seats), hands, middle, deck, taken: seats.map(() => []), turn: 0, last: null, winners: null };
}

describe('Elevens', () => {
  it('deals four cards each and four to the middle', () => {
    const g = newGame(seats);
    expect(g.hands.map((h) => h.length)).toEqual([4, 4, 4]);
    expect(g.middle).toHaveLength(4);
    expect(g.deck).toHaveLength(52 - 16);
  });

  it('number cards take middle cards adding up to 11 with them; an Ace is 1', () => {
    const middle = [c(4), c(3, 'hearts'), c(14, 'hearts'), c(12)];
    expect(legal(middle, c(4, 'clubs'), [c(4), c(3, 'hearts')])).toBe(true);
    expect(legal(middle, c(6, 'clubs'), [c(4), c(14, 'hearts')])).toBe(true);
    expect(legal(middle, c(6, 'clubs'), [c(4)])).toBe(false);
    expect(legal(middle, c(5, 'clubs'), [c(12)])).toBe(false);
    expect(captures(middle, c(4, 'clubs'))).toEqual([[c(4), c(3, 'hearts')]]);
  });

  it('a Queen takes one Queen, a King one King, a Jack the whole middle', () => {
    const middle = [c(12), c(12, 'hearts'), c(13), c(5)];
    expect(legal(middle, c(12, 'clubs'), [c(12)])).toBe(true);
    expect(legal(middle, c(12, 'clubs'), [c(12), c(12, 'hearts')])).toBe(false);
    expect(legal(middle, c(13, 'clubs'), [c(12)])).toBe(false);
    expect(legal(middle, c(11, 'clubs'), middle)).toBe(true);
    expect(legal(middle, c(11, 'clubs'), [c(5)])).toBe(false);
  });

  it('a card that takes nothing stays in the middle; taking moves the cards to the player', () => {
    let g = rigged([[c(9), c(2)], [c(5)], [c(6)]], [c(2, 'hearts')]);
    g = apply(g, { k: 'play', card: c(9), take: [c(2, 'hearts')] }, 'a', false)!;
    expect(g.middle).toEqual([]);
    expect(g.taken[0]).toHaveLength(2);
    expect(g.turn).toBe(1);
    g = apply(g, { k: 'play', card: c(5), take: [] }, 'b', false)!;
    expect(g.middle).toEqual([c(5)]);
    expect(g.taken[1]).toEqual([]);
  });

  it('a Jack sweeps, also whatever the phone said it takes', () => {
    let g = rigged([[c(11)], [c(5)], [c(6)]], [c(2), c(13), c(12)]);
    g = apply(g, { k: 'play', card: c(11), take: [] }, 'a', false)!;
    expect(g.middle).toEqual([]);
    expect(g.taken[0]).toHaveLength(4);
  });

  it('turns down cards not in the hand, other players’ turns and wrong sums', () => {
    const g = rigged([[c(9)], [c(5)], [c(6)]], [c(3)]);
    expect(apply(g, { k: 'play', card: c(8), take: [] }, 'a', false)).toBeNull();
    expect(apply(g, { k: 'play', card: c(5), take: [] }, 'b', false)).toBeNull();
    expect(apply(g, { k: 'play', card: c(9), take: [c(3)] }, 'a', false)).toBeNull();
    expect(apply(g, { k: 'play', card: { value: 99, suit: 'x' } as unknown as Card, take: [] }, 'a', false)).toBeNull();
  });

  it('deals four more when all hands are empty, only while there are four for everyone', () => {
    const deck = Array.from({ length: 12 }, (_, i) => c((i % 9) + 2, i < 9 ? 'hearts' : 'clubs'));
    let g = rigged([[c(5)], [c(6)], [c(7)]], [], deck);
    g = apply(g, { k: 'play', card: c(5), take: [] }, 'a', false)!;
    g = apply(g, { k: 'play', card: c(6), take: [c(5)] }, 'b', false)!;
    g = apply(g, { k: 'play', card: c(7), take: [] }, 'c', false)!;
    expect(g.hands.map((h) => h.length)).toEqual([4, 4, 4]);
    expect(g.deck).toHaveLength(0);

    let h = rigged([[c(5)], [c(6)], [c(7)]], [], deck.slice(0, 11));
    h = apply(h, { k: 'play', card: c(5), take: [] }, 'a', false)!;
    h = apply(h, { k: 'play', card: c(6), take: [c(5)] }, 'b', false)!;
    h = apply(h, { k: 'play', card: c(7), take: [] }, 'c', false)!;
    // Not enough for three full hands: the game ends; the 7 in the middle belongs to nobody.
    expect(h.winners).toEqual([1]);
    expect(h.turn).toBe(-1);
    expect(h.middle).toEqual([c(7)]);
  });

  it('a phone sees its own hand and the middle, never the other hands or the deck', () => {
    const g = newGame(seats);
    const v = viewFor(g, 'b')!;
    const json = JSON.stringify(v);
    for (const card of [...g.hands[0], ...g.hands[2], ...g.deck]) expect(json).not.toContain(JSON.stringify(card));
    expect(v.hand).toEqual(g.hands[1]);
    expect(v.middle).toEqual(g.middle);
    expect(v.cards).toEqual([4, 4, 4]);
  });
});
