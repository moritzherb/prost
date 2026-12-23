import { describe, expect, it } from 'vitest';
import type { Card, Suit } from '../../lib/cards';
import { applyAction, canStop, cleanLives, deal, endRound, hoseDeck, MAX_LIVES, MIN_LIVES, newGame, scoreHand, START_LIVES, viewFor, type GameState } from './logic';

const c = (value: number, suit: Suit = 'spades'): Card => ({ value, suit });
const players = ['a', 'b', 'c'].map((id) => ({ id, name: id.toUpperCase(), avatar: '🙂', color: '#fff' }));

/** A deck whose first cards are dealt in order: left of dealer first, dealer last, then the rest. */
function stacked(...cards: Card[]) {
  const rest = hoseDeck().filter((x) => !cards.some((y) => y.value === x.value && y.suit === x.suit));
  return [...cards, ...rest];
}

function gameWithDealer(dealerId: string, deck: Card[]): GameState {
  const g = newGame(players, deck);
  return deal({ ...g, dealerId }, deck);
}

describe('scoring', () => {
  it('uses 32 cards from 7 to ace', () => {
    const d = hoseDeck();
    expect(d).toHaveLength(32);
    expect(Math.min(...d.map((x) => x.value))).toBe(7);
  });

  it('adds up only one suit', () => {
    expect(scoreHand([c(7, 'hearts'), c(10, 'hearts'), c(8, 'diamonds')])).toEqual({ points: 17, kind: 'suit' });
    expect(scoreHand([c(13, 'clubs'), c(12, 'clubs'), c(14, 'hearts')])).toEqual({ points: 20, kind: 'suit' });
    expect(scoreHand([c(7, 'hearts'), c(8, 'clubs'), c(9, 'spades')])).toEqual({ points: 9, kind: 'suit' });
  });

  it('31 is Hose runter', () => {
    expect(scoreHand([c(10, 'hearts'), c(13, 'hearts'), c(14, 'hearts')])).toEqual({ points: 31, kind: 'hose' });
  });

  it('three of a kind is 30½, three aces is Feuer', () => {
    expect(scoreHand([c(7, 'hearts'), c(7, 'clubs'), c(7, 'spades')])).toEqual({ points: 30.5, kind: 'triple' });
    expect(scoreHand([c(12, 'hearts'), c(12, 'clubs'), c(12, 'spades')])).toEqual({ points: 30.5, kind: 'triple' });
    expect(scoreHand([c(14, 'hearts'), c(14, 'clubs'), c(14, 'spades')])).toEqual({ points: 33, kind: 'feuer' });
  });
});

describe('dealing and the dealer’s choice', () => {
  // Dealer a: b gets cards 1-3, c gets 4-6, a gets 7-9, then 10-12 are next.
  const deck = stacked(
    c(7, 'hearts'), c(8, 'hearts'), c(9, 'clubs'), // b
    c(7, 'clubs'), c(8, 'clubs'), c(9, 'diamonds'), // c
    c(7, 'spades'), c(8, 'spades'), c(9, 'spades'), // a (dealer)
    c(10, 'diamonds'), c(12, 'diamonds'), c(13, 'clubs'), // next three
  );

  it('deals left of the dealer first, dealer last', () => {
    const g = gameWithDealer('a', deck);
    expect(g.phase).toBe('dealer');
    expect(g.hands.b).toEqual([c(7, 'hearts'), c(8, 'hearts'), c(9, 'clubs')]);
    expect(g.hands.a).toEqual([c(7, 'spades'), c(8, 'spades'), c(9, 'spades')]);
    expect(g.turnId).toBe('a');
  });

  it('keep: next three go to the middle, play starts left of the dealer', () => {
    const g = applyAction(gameWithDealer('a', deck), 'a', { type: 'keep' });
    expect(g.middle).toEqual([c(10, 'diamonds'), c(12, 'diamonds'), c(13, 'clubs')]);
    expect(g.hands.a).toEqual([c(7, 'spades'), c(8, 'spades'), c(9, 'spades')]);
    expect(g.phase).toBe('turns');
    expect(g.turnId).toBe('b');
  });

  it('toss: dealer’s cards go to the middle, dealer must take the next three', () => {
    const g = applyAction(gameWithDealer('a', deck), 'a', { type: 'toss' });
    expect(g.middle).toEqual([c(7, 'spades'), c(8, 'spades'), c(9, 'spades')]);
    expect(g.hands.a).toEqual([c(10, 'diamonds'), c(12, 'diamonds'), c(13, 'clubs')]);
  });

  it('only the dealer can choose', () => {
    const g = gameWithDealer('a', deck);
    expect(applyAction(g, 'b', { type: 'keep' })).toBe(g);
  });
});

describe('turns', () => {
  const deck = stacked(
    c(7, 'hearts'), c(8, 'hearts'), c(9, 'clubs'), // b
    c(7, 'clubs'), c(8, 'clubs'), c(9, 'diamonds'), // c
    c(7, 'spades'), c(8, 'spades'), c(9, 'spades'), // a (dealer)
    c(10, 'hearts'), c(12, 'diamonds'), c(13, 'clubs'), // middle
  );
  const start = () => applyAction(gameWithDealer('a', deck), 'a', { type: 'keep' });

  it('swap one card with the middle', () => {
    const g = applyAction(start(), 'b', { type: 'swap1', hand: 2, middle: 0 });
    expect(g.hands.b).toEqual([c(7, 'hearts'), c(8, 'hearts'), c(10, 'hearts')]);
    expect(g.middle[0]).toEqual(c(9, 'clubs'));
    expect(g.turnId).toBe('c');
    expect(g.log.at(-1)).toEqual({ by: 'b', kind: 'swap1', gave: c(9, 'clubs'), took: c(10, 'hearts') });
  });

  it('swap all three', () => {
    const g = applyAction(start(), 'b', { type: 'swapAll' });
    expect(g.hands.b).toEqual([c(10, 'hearts'), c(12, 'diamonds'), c(13, 'clubs')]);
    expect(g.middle).toEqual([c(7, 'hearts'), c(8, 'hearts'), c(9, 'clubs')]);
  });

  it('only the player whose turn it is can act', () => {
    const g = start();
    expect(applyAction(g, 'c', { type: 'swapAll' })).toBe(g);
  });

  it('no Stop in the first round of turns', () => {
    let g = start();
    expect(canStop(g, 'b')).toBe(false);
    expect(applyAction(g, 'b', { type: 'stop' })).toBe(g);
    g = applyAction(g, 'b', { type: 'swapAll' });
    g = applyAction(g, 'c', { type: 'swapAll' });
    g = applyAction(g, 'a', { type: 'swapAll' });
    expect(canStop(g, 'b')).toBe(true);
    expect(viewFor(g, 'b').firstLap).toBe(false);
  });

  it('after a Stop everyone else gets one more turn, then the round ends', () => {
    let g = start();
    g = applyAction(g, 'b', { type: 'swapAll' });
    g = applyAction(g, 'c', { type: 'swapAll' });
    g = applyAction(g, 'a', { type: 'swapAll' });
    g = applyAction(g, 'b', { type: 'stop' });
    expect(g.stopperId).toBe('b');
    expect(g.turnId).toBe('c');
    g = applyAction(g, 'c', { type: 'swap1', hand: 0, middle: 0 });
    expect(g.phase).toBe('turns');
    g = applyAction(g, 'a', { type: 'swap1', hand: 0, middle: 0 });
    expect(g.phase).toBe('reveal');
    expect(g.result?.endedBy).toBe('stop');
  });

  it('in the last turn after a Stop, a player may stay with their cards', () => {
    let g = start();
    g = applyAction(g, 'b', { type: 'swapAll' });
    g = applyAction(g, 'c', { type: 'swapAll' });
    g = applyAction(g, 'a', { type: 'swapAll' });
    expect(viewFor(g, 'c').canPass).toBe(false);
    g = applyAction(g, 'b', { type: 'stop' });
    expect(viewFor(g, 'c').canPass).toBe(true);
    const hand = g.hands.c;
    g = applyAction(g, 'c', { type: 'pass' });
    expect(g.hands.c).toEqual(hand);
    expect(g.turnId).toBe('a');
    g = applyAction(g, 'a', { type: 'pass' });
    expect(g.phase).toBe('reveal');
  });

  it('Hose runter ends the round at once', () => {
    const d = stacked(
      c(10, 'hearts'), c(13, 'hearts'), c(7, 'clubs'), // b needs the ace of hearts
      c(7, 'diamonds'), c(8, 'clubs'), c(9, 'diamonds'), // c
      c(7, 'spades'), c(8, 'spades'), c(9, 'spades'), // a
      c(14, 'hearts'), c(12, 'diamonds'), c(8, 'diamonds'), // middle
    );
    let g = applyAction(gameWithDealer('a', d), 'a', { type: 'keep' });
    g = applyAction(g, 'b', { type: 'swap1', hand: 2, middle: 0 });
    expect(g.phase).toBe('reveal');
    expect(g.result).toMatchObject({ endedBy: 'hose', by: 'b' });
    // c: 9♦ + 7♦ = 16, a: 7+8+9♠ = 24 → c loses a life
    expect(g.result?.losers).toEqual(['c']);
  });

  it('being dealt Feuer ends the round right after the dealer’s choice', () => {
    const d = stacked(
      c(14, 'hearts'), c(14, 'clubs'), c(14, 'spades'), // b
      c(7, 'diamonds'), c(8, 'clubs'), c(9, 'diamonds'), // c
      c(7, 'spades'), c(8, 'spades'), c(9, 'spades'), // a
    );
    const g = applyAction(gameWithDealer('a', d), 'a', { type: 'keep' });
    expect(g.result).toMatchObject({ endedBy: 'feuer', by: 'b' });
  });
});

describe('passing (house rule)', () => {
  const deck = stacked(
    c(7, 'hearts'), c(8, 'hearts'), c(9, 'clubs'), // b
    c(7, 'clubs'), c(8, 'clubs'), c(9, 'diamonds'), // c
    c(7, 'spades'), c(8, 'spades'), c(9, 'spades'), // a (dealer)
  );

  it('is off by default', () => {
    const g = applyAction(gameWithDealer('a', deck), 'a', { type: 'keep' });
    expect(applyAction(g, 'b', { type: 'pass' })).toBe(g);
  });

  it('when on, not in the first round', () => {
    const base = newGame(players, deck, { allowPass: true });
    const g = applyAction(deal({ ...base, dealerId: 'a' }, deck), 'a', { type: 'keep' });
    expect(applyAction(g, 'b', { type: 'pass' })).toBe(g);
  });

  it('when on, passing keeps your cards and moves on (after the first round)', () => {
    const base = newGame(players, deck, { allowPass: true });
    let g = applyAction(deal({ ...base, dealerId: 'a' }, deck), 'a', { type: 'keep' });
    g = { ...g, turns: 3 };
    const hand = g.hands.b;
    g = applyAction(g, 'b', { type: 'pass' });
    expect(g.hands.b).toEqual(hand);
    expect(g.turnId).toBe('c');
    expect(g.log.at(-1)).toEqual({ by: 'b', kind: 'pass' });
  });
});

describe('lives', () => {
  const at = (lives: Record<string, number>, extraLifeGiven = false): GameState => {
    const g = newGame(players, stacked());
    return {
      ...g,
      extraLifeGiven,
      phase: 'turns',
      seats: g.seats.map((s) => ({ ...s, lives: lives[s.id] })),
      hands: { a: [c(7, 'hearts'), c(8, 'clubs'), c(9, 'spades')], b: [c(7, 'clubs'), c(8, 'hearts'), c(9, 'diamonds')], c: [c(14, 'hearts'), c(13, 'hearts'), c(12, 'clubs')] },
    };
  };

  it('everyone tied for lowest loses a life', () => {
    const r = endRound(at({ a: 5, b: 5, c: 5 }), null);
    expect(r.result?.losers.sort()).toEqual(['a', 'b']);
    expect(r.seats.map((s) => s.lives)).toEqual([4, 4, 5]);
  });

  it('the first player to hit 0 gets one extra life, later ones are out', () => {
    let r = endRound(at({ a: 1, b: 3, c: 5 }), null);
    expect(r.result?.extraLife).toEqual(['a']);
    expect(r.seats.find((s) => s.id === 'a')).toMatchObject({ lives: 1, out: false });
    expect(r.extraLifeGiven).toBe(true);

    r = endRound(at({ a: 1, b: 1, c: 5 }, true), null);
    expect(r.result?.out.sort()).toEqual(['a', 'b']);
    expect(r.phase).toBe('over');
    expect(r.winnerId).toBe('c');
  });

  it('a tie at the very end is played out in a decider round', () => {
    // b is already out; a and c both on their last life and both lowest.
    const g = at({ a: 1, b: 0, c: 1 }, true);
    const s = { ...g, seats: g.seats.map((x) => (x.id === 'b' ? { ...x, out: true } : x)), hands: { a: [c(7, 'hearts'), c(8, 'clubs'), c(9, 'spades')], c: [c(7, 'clubs'), c(8, 'hearts'), c(9, 'diamonds')] } };
    const r = endRound(s, null);
    expect(r.result?.decider).toBe(true);
    expect(r.result?.out).toEqual([]);
    expect(r.phase).toBe('reveal');
    expect(r.seats.filter((x) => !x.out).map((x) => [x.id, x.lives])).toEqual([['a', 1], ['c', 1]]);
    expect(r.winnerId).toBe(null);
  });

  it('counts every life lost, the extra life and the decider included', () => {
    expect(newGame(players, stacked()).seats.map((s) => s.lost)).toEqual([0, 0, 0]);
    let r = endRound(at({ a: 1, b: 3, c: 5 }), null);
    expect(r.seats.map((s) => [s.id, s.lost])).toEqual([['a', 1], ['b', 1], ['c', 0]]);
    // The next round adds to it: a uses up the extra life and is out.
    r = endRound({ ...r, phase: 'turns', hands: at({ a: 1, b: 2, c: 5 }).hands }, null);
    expect(r.seats.map((s) => [s.id, s.lost, s.out])).toEqual([['a', 2, true], ['b', 2, false], ['c', 0, false]]);
    // A decider still costs the life that was lost.
    const g = at({ a: 1, b: 0, c: 1 }, true);
    const d = endRound({ ...g, seats: g.seats.map((x) => (x.id === 'b' ? { ...x, out: true } : x)), hands: { a: g.hands.a, c: g.hands.b } }, null);
    expect(d.result?.decider).toBe(true);
    expect(d.seats.filter((x) => !x.out).map((x) => [x.id, x.lost])).toEqual([['a', 1], ['c', 1]]);
  });

  it('players who are out are skipped for dealing and turns', () => {
    const g = newGame(players, stacked());
    const s: GameState = { ...g, phase: 'reveal', dealerId: 'a', seats: g.seats.map((x) => (x.id === 'b' ? { ...x, out: true, lives: 0 } : x)) };
    const n = applyAction(s, 'a', { type: 'next' });
    expect(n.dealerId).toBe('c');
    expect(Object.keys(n.hands).sort()).toEqual(['a', 'c']);
    expect(n.round).toBe(s.round + 1);
  });
});

describe('what each phone sees', () => {
  it('your own cards only', () => {
    const g = newGame(players);
    expect(viewFor(g, 'b').hand).toEqual(g.hands.b);
    expect(JSON.stringify(viewFor(g, 'b'))).not.toContain(JSON.stringify(g.hands.c));
    expect(viewFor(g, 'spectator').hand).toEqual([]);
  });
});

describe('starting lives (a free setting)', () => {
  it('keeps a whole number from 1 to 10, clamps out-of-range numbers, else the classic 5', () => {
    expect([MIN_LIVES, START_LIVES, MAX_LIVES]).toEqual([1, 5, 10]);
    expect(cleanLives(1)).toBe(1);
    expect(cleanLives(7)).toBe(7);
    expect(cleanLives(10)).toBe(10);
    expect(cleanLives(0)).toBe(1);
    expect(cleanLives(-3)).toBe(1);
    expect(cleanLives(99)).toBe(10);
    for (const bad of [2.5, Number.NaN, Infinity, '7', null, undefined, {}, [3]]) expect(cleanLives(bad)).toBe(5);
  });

  it('every player starts with the lives picked; without a pick, with 5', () => {
    expect(newGame(players, stacked()).seats.map((x) => x.lives)).toEqual([5, 5, 5]);
    expect(newGame(players, stacked(), { lives: 1 }).seats.map((x) => x.lives)).toEqual([1, 1, 1]);
    expect(newGame(players, stacked(), { lives: 10 }).seats.map((x) => x.lives)).toEqual([10, 10, 10]);
  });

  it('an invalid pick never starts a broken game', () => {
    expect(newGame(players, stacked(), { lives: 0 }).seats.every((x) => x.lives === 1 && !x.out)).toBe(true);
    expect(newGame(players, stacked(), { lives: 1000 }).seats.every((x) => x.lives === 10)).toBe(true);
    expect(newGame(players, stacked(), { lives: Number.NaN }).seats.every((x) => x.lives === 5)).toBe(true);
  });

  it('every phone sees the picked lives, and losing counts down from them', () => {
    const g = newGame(players, stacked(), { lives: 3 });
    expect(viewFor(g, 'b').seats.map((x) => x.lives)).toEqual([3, 3, 3]);
    const low = { ...g, hands: { a: [c(7, 'hearts'), c(8, 'clubs'), c(9, 'spades')], b: [c(14), c(13), c(12)], c: [c(14, 'hearts'), c(13, 'hearts'), c(12, 'hearts')] } };
    expect(endRound(low, null).seats.find((x) => x.id === 'a')?.lives).toBe(2);
  });

  it('with 1 life the extra-life rule still applies: the first to hit 0 gets one more', () => {
    const g = newGame(players, stacked(), { lives: 1 });
    const hands = { a: [c(7, 'hearts'), c(8, 'clubs'), c(9, 'spades')], b: [c(14), c(13), c(12)], c: [c(14, 'hearts'), c(13, 'hearts'), c(12, 'hearts')] };
    const once = endRound({ ...g, hands }, null);
    expect(once.seats.find((x) => x.id === 'a')).toMatchObject({ lives: 1, out: false });
    const twice = endRound({ ...once, phase: 'turns', result: null, hands }, null);
    expect(twice.seats.find((x) => x.id === 'a')).toMatchObject({ lives: 0, out: true });
  });
});

describe('a damaged move from another phone', () => {
  it('changes nothing: an unknown move, or a place that is not one of the three cards', () => {
    const g = applyAction(newGame(players), 'x', { type: 'keep' });
    const s: GameState = { ...g, phase: 'turns', turnId: 'a', hands: { a: [c(7), c(8), c(9)], b: [], c: [] }, middle: [c(10), c(12), c(13)] };
    expect(applyAction(s, 'a', { type: 'zzz' } as never)).toBe(s);
    expect(applyAction(s, 'a', { type: 'swap1', hand: 'length', middle: 0 } as never)).toBe(s);
    expect(applyAction(s, 'a', { type: 'swap1', hand: 0, middle: 'map' } as never)).toBe(s);
    expect(applyAction(s, 'a', { type: 'swap1', hand: 0, middle: 3 })).toBe(s);
    expect(applyAction(s, 'a', { type: 'swap1', hand: 0, middle: 2 }).hands.a[0]).toEqual(c(13));
  });
});
