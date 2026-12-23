import { describe, expect, it } from 'vitest';
import type { Card } from '../../lib/cards';
import { better, cleanBest, clock, cleanSetup, leaders, newPairs, sets, settle, together, turnOver, type Pairs } from './logic';

const c = (value: number, suit: Card['suit']): Card => ({ value, suit });

/** Turn over these cards one by one and settle. */
const play = (g: Pairs, ...at: number[]) => settle(at.reduce(turnOver, g));

describe('Pairs', () => {
  it('lays out one or two decks', () => {
    expect(newPairs({ mode: 'duel', decks: 1, match: 'pairs' }, 2).cards).toHaveLength(52);
    expect(newPairs({ mode: 'duel', decks: 2, match: 'pairs' }, 2).cards).toHaveLength(104);
    expect(sets(newPairs({ mode: 'solo', decks: 1, match: 'fours' }, 1))).toBe(13);
    expect(sets(newPairs({ mode: 'solo', decks: 2, match: 'pairs' }, 1))).toBe(52);
  });

  it('cards of the same rank belong together, whatever their suit or colour', () => {
    expect(together([c(6, 'diamonds'), c(6, 'clubs')])).toBe(true);
    expect(together([c(9, 'spades'), c(9, 'diamonds')])).toBe(true);
    expect(together([c(7, 'hearts'), c(7, 'diamonds')])).toBe(true);
    expect(together([c(5, 'hearts'), c(5, 'spades'), c(5, 'clubs'), c(5, 'diamonds')])).toBe(true);
    expect(together([c(7, 'hearts'), c(8, 'hearts')])).toBe(false);
  });

  it('a red and a black card of the same rank are a pair', () => {
    const g = turnOver(turnOver(newPairs({ mode: 'solo', decks: 1, match: 'pairs' }, 1, 0, [c(6, 'diamonds'), c(9, 'spades'), c(9, 'diamonds'), c(6, 'clubs')]), 0), 3);
    expect(g.shown).toBe('hit');
  });

  it('every deal can be cleared to the last pair, whichever cards are paired', () => {
    for (const decks of [1, 2] as const) {
      let g = newPairs({ mode: 'solo', decks, match: 'pairs' }, 1);
      while (!g.over) {
        const a = g.gone.indexOf(false);
        const rest = g.cards.map((_, i) => i).filter((i) => i !== a && !g.gone[i] && g.cards[i].value === g.cards[a].value);
        g = play(g, a, rest[Math.floor(Math.random() * rest.length)]);
      }
      expect(g.scores).toEqual([26 * decks]);
      expect(g.turns).toBe(26 * decks);
    }
  });

  it('a found pair leaves the board and the same player goes on', () => {
    const deck = [c(7, 'hearts'), c(9, 'clubs'), c(7, 'diamonds'), c(9, 'spades')];
    let g = newPairs({ mode: 'duel', decks: 1, match: 'pairs' }, 2, 0, deck);
    g = turnOver(g, 0);
    expect(g.shown).toBeNull();
    g = turnOver(g, 2);
    expect(g.shown).toBe('hit');
    expect(turnOver(g, 1)).toBe(g);
    g = settle(g);
    expect(g.gone).toEqual([true, false, true, false]);
    expect(g.scores).toEqual([1, 0]);
    expect(g.turn).toBe(0);
    expect(g.over).toBe(false);
    g = play(g, 1, 3);
    expect(g.over).toBe(true);
    expect(g.scores).toEqual([2, 0]);
    expect(leaders(g)).toEqual([0]);
  });

  it('a miss turns the cards back and passes the turn', () => {
    const deck = [c(7, 'hearts'), c(8, 'hearts'), c(7, 'diamonds'), c(8, 'clubs')];
    let g = newPairs({ mode: 'duel', decks: 1, match: 'pairs' }, 2, 1, deck);
    g = turnOver(turnOver(g, 0), 1);
    expect(g.shown).toBe('miss');
    g = settle(g);
    expect(g.open).toEqual([]);
    expect(g.gone.some(Boolean)).toBe(false);
    expect(g.turn).toBe(0);
    expect(g.turns).toBe(1);
  });

  it('ignores a card that is gone or already open', () => {
    const deck = [c(7, 'hearts'), c(7, 'diamonds'), c(8, 'hearts'), c(8, 'diamonds')];
    let g = play(newPairs({ mode: 'solo', decks: 1, match: 'pairs' }, 1, 0, deck), 0, 1);
    expect(turnOver(g, 0)).toBe(g);
    g = turnOver(g, 2);
    expect(turnOver(g, 2)).toBe(g);
  });

  it('in fours a set takes four cards, and a wrong rank ends the turn at once', () => {
    const deck = [c(5, 'hearts'), c(5, 'spades'), c(6, 'hearts'), c(5, 'clubs'), c(5, 'diamonds'), c(6, 'spades'), c(6, 'clubs'), c(6, 'diamonds')];
    let g = newPairs({ mode: 'solo', decks: 1, match: 'fours' }, 1, 0, deck);
    g = turnOver(turnOver(g, 0), 2);
    expect(g.shown).toBe('miss');
    g = settle(g);
    g = turnOver(turnOver(turnOver(g, 0), 1), 3);
    expect(g.shown).toBeNull();
    g = play(g, 4);
    expect(g.scores).toEqual([1]);
    g = play(g, 2, 5, 6, 7);
    expect(g.over).toBe(true);
    expect(g.turns).toBe(3);
  });

  it('a draw has two leaders', () => {
    const g = { ...newPairs({ mode: 'duel', decks: 1, match: 'pairs' }, 2), scores: [13, 13] };
    expect(leaders(g)).toEqual([0, 1]);
  });

  it('keeps the best Solo result: fewer turns, then less time', () => {
    expect(better({ turns: 30, ms: 9000 }, null)).toBe(true);
    expect(better({ turns: 30, ms: 9000 }, { turns: 31, ms: 1000 })).toBe(true);
    expect(better({ turns: 30, ms: 9000 }, { turns: 30, ms: 8000 })).toBe(false);
    expect(cleanBest({ turns: 'x' })).toBeNull();
    expect(cleanBest({ turns: 26, ms: 5 })).toEqual({ turns: 26, ms: 5 });
  });

  it('cleans a stored setup', () => {
    expect(cleanSetup(null)).toEqual({ mode: 'duel', decks: 1, match: 'pairs' });
    expect(cleanSetup({ mode: 'solo', decks: 2, match: 'fours' })).toEqual({ mode: 'solo', decks: 2, match: 'fours' });
    expect(cleanSetup({ decks: 3, match: 'x' })).toEqual({ mode: 'duel', decks: 1, match: 'pairs' });
  });

  it('shows a time as minutes and seconds', () => {
    expect(clock(0)).toBe('0:00');
    expect(clock(187_400)).toBe('3:07');
  });
});
