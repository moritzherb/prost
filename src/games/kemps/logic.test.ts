import { describe, expect, it } from 'vitest';
import { newDeck, type Card } from '../../lib/cards';
import { apply, newGame, partnerOf, teamOf, viewFor, type Game } from './logic';

const seats = ['a', 'b', 'c', 'd'].map((id) => ({ id, name: id.toUpperCase(), avatar: '', color: '' }));
const c = (value: number, suit: Card['suit'] = 'spades'): Card => ({ value, suit });
const four = (v: number) => [c(v), c(v, 'hearts'), c(v, 'clubs'), c(v, 'diamonds')];
const act = (g: Game, from: string, a: Parameters<typeof apply>[1]) => apply(g, a, from, from === 'a');
const withHand = (g: Game, s: number, h: Card[]): Game => ({ ...g, hands: g.hands.map((x, i) => (i === s ? h : x)) });

describe('Kemp’s', () => {
  it('four players, two teams across the table, four cards each and four in the middle', () => {
    const g = newGame(seats, newDeck());
    expect(g.hands.every((h) => h.length === 4)).toBe(true);
    expect(g.middle).toHaveLength(4);
    expect(g.deck).toHaveLength(32);
    expect([teamOf(0), teamOf(2)]).toEqual([0, 0]);
    expect(partnerOf(1)).toBe(3);
    expect(apply(null, { k: 'start', seats: seats.slice(0, 3) }, 'a', true)).toBeNull();
  });

  it('anyone swaps with the middle at any time', () => {
    const g = newGame(seats, newDeck());
    const mine = g.hands[3][0];
    const theirs = g.middle[1];
    const next = act(g, 'd', { k: 'swap', mine, theirs })!;
    expect(next.hands[3][0]).toEqual(theirs);
    expect(next.middle[1]).toEqual(mine);
    expect(act(next, 'b', { k: 'swap', mine: g.hands[1][0], theirs })).toBeNull();
  });

  it('when all four pass, four new cards go in the middle; a swap clears the passes', () => {
    let g = newGame(seats, newDeck());
    const old = g.middle;
    for (const p of ['a', 'b', 'c']) g = act(g, p, { k: 'pass' })!;
    expect(act(g, 'a', { k: 'pass' })).toBeNull();
    const swapped = act(g, 'd', { k: 'swap', mine: g.hands[3][0], theirs: g.middle[0] })!;
    expect(swapped.passed).toEqual([false, false, false, false]);
    g = act(g, 'd', { k: 'pass' })!;
    expect(g.middle).not.toEqual(old);
    expect(g.discard).toEqual(old);
    expect(g.deck).toHaveLength(28);
  });

  it('Kemp’s from the partner of four of a kind scores; a wrong call does nothing else', () => {
    const g = withHand(newGame(seats, newDeck()), 2, four(7));
    const wrong = act(g, 'b', { k: 'kemps' })!;
    expect(wrong.score).toEqual([0, 0]);
    expect(wrong.last).toMatchObject({ by: 1, on: 3, right: false, cards: null });
    expect(wrong.phase).toBe('play');
    const right = act(g, 'a', { k: 'kemps' })!;
    expect(right.score).toEqual([1, 0]);
    expect(right.phase).toBe('point');
    expect(right.last).toMatchObject({ by: 0, on: 2, right: true });
    expect(right.last!.cards).toEqual(four(7));
  });

  it('the same call tapped twice with nothing changed counts once; after a swap it can be made again', () => {
    const g = newGame(seats, newDeck());
    const once = act(g, 'b', { k: 'kemps' })!;
    expect(act(once, 'b', { k: 'kemps' })).toBeNull();
    expect(act(once, 'b', { k: 'steal', on: 0 })).not.toBeNull();
    const swapped = act(once, 'a', { k: 'swap', mine: g.hands[0][0], theirs: g.middle[0] })!;
    expect(act(swapped, 'b', { k: 'kemps' })).not.toBeNull();
  });

  it('Steal on an opponent with four of a kind scores for the stealing team; not on your own team', () => {
    const g = withHand(newGame(seats, newDeck()), 2, four(7));
    expect(act(g, 'a', { k: 'steal', on: 2 })).toBeNull();
    const stolen = act(g, 'd', { k: 'steal', on: 2 })!;
    expect(stolen.score).toEqual([0, 1]);
    expect(act(g, 'd', { k: 'steal', on: 0 })!.score).toEqual([0, 0]);
  });

  it('after a point the host deals again and the dealer moves on; four points win', () => {
    let g = withHand(newGame(seats, newDeck()), 2, four(7));
    g = act(g, 'a', { k: 'kemps' })!;
    expect(act(g, 'b', { k: 'next' })).toBeNull();
    g = act(g, 'a', { k: 'next' })!;
    expect(g.dealer).toBe(1);
    expect(g.phase).toBe('play');
    g = withHand({ ...g, score: [3, 2] }, 0, four(9));
    g = act(g, 'c', { k: 'kemps' })!;
    expect(g.phase).toBe('over');
    expect(g.score).toEqual([4, 2]);
    expect(act(g, 'a', { k: 'again' })!.score).toEqual([0, 0]);
  });

  it('a phone sees its own hand and the middle, nobody else’s cards', () => {
    const g = newGame(seats, newDeck());
    const v = viewFor(g, 'b')!;
    expect(v.hand).toEqual(g.hands[1]);
    expect(JSON.stringify(v)).not.toContain('"hands"');
    expect(JSON.stringify(v)).not.toContain('"deck"');
    expect(viewFor(g, 'zz')!.hand).toEqual([]);
  });
});
