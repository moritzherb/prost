import { describe, expect, it } from 'vitest';
import type { Card } from '../../lib/cards';
import type { Seat } from '../hands/seats';
import { apply, ginDiscards, isRun, meldsOf, newGame, viewFor, type Game } from './logic';

const seats: Seat[] = ['a', 'b', 'c'].map((id) => ({ id, name: id, avatar: '', color: '' }));
const c = (value: number, suit: Card['suit'] = 'spades'): Card => ({ value, suit });

function rigged(hands: Card[][], stock: Card[], discard: Card[]): Game {
  return { ...newGame(seats), hands, stock, discard, turn: 0, drawn: false, took: null, winner: null, melds: null };
}

describe('Gin', () => {
  it('deals seven each and turns one card up', () => {
    const g = newGame(seats);
    expect(g.hands.map((h) => h.length)).toEqual([7, 7, 7]);
    expect(g.discard).toHaveLength(1);
    expect(g.stock).toHaveLength(52 - 21 - 1);
  });

  it('runs: one suit in sequence, Ace high or low, never K-A-2', () => {
    expect(isRun([c(14), c(2), c(3)])).toBe(true);
    expect(isRun([c(12), c(13), c(14)])).toBe(true);
    expect(isRun([c(13), c(14), c(2)])).toBe(false);
    expect(isRun([c(4), c(5), c(6, 'hearts')])).toBe(false);
  });

  it('seven cards go out as a set and a run, or as one run of seven; no card twice', () => {
    expect(meldsOf([c(5), c(5, 'hearts'), c(5, 'clubs'), c(9, 'hearts'), c(10, 'hearts'), c(11, 'hearts'), c(12, 'hearts')])).not.toBeNull();
    expect(meldsOf([2, 3, 4, 5, 6, 7, 8].map((v) => c(v)))).not.toBeNull();
    // Four sevens and three in a row that needs one of those sevens: not out.
    expect(meldsOf([c(7), c(7, 'hearts'), c(7, 'clubs'), c(7, 'diamonds'), c(8), c(9), c(2, 'hearts')])).toBeNull();
    // A run of five and two loose cards: not out.
    expect(meldsOf([2, 3, 4, 5, 6].map((v) => c(v)).concat([c(9, 'hearts'), c(12, 'clubs')]))).toBeNull();
  });

  it('a turn is draw one, then discard one; only the player on turn moves', () => {
    let g = rigged([[c(2), c(4)], [c(3)], [c(5)]], [c(9), c(10)], [c(6)]);
    expect(apply(g, { k: 'discard', card: c(2) }, 'a', false)).toBeNull();
    expect(apply(g, { k: 'draw', from: 'stock' }, 'b', false)).toBeNull();
    g = apply(g, { k: 'draw', from: 'discard' }, 'a', false)!;
    expect(g.hands[0]).toContainEqual(c(6));
    expect(g.discard).toEqual([]);
    expect(apply(g, { k: 'draw', from: 'stock' }, 'a', false)).toBeNull();
    g = apply(g, { k: 'discard', card: c(4) }, 'a', false)!;
    expect(g.discard).toEqual([c(4)]);
    expect(g.turn).toBe(1);
  });

  it('shuffles the discard pile except its top card into a new stock', () => {
    const g = rigged([[c(2)], [c(3)], [c(5)]], [], [c(8), c(9), c(10)]);
    const n = apply(g, { k: 'draw', from: 'stock' }, 'a', false)!;
    expect(n.discard).toEqual([c(10)]);
    expect(n.stock).toHaveLength(1);
    expect(n.hands[0]).toHaveLength(2);
  });

  it('goes out with Gin only when the seven left are all in melds', () => {
    const hand = [c(5), c(5, 'hearts'), c(5, 'clubs'), c(9, 'hearts'), c(10, 'hearts'), c(11, 'hearts'), c(2, 'clubs')];
    let g = rigged([hand, [c(3)], [c(4)]], [c(12, 'hearts')], [c(13, 'clubs')]);
    g = apply(g, { k: 'draw', from: 'stock' }, 'a', false)!;
    expect(ginDiscards(g.hands[0])).toEqual([c(2, 'clubs')]);
    expect(apply(g, { k: 'gin', card: c(5) }, 'a', false)).toBeNull();
    const won = apply(g, { k: 'gin', card: c(2, 'clubs') }, 'a', false)!;
    expect(won.winner).toBe(0);
    expect(won.melds!.flat()).toHaveLength(7);
    expect(viewFor(won, 'b')!.melds).toEqual(won.melds);
  });

  it('a phone sees its own hand and the top discard, never other hands, the stock or older discards', () => {
    const g = { ...newGame(seats), discard: [c(14, 'hearts'), c(2, 'clubs')] };
    const v = viewFor(g, 'b')!;
    const json = JSON.stringify(v);
    const mine = (x: Card) => [...v.hand, c(2, 'clubs')].some((y) => y.value === x.value && y.suit === x.suit);
    for (const card of [...g.hands[0], ...g.hands[2], ...g.stock, c(14, 'hearts')].filter((x) => !mine(x))) expect(json).not.toContain(JSON.stringify(card));
    expect(v.top).toEqual(c(2, 'clubs'));
    expect(v.hand).toEqual(g.hands[1]);
  });
});
