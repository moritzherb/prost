import { describe, expect, it } from 'vitest';
import { newDeck, type Card } from '../../lib/cards';
import { apply, incoming, isFour, newGame, nextIn, viewFor, type Game } from './logic';

const seats = ['a', 'b', 'c', 'd', 'e'].map((id) => ({ id, name: id.toUpperCase(), avatar: '', color: '' }));
const c = (value: number, suit: Card['suit'] = 'spades'): Card => ({ value, suit });
const four = (v: number) => [c(v), c(v, 'hearts'), c(v, 'clubs'), c(v, 'diamonds')];
const act = (g: Game, from: string, a: Parameters<typeof apply>[1]) => apply(g, a, from, from === 'a');

describe('Spoons', () => {
  it('deals four each and one spoon fewer than players', () => {
    const g = newGame(seats, 'letters', newDeck());
    expect(g.hands.every((h) => h.length === 4)).toBe(true);
    expect(g.spoons).toHaveLength(4);
    expect(g.deck).toHaveLength(32);
  });

  it('needs 5 to 10 players, started by the host', () => {
    expect(apply(null, { k: 'start', seats: seats.slice(0, 4), mode: 'letters' }, 'a', true)).toBeNull();
    expect(apply(null, { k: 'start', seats, mode: 'letters' }, 'b', false)).toBeNull();
    expect(apply(null, { k: 'start', seats, mode: 'out' }, 'a', true)!.mode).toBe('out');
  });

  it('passes cards to the left: the dealer from the deck, the last player onto the discard pile', () => {
    const g = newGame(seats, 'letters', newDeck());
    const top = incoming(g, 0)!;
    expect(top).toEqual(g.deck[0]);
    // The dealer keeps the new card and passes one from the hand.
    const give = g.hands[0][0];
    const g1 = act(g, 'a', { k: 'pass', card: give })!;
    expect(g1.hands[0]).toContainEqual(top);
    expect(g1.hands[0]).not.toContainEqual(give);
    expect(g1.queues[1]).toEqual([give]);
    // B passes on the card it got; E (the last) passes onto the discard pile.
    const g2 = act(g1, 'b', { k: 'pass', card: give })!;
    expect(g2.queues[2]).toEqual([give]);
    expect(act(g, 'b', { k: 'pass', card: g.hands[1][0] })).toBeNull();
    const ready: Game = { ...g, queues: [[], [], [], [], [c(9, 'hearts')]] };
    const g3 = act(ready, 'e', { k: 'pass', card: c(9, 'hearts') })!;
    expect(g3.discard).toEqual([c(9, 'hearts')]);
  });

  it('shuffles the discard pile into a new deck when the deck runs out', () => {
    const g0 = newGame(seats, 'letters', newDeck());
    const g: Game = { ...g0, deck: [c(2, 'hearts')], discard: [c(3, 'hearts'), c(4, 'hearts')] };
    const next = act(g, 'a', { k: 'pass', card: g.hands[0][0] })!;
    expect(next.deck).toHaveLength(2);
    expect(next.discard).toEqual([]);
  });

  it('the first spoon only with four of a kind; then anyone; the last one without a spoon gets a letter', () => {
    const g0 = newGame(seats, 'letters', newDeck());
    expect(act(g0, 'b', { k: 'grab' })).toBeNull();
    let g: Game = { ...g0, hands: [g0.hands[0], four(9), ...g0.hands.slice(2)] };
    expect(isFour(g.hands[1])).toBe(true);
    g = act(g, 'b', { k: 'grab' })!;
    expect(act(g, 'b', { k: 'grab' })).toBeNull();
    for (const p of ['d', 'a', 'e']) g = act(g, p, { k: 'grab' })!;
    expect(g.phase).toBe('round');
    expect(g.loser).toBe(2);
    expect(g.letters).toEqual([0, 0, 1, 0, 0]);
    // Only the host deals the next round; the dealer moves on.
    expect(act(g, 'c', { k: 'next' })).toBeNull();
    const next = act(g, 'a', { k: 'next' })!;
    expect(next.dealer).toBe(1);
    expect(next.spoons.every((x) => x === null)).toBe(true);
  });

  it('six letters (S-P-O-O-N-S) lose the game', () => {
    const g0 = newGame(seats, 'letters', newDeck());
    let g: Game = { ...g0, letters: [0, 0, 5, 0, 0], hands: [g0.hands[0], four(9), ...g0.hands.slice(2)] };
    for (const p of ['b', 'd', 'a', 'e']) g = act(g, p, { k: 'grab' })!;
    expect(g.phase).toBe('over');
    expect(g.loser).toBe(2);
  });

  it('elimination: the player without a spoon is out, plays no more, and the last one in wins', () => {
    const g0 = newGame(seats, 'out', newDeck());
    let g: Game = { ...g0, hands: [g0.hands[0], four(9), ...g0.hands.slice(2)] };
    for (const p of ['b', 'd', 'a', 'e']) g = act(g, p, { k: 'grab' })!;
    expect(g.out[2]).toBe(true);
    g = act(g, 'a', { k: 'next' })!;
    expect(g.spoons).toHaveLength(3);
    expect(g.hands[2]).toEqual([]);
    expect(nextIn(g, 1)).toBe(3);
    expect(act(g, 'c', { k: 'grab' })).toBeNull();
    // Down to two: one spoon; whoever misses it is out and the other wins.
    const two: Game = { ...g, out: [true, false, true, true, false], spoons: [null], hands: g.hands.map((h, i) => (i === 1 ? four(5) : h)) };
    const end = act(two, 'b', { k: 'grab' })!;
    expect(end.phase).toBe('over');
    expect(end.winner).toBe(1);
  });

  it('a phone sees its own hand and incoming card only', () => {
    const g = act(newGame(seats, 'letters', newDeck()), 'a', { k: 'pass', card: newDeck()[0] })!;
    const v = viewFor(g, 'b')!;
    expect(v.hand).toEqual(g.hands[1]);
    expect(v.incoming).toEqual(g.queues[1][0]);
    expect(JSON.stringify(v)).not.toContain('"hands"');
    const others = g.hands.filter((_, i) => i !== 1).flat().map((x) => `${x.value}${x.suit}`);
    expect(v.hand.some((x) => others.includes(`${x.value}${x.suit}`))).toBe(false);
    expect(viewFor(g, 'zz')!.hand).toEqual([]);
  });
});
