import { describe, expect, it } from 'vitest';
import type { Card } from '../../lib/cards';
import { call, lowestClaim, newGame, options, play, PILE_SIPS_MAX, type ArschRules, type Game } from './logic';
import { allowedArsch, CLASSIC_ARSCH, cleanArsch } from './premium';

const c = (value: number, suit: Card['suit'] = 'spades'): Card => ({ value, suit });
const playing = (rules: ArschRules | undefined, hands: Card[][], over: Partial<Game> = {}): Game => ({ ...newGame(hands.length, 0, []), ...(rules ? { rules } : {}), hands, ...over });
const four = (v: number) => (['spades', 'hearts', 'diamonds', 'clubs'] as const).map((s) => c(v, s));

describe('Arschloch custom rules', () => {
  it('another loser: four Queens make the Arschloch, four Jacks are just laid out', () => {
    const rules = { ...CLASSIC_ARSCH, loser: 12 };
    // Seat 1 says 9 but lies; seat 0 turns it over: seat 1 takes the pile, completing four Queens.
    const g = playing(rules, [[c(8)], [c(12), c(12, 'hearts'), c(12, 'diamonds')], []], { pile: [{ card: c(12, 'clubs'), claim: 9, by: 1 }], canCall: true });
    const after = call(g, 0);
    expect(after.phase).toBe('over');
    expect(after.loser).toBe(1);
    const jacks = call(playing(rules, [[c(8)], [c(11), c(11, 'hearts'), c(11, 'diamonds')], []], { pile: [{ card: c(11, 'clubs'), claim: 9, by: 1 }], canCall: true }), 0);
    expect(jacks.phase).toBe('play');
    expect(jacks.burned).toEqual([{ by: 1, value: 11 }]);
  });

  it('three of the loser value can be enough, and four of a kind hand out what is set', () => {
    const rules = { ...CLASSIC_ARSCH, count: 3, quadSips: 1 };
    const g = call(playing(rules, [[c(8)], [c(11), c(11, 'hearts')], []], { pile: [{ card: c(11, 'clubs'), claim: 9, by: 1 }], canCall: true }), 0);
    expect(g.loser).toBe(1);
    const q = call(playing(rules, [[c(8)], four(9).slice(0, 3), []], { pile: [{ card: c(9, 'clubs'), claim: 13, by: 1 }], canCall: true }), 0);
    expect(q.sips[1].given).toBe(1);
  });

  it('Double Trouble: the loser value and the one above it both make the Arschloch', () => {
    const rules = { ...CLASSIC_ARSCH, mode: 'double' as const };
    const g = call(playing(rules, [[c(8)], four(12).slice(0, 3), []], { pile: [{ card: c(12, 'clubs'), claim: 9, by: 1 }], canCall: true }), 0);
    expect(g.loser).toBe(1);
  });

  it('No Mercy: every card is said higher than the one before; after an Ace, turning over is a must', () => {
    const rules = { ...CLASSIC_ARSCH, mode: 'nomercy' as const };
    const g = playing(rules, [[c(8)], [c(9)], []], { pile: [{ card: c(10), claim: 10, by: 2 }], canCall: true });
    expect(lowestClaim(g)).toBe(11);
    expect(play(g, 0, c(8), 10)).toBe(g);
    const ace = playing(rules, [[c(8)], [], []], { pile: [{ card: c(10), claim: 14, by: 2 }], canCall: true, ring: [c(7)] });
    expect(options(ace, 0)).toEqual({ call: true, draw: false, play: false, mustCall: true });
    // The classic game: the same value again is fine.
    expect(lowestClaim(playing(undefined, [[c(8)], [], []], { pile: [{ card: c(10), claim: 10, by: 2 }] }))).toBe(10);
  });

  it('with custom rules, taking the pile never costs more than the cap (2.12)', () => {
    const pile = Array.from({ length: 14 }, (_, i) => ({ card: c(7 + (i % 7), 'hearts'), claim: 7 + (i % 7), by: 2 }));
    const g = call(playing(CLASSIC_ARSCH, [[c(8)], [], [c(9)]], { pile, canCall: true }), 0);
    expect(g.sips[0].drunk).toBe(PILE_SIPS_MAX);
  });

  it('a damaged or missing value is the classic one, not 0', () => {
    expect(cleanArsch({ quadSips: null, loser: '12' })).toEqual(CLASSIC_ARSCH);
  });

  it('only real values; without Premium the classic game', () => {
    expect(cleanArsch({ loser: 3, count: 9, quadSips: 99, mode: 'x' })).toEqual({ ...CLASSIC_ARSCH, quadSips: 3 });
    const custom = { loser: 13, count: 3, quadSips: 0, mode: 'nomercy' };
    expect(allowedArsch(custom, () => false)).toEqual(CLASSIC_ARSCH);
    expect(allowedArsch(custom, (id) => id === 'arschloch.rules')).toEqual({ ...custom, mode: 'classic' });
    expect(allowedArsch(custom, () => true)).toEqual(custom);
  });
});
