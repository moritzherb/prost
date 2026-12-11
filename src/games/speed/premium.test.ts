import { describe, expect, it } from 'vitest';
import { newDeck } from '../../lib/cards';
import { allCards, blocked, draw, newGame, overDrawn, play, putBack } from './logic';
import { addDuel, allowedSpeed, CLASSIC_SPEED, cleanSeries, cleanSpeed, duelSeats, isClassic, newSeries, seriesWinner, SUDDEN_PILE } from './premium';

describe('Speed Premium', () => {
  it('a hand limit and a pile of your own: every card still in the game once', () => {
    const g = newGame(newDeck(), { ...CLASSIC_SPEED, hand: 7, pile: 12 });
    expect(g.sides[0].hand).toHaveLength(7);
    expect(g.sides[0].pile).toHaveLength(5);
    expect(g.stacks[0].length + g.stacks[1].length).toBe(52 - 24);
    expect(allCards(g)).toHaveLength(52);
  });

  it('the hand limit decides when you drew too many and when you are stuck', () => {
    let g = newGame(newDeck(), { ...CLASSIC_SPEED, hand: 3 });
    expect(g.sides[0].hand).toHaveLength(3);
    g = draw(g, 0);
    expect(overDrawn(g, 0)).toBe(true);
    g = putBack(g, 0);
    expect(overDrawn(g, 0)).toBe(false);
    // Full at 3: nothing fits on an empty middle, so stuck.
    expect(blocked(g, 0)).toBe(true);
    // Classic: 3 in hand is not full.
    const c = newGame(newDeck());
    expect(blocked({ ...c, sides: [{ ...c.sides[0], hand: c.sides[0].hand.slice(0, 3) }, c.sides[1]] }, 0)).toBe(false);
  });

  it('sudden death: one short game, 10 cards each', () => {
    const g = newGame(newDeck(), { ...CLASSIC_SPEED, mode: 'sudden', best: 5 });
    expect(g.sides[0].hand.length + g.sides[0].pile.length).toBe(SUDDEN_PILE);
    expect(newSeries({ ...CLASSIC_SPEED, mode: 'sudden', best: 5 })).toBeNull();
  });

  it('best of 3: over once one side has 2 wins', () => {
    let s = newSeries({ ...CLASSIC_SPEED, best: 3 })!;
    s = addDuel(s, 0);
    expect(seriesWinner(s)).toBeNull();
    s = addDuel(s, 1);
    s = addDuel(s, 0);
    expect(seriesWinner(s)).toBe(0);
    expect(s.duel).toBe(3);
    expect(newSeries(CLASSIC_SPEED)).toBeNull();
  });

  it('team relay: the teams take turns, each duel the next player of each team', () => {
    const teams: [string[], string[]] = [['a1', 'a2'], ['b1', 'b2', 'b3']];
    expect(duelSeats(teams, 0)).toEqual(['a1', 'b1']);
    expect(duelSeats(teams, 1)).toEqual(['a2', 'b2']);
    expect(duelSeats(teams, 2)).toEqual(['a1', 'b3']);
    expect(duelSeats(teams, 3)).toEqual(['a2', 'b1']);
    // A relay is always a series (at least best of 3).
    expect(newSeries({ ...CLASSIC_SPEED, mode: 'relay' })?.best).toBe(3);
  });

  it('only real values; without Premium the classic duel', () => {
    expect(cleanSpeed({ hand: 99, pile: 1, mode: 'x', best: 4 })).toEqual({ ...CLASSIC_SPEED, hand: 7, pile: 10 });
    expect(cleanSpeed(null)).toEqual(CLASSIC_SPEED);
    const r = { hand: 4, pile: 15, mode: 'relay' as const, best: 5 as const };
    expect(allowedSpeed(r, () => false)).toEqual(CLASSIC_SPEED);
    expect(allowedSpeed(r, (id) => id === 'speed.rules')).toEqual({ ...CLASSIC_SPEED, hand: 4, pile: 15 });
    expect(allowedSpeed(r, (id) => id === 'speed.modes')).toEqual({ ...CLASSIC_SPEED, mode: 'relay', best: 5 });
    expect(isClassic(CLASSIC_SPEED)).toBe(true);
  });

  it('the classic game has no rules key (older phones play it as before)', () => {
    expect('rules' in newGame(newDeck())).toBe(false);
    expect('rules' in newGame(newDeck(), CLASSIC_SPEED)).toBe(false);
    const g = newGame(newDeck());
    expect(play(g, 0, 0)).toBe(g);
  });

  it('a series from the host is checked: only best of 3 or 5 and whole small numbers', () => {
    expect(cleanSeries({ best: 3, wins: [1, 0], duel: 1 })).toEqual({ best: 3, wins: [1, 0], duel: 1 });
    expect(cleanSeries({ best: 9, wins: [1, 0], duel: 1 })).toBeNull();
    expect(cleanSeries({ best: 3, wins: [1, -1], duel: 1 })).toBeNull();
    expect(cleanSeries('x')).toBeNull();
  });
});
