import { describe, expect, it } from 'vitest';
import { newGame, play, slap, slapRule, take, type Card, type ErsRules, type Game } from './logic';
import { allowedErs, CLASSIC_ERS, cleanErs } from './premium';

const c = (value: number, suit: Card['suit'] = 'spades'): Card => ({ value, suit });
const game = (rules: ErsRules | undefined, piles: Card[][], over: Partial<Game> = {}): Game => ({ ...newGame(piles.length, false, []), ...(rules ? { rules } : {}), piles, ...over });

describe('Rat Screw custom rules', () => {
  it('slap rules can be turned off', () => {
    const rules = { ...CLASSIC_ERS, slaps: { ...CLASSIC_ERS.slaps, double: false } };
    expect(slapRule([c(6), c(6)], rules)).toBeNull();
    expect(slapRule([c(6), c(6)])).toBe('double');
  });

  it('your own combinations: a value that slaps, or two values on top of each other', () => {
    const rules = { ...CLASSIC_ERS, custom: [{ kind: 'value' as const, v: 7 }, { kind: 'pair' as const, a: 2, b: 14 }] };
    expect(slapRule([c(2), c(7)], rules)).toBe('custom');
    expect(slapRule([c(14), c(2)], rules)).toBe('custom');
    expect(slapRule([c(2), c(14)], rules)).toBe('custom');
    expect(slapRule([c(2), c(7)])).toBeNull();
  });

  it('Chaos: a 7 turns the direction round', () => {
    const g = play(game({ ...CLASSIC_ERS, mode: 'chaos' }, [[c(5)], [c(7), c(4)], [c(6)]], { turn: 1 }), 1);
    expect(g.dir).toBe(-1);
    expect(g.turn).toBe(0);
    expect(play(game(undefined, [[c(5)], [c(7), c(4)], [c(6)]], { turn: 1 }), 1).turn).toBe(2);
  });

  it('Survival: a wrong slap costs a life, not cards; out of lives, your cards go under the pile', () => {
    const rules = { ...CLASSIC_ERS, mode: 'survival' as const };
    let g = game(rules, [[c(5), c(6)], [c(8)], [c(9)]], { middle: [c(2), c(4)], lives: [1, 3, 3] });
    g = slap(g, 1);
    expect(g.lives).toEqual([1, 2, 3]);
    expect(g.piles[1]).toEqual([c(8)]);
    g = slap(g, 0);
    expect(g.out[0]).toBe(true);
    expect(g.piles[0]).toEqual([]);
    expect(g.middle).toEqual([c(5), c(6), c(2), c(4)]);
  });

  it('only real values; without Premium the classic game', () => {
    const r = cleanErs({ slaps: { double: false, nonsense: true }, custom: [{ kind: 'value', v: 99 }, { kind: 'pair', a: 2, b: 3 }, 'x'], mode: 'wild' });
    expect(r).toEqual({ ...CLASSIC_ERS, slaps: { ...CLASSIC_ERS.slaps, double: false }, custom: [{ kind: 'pair', a: 2, b: 3 }] });
    const custom = { ...r, mode: 'survival' };
    expect(allowedErs(custom, () => false)).toEqual(CLASSIC_ERS);
    expect(allowedErs(custom, (id) => id === 'rat-screw.rules')).toEqual({ ...r, mode: 'classic' });
    expect(allowedErs(custom, () => true)).toEqual(custom);
  });

  it('Survival: the last one in wins and takes every card; nobody is ever stuck', () => {
    const rules = { ...CLASSIC_ERS, mode: 'survival' as const };
    let g = game(rules, [[c(5)], [c(6)]], { middle: [c(2), c(4)], lives: [1, 1] });
    g = slap(g, 0);
    expect(g.winner).toBe(1);
    expect(g.piles[1]).toHaveLength(4);
    expect(g.middle).toEqual([]);
  });

  it('Survival: out is out: no turn, no claim, no taking the pile', () => {
    const rules = { ...CLASSIC_ERS, mode: 'survival' as const };
    // Seat 1 played a King and goes out before the answer: the challenge is off.
    let g = game(rules, [[c(5), c(6)], [c(8)], [c(9), c(3)]], { middle: [c(13)], challenger: 1, tries: 3, turn: 2, lives: [3, 1, 3] });
    g = slap(g, 1);
    expect(g.out[1]).toBe(true);
    expect(g.challenger).toBeNull();
    expect(play(g, 1)).toBe(g);
    expect(take({ ...g, claim: 1 }, 1)).toEqual({ ...g, claim: 1 });
  });

  it('Survival: after someone goes out, the turn is with someone who can play, or the pile is awarded', () => {
    const rules = { ...CLASSIC_ERS, mode: 'survival' as const };
    // (a) Seat 0 challenged, seat 1 ran out answering; seat 0 goes out: the turn moves to a seat with cards.
    let g = game(rules, [[c(5)], [], [c(9)], [c(8)]], { middle: [c(13), c(2)], challenger: 0, claim: 0, turn: 1, lives: [1, 3, 3, 3] });
    g = slap(g, 0);
    expect(g.piles[g.turn].length).toBeGreaterThan(0);
    // (b) The one answering a challenge goes out with every card: nobody else has cards, the challenger gets the pile.
    let h = game(rules, [[], [c(4), c(6)], [], []], { middle: [c(12)], challenger: 0, tries: 2, turn: 1, lives: [3, 1, 3, 3] });
    h = slap(h, 1);
    expect(h.claim).toBe(0);
  });
});
