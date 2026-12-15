import { describe, expect, it } from 'vitest';
import { newDeck, type Card } from '../../lib/cards';
import { apply, isDone, newGame, PILES, SIZE, viewFor, type Game } from './logic';

const seats = [
  { id: 'a', name: 'Ana', avatar: '', color: '' },
  { id: 'b', name: 'Ben', avatar: '', color: '' },
];
const c = (value: number, suit: Card['suit'] = 'spades'): Card => ({ value, suit });
const go = (g: Game | null, ...acts: [string, Parameters<typeof apply>[1]][]) => acts.reduce<Game | null>((x, [from, a]) => apply(x, a, from, from === 'a'), g);
const started = () => go(apply(null, { k: 'start', seats }, 'a', true), ['a', { k: 'ready' }], ['b', { k: 'ready' }])!;

describe('Six Stack', () => {
  it('deals four to the middle and six piles of four to each player', () => {
    const g = newGame(seats, newDeck());
    expect(g.middle).toHaveLength(4);
    expect(g.piles.map((p) => p.length)).toEqual([PILES, PILES]);
    expect(g.piles.flat().every((p) => p.length === SIZE)).toBe(true);
    const all = [...g.middle, ...g.piles.flat(2)].map((x) => `${x.value}${x.suit}`);
    expect(new Set(all).size).toBe(52);
  });

  it('only the host starts, with two players', () => {
    expect(apply(null, { k: 'start', seats }, 'b', false)).toBeNull();
    expect(apply(null, { k: 'start', seats: [...seats, { id: 'c', name: 'C', avatar: '', color: '' }] }, 'a', true)).toBeNull();
  });

  it('the middle turns face up once both are ready; no swaps before', () => {
    let g = apply(null, { k: 'start', seats }, 'a', true)!;
    const before = viewFor(g, 'a')!;
    expect(before.middle.every((x) => x === null)).toBe(true);
    expect(before.hand).toEqual([]);
    expect(apply(g, { k: 'swap', mine: g.piles[0][0][0], theirs: g.middle[0] }, 'a', true)).toBeNull();
    g = go(g, ['a', { k: 'ready' }])!;
    expect(g.phase).toBe('ready');
    g = go(g, ['b', { k: 'ready' }])!;
    expect(g.phase).toBe('play');
    expect(viewFor(g, 'b')!.middle).toEqual(g.middle);
  });

  it('swaps a card of the held pile with a middle card; cards elsewhere are refused', () => {
    const g = started();
    const mine = g.piles[0][g.held[0]][1];
    const theirs = g.middle[2];
    const next = apply(g, { k: 'swap', mine, theirs }, 'a', true)!;
    expect(next.piles[0][g.held[0]][1]).toEqual(theirs);
    expect(next.middle[2]).toEqual(mine);
    // A card from a pile not in hand, or a middle card already taken, does nothing.
    const other = g.piles[0][(g.held[0] + 1) % PILES][0];
    expect(apply(g, { k: 'swap', mine: other, theirs }, 'a', true)).toBeNull();
    expect(apply(next, { k: 'swap', mine: g.piles[1][g.held[1]][0], theirs }, 'b', false)).toBeNull();
  });

  it('switches the held pile, never to a finished one', () => {
    const g = started();
    const next = apply(g, { k: 'hold', pile: 3 }, 'b', false)!;
    expect(next.held[1]).toBe(3);
    expect(viewFor(next, 'b')!.hand).toEqual(g.piles[1][3]);
    const done = { ...g, piles: [g.piles[0], g.piles[1].map((p, i) => (i === 4 ? [c(9), c(9, 'hearts'), c(9, 'clubs'), c(9, 'diamonds')] : p))] };
    expect(apply(done, { k: 'hold', pile: 4 }, 'b', false)).toBeNull();
  });

  it('a pile of four of a kind is done and face up for both; the next one comes into the hand', () => {
    const g0 = started();
    const piles = [[[c(5), c(5, 'hearts'), c(5, 'clubs'), c(8)], ...g0.piles[0].slice(1)], g0.piles[1]];
    const g: Game = { ...g0, piles, held: [0, 0], middle: [c(5, 'diamonds'), c(2), c(3), c(4)] };
    const next = apply(g, { k: 'swap', mine: c(8), theirs: c(5, 'diamonds') }, 'a', true)!;
    expect(isDone(next.piles[0][0])).toBe(true);
    expect(next.held[0]).toBe(1);
    expect(viewFor(next, 'b')!.done[0][0]).toBe(5);
    expect(viewFor(next, 'b')!.done[0][1]).toBeNull();
  });

  it('the first with six finished piles wins', () => {
    const g0 = started();
    const set = (v: number) => [c(v), c(v, 'hearts'), c(v, 'clubs'), c(v, 'diamonds')];
    const mine = [set(2), set(3), set(4), set(5), set(6), [c(7), c(7, 'hearts'), c(7, 'clubs'), c(9)]];
    const g: Game = { ...g0, piles: [mine, g0.piles[1]], held: [5, 0], middle: [c(7, 'diamonds'), c(10), c(11), c(12)] };
    const next = apply(g, { k: 'swap', mine: c(9), theirs: c(7, 'diamonds') }, 'a', true)!;
    expect(next.phase).toBe('over');
    expect(next.winner).toBe(0);
    expect(apply(next, { k: 'swap', mine: c(7, 'diamonds'), theirs: c(9) }, 'a', true)).toBeNull();
    expect(apply(next, { k: 'again' }, 'b', false)).toBeNull();
    expect(apply(next, { k: 'again' }, 'a', true)!.phase).toBe('ready');
  });

  it('a phone sees only its own held pile, never the other player’s piles', () => {
    const g = started();
    const v = viewFor(g, 'a')!;
    const theirs = g.piles[1].flat().map((x) => `${x.value}${x.suit}`);
    const seen = [...v.hand, ...v.middle.filter(Boolean)].map((x) => `${x!.value}${x!.suit}`);
    expect(seen.some((x) => theirs.includes(x))).toBe(false);
    expect(v.hand).toHaveLength(SIZE);
    expect(viewFor(g, 'watcher')!.hand).toEqual([]);
  });
});
