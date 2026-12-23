import { describe, expect, it } from 'vitest';
import { newDeck, type Card } from '../../lib/cards';
import { allCards, blocked, draw, fits, limitOf, markReady, newGame, newSpit, overDrawn, play, putBack, sortHand, stuck, turnOver, type Game } from './logic';

const c = (value: number, suit: Card['suit'] = 'spades'): Card => ({ value, suit });
const started = (g: Game) => turnOver(markReady(markReady(g, 0), 1));

describe('Speed', () => {
  it('deals 20 each (5 in hand) and two stacks of 6', () => {
    const g = newGame(newDeck());
    expect(g.sides[0].hand).toHaveLength(5);
    expect(g.sides[0].pile).toHaveLength(15);
    expect(g.sides[1].hand).toHaveLength(5);
    expect(g.stacks[0]).toHaveLength(6);
    expect(g.stacks[1]).toHaveLength(6);
    expect(allCards(g)).toHaveLength(52);
  });

  it('one up or down fits, round the corner from King to Ace to 2', () => {
    expect(fits(c(5), c(6))).toBe(true);
    expect(fits(c(7), c(6))).toBe(true);
    expect(fits(c(8), c(6))).toBe(false);
    expect(fits(c(6), c(6))).toBe(false);
    expect(fits(c(2), c(14))).toBe(true);
    expect(fits(c(13), c(14))).toBe(true);
    expect(fits(c(14), c(2))).toBe(true);
    expect(fits(c(3), c(2))).toBe(true);
    expect(fits(c(12), c(14))).toBe(false);
  });

  it('starts when both are ready and the 1-2-3 has turned two cards over', () => {
    let g = newGame(newDeck());
    g = markReady(g, 0);
    expect(g.phase).toBe('ready');
    g = markReady(g, 1);
    expect(g.phase).toBe('count');
    g = turnOver(g);
    expect(g.phase).toBe('play');
    expect(g.middle[0]).toHaveLength(1);
    expect(g.middle[1]).toHaveLength(1);
    expect(g.stacks[0]).toHaveLength(5);
  });

  it('plays a fitting card onto the middle, refuses one that doesn’t fit', () => {
    let g = started(newGame(newDeck()));
    g = { ...g, middle: [[c(6)], [c(10)]], sides: [{ pile: [], hand: [c(7), c(2), c(9, 'hearts')] }, g.sides[1]] };
    expect(play(g, 0, 1)).toBe(g);
    g = play(g, 0, 0);
    expect(g.middle[0].at(-1)).toEqual(c(7));
    // 9 fits on the 10 (right pile) only.
    g = play(g, 0, 1, 1);
    expect(g.middle[1].at(-1)).toEqual(c(9, 'hearts'));
  });

  it('drawing past 5 locks you until the extras are back on the pile, in order', () => {
    let g = started(newGame(newDeck()));
    const pileBefore = g.sides[0].pile;
    g = draw(draw(g, 0), 0);
    expect(g.sides[0].hand).toHaveLength(7);
    expect(overDrawn(g, 0)).toBe(true);
    // Locked: no card can be played.
    const first = g.sides[0].hand[0];
    g = { ...g, middle: [[c(first.value === 14 ? 13 : first.value + 1)], g.middle[1]] };
    expect(play(g, 0, 0)).toBe(g);
    g = putBack(putBack(g, 0), 0);
    expect(g.sides[0].hand).toHaveLength(5);
    expect(g.sides[0].pile).toEqual(pileBefore);
    expect(putBack(g, 0)).toBe(g);
  });

  it('is stuck only when nothing fits and nobody can draw usefully', () => {
    let g = started(newGame(newDeck()));
    const dead = [c(9), c(9, 'hearts'), c(9, 'clubs'), c(9, 'diamonds'), c(12)];
    g = { ...g, middle: [[c(3)], [c(5)]], sides: [{ pile: [c(7)], hand: dead }, { pile: [], hand: [c(9)] }] };
    expect(blocked(g, 0)).toBe(true); // hand full
    expect(blocked(g, 1)).toBe(true); // pile empty
    expect(stuck(g)).toBe(true);
    // With room in the hand and cards left to draw, you're not stuck yet.
    const h = { ...g, sides: [{ pile: [c(7)], hand: dead.slice(0, 4) }, g.sides[1]] as Game['sides'] };
    expect(blocked(h, 0)).toBe(false);
  });

  it('shuffles every card in the middle into new side stacks once they run out', () => {
    let g = started(newGame(newDeck()));
    for (let i = 0; i < 5; i++) g = turnOver(g);
    expect(g.stacks[0]).toHaveLength(0);
    expect(g.middle[0]).toHaveLength(6);
    g = turnOver(g, (x) => [...x]);
    // All 12 went back into two stacks of 6, and one of each was turned over again.
    expect(g.middle[0]).toHaveLength(1);
    expect(g.middle[1]).toHaveLength(1);
    expect(g.stacks[0].length + g.stacks[1].length).toBe(10);
    expect(allCards(g)).toHaveLength(52);
    expect(new Set(allCards(g).map((x) => `${x.value}${x.suit}`)).size).toBe(52);
  });

  it('the first with no cards left wins', () => {
    let g = started(newGame(newDeck()));
    g = { ...g, middle: [[c(6)], [c(10)]], sides: [g.sides[0], { pile: [], hand: [c(11)] }] };
    g = play(g, 1, 0);
    expect(g.phase).toBe('over');
    expect(g.winner).toBe(1);
  });

  it('sorts a hand from low to high, but not while holding too many', () => {
    const g = newGame(newDeck());
    const mixed = { ...g, sides: [{ ...g.sides[0], hand: [c(14), c(3), c(11, 'hearts'), c(3, 'clubs'), c(9)] }, g.sides[1]] as Game['sides'] };
    const sorted = sortHand(mixed, 0);
    expect(sorted.sides[0].hand.map((x) => x.value)).toEqual([3, 3, 9, 11, 14]);
    expect(allCards(sorted)).toHaveLength(52);
    expect(sortHand(sorted, 0)).toBe(sorted);
    const over = draw(mixed, 0);
    expect(overDrawn(over, 0)).toBe(true);
    expect(sortHand(over, 0)).toBe(over);
  });
});

describe('Spit (a mode of Speed)', () => {
  // Player 0 and player 1 each get their own ordered deck.
  const spit = (a: Card[] = newDeck(), b: Card[] = newDeck()) => newSpit([a, b]);

  it('deals a whole deck each: four face up, 48 in the pile, nothing in the side stacks', () => {
    const g = spit();
    expect(g.sides[0].hand).toHaveLength(4);
    expect(g.sides[0].pile).toHaveLength(48);
    expect(g.sides[1].hand).toHaveLength(4);
    expect(g.stacks).toEqual([[], []]);
    expect(allCards(g)).toHaveLength(104);
    expect(limitOf(g)).toBe(4);
  });

  it('on 3-2-1 each player turns their own top card onto their middle pile', () => {
    const g = started(spit());
    expect(g.middle[0]).toEqual([newDeck()[4]]);
    expect(g.middle[1]).toEqual([newDeck()[4]]);
    expect(g.sides[0].pile).toHaveLength(47);
    expect(allCards(g)).toHaveLength(104);
  });

  it('refills the face-up cards from your own pile after a play, and never by drawing', () => {
    const a = [c(5), c(9), c(9, 'hearts'), c(9, 'clubs'), c(6), c(13), c(13, 'hearts')];
    const b = [c(2), c(2, 'hearts'), c(2, 'clubs'), c(2, 'diamonds'), c(10), c(11)];
    const g = started(spit(a, b));
    expect(g.middle[0].at(-1)).toEqual(c(6));
    expect(draw(g, 0)).toBe(g);
    const next = play(g, 0, 0);
    expect(next.middle[0].at(-1)).toEqual(c(5));
    expect(next.sides[0].hand).toEqual([c(9), c(9, 'hearts'), c(9, 'clubs'), c(13)]);
    expect(next.sides[0].pile).toEqual([c(13, 'hearts')]);
  });

  it('when neither can play, each turns over a card again; a player without a pile turns none', () => {
    const a = [c(5), c(5, 'hearts'), c(5, 'clubs'), c(5, 'diamonds'), c(9)];
    const b = [c(2), c(2, 'hearts'), c(2, 'clubs'), c(2, 'diamonds'), c(9, 'hearts'), c(12)];
    const g = started(spit(a, b));
    expect(g.sides[0].pile).toEqual([]);
    expect(stuck(g)).toBe(true);
    const again = turnOver(g);
    expect(again.middle[0]).toEqual([c(9)]);
    expect(again.middle[1]).toEqual([c(9, 'hearts'), c(12)]);
    expect(again.sides[1].pile).toEqual([]);
  });

  it('once neither player has a pile, the middle is shuffled into stacks as in Speed', () => {
    const a = [c(5), c(5, 'hearts'), c(5, 'clubs'), c(5, 'diamonds'), c(9)];
    const b = [c(2), c(2, 'hearts'), c(2, 'clubs'), c(2, 'diamonds'), c(9, 'hearts')];
    const g = started(spit(a, b));
    expect(blocked(g, 0) && blocked(g, 1)).toBe(true);
    const again = turnOver(g, (x) => [...x]);
    expect(again.middle[0]).toHaveLength(1);
    expect(again.middle[1]).toHaveLength(1);
    expect(allCards(again)).toHaveLength(10);
  });

  it('the first player out of cards wins', () => {
    const a = [c(5), c(6)];
    const b = [c(2), c(2, 'hearts'), c(2, 'clubs'), c(2, 'diamonds'), c(9), c(12)];
    let g = newSpit([a, b]);
    g = { ...g, phase: 'play', middle: [[c(4)], [c(9)]] };
    g = play(g, 0, 0);
    expect(g.phase).toBe('play');
    g = play(g, 0, 0);
    expect(g.phase).toBe('over');
    expect(g.winner).toBe(0);
  });
});
