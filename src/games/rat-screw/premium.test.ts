import { describe, expect, it } from 'vitest';
import { newGame, play, slap, slapRule, type Card, type ErsRules, type Game } from './logic';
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
});
