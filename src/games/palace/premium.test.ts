import { describe, expect, it } from 'vitest';
import { newDeck, type Card } from '../../lib/cards';
import { apply, deal, fits, type Game, type Side } from './logic';
import { allowedPalace, CLASSIC_PALACE, cleanPalace, type PalaceRules } from './premium';

const c = (value: number, suit: Card['suit'] = 'spades'): Card => ({ value, suit });

function playing(rules: PalaceRules | undefined, me: Partial<Side>, over: Partial<Game> = {}, players = 3): Game {
  const g = deal(players, players - 1, newDeck());
  const side = (s: Partial<Side>): Side => ({ hand: [], up: [null, null, null], down: [null, null, null], ready: true, ...s });
  const filler = () => side({ hand: [c(5, 'hearts'), c(6, 'hearts'), c(8, 'hearts')] });
  return { ...g, ...(rules ? { rules } : {}), phase: 'play', sides: [side(me), ...Array.from({ length: players - 1 }, filler)], stock: [], turn: 0, ...over };
}

const play = (g: Game, cards: Card[]) => apply(g, g.turn, { t: 'play', cards });

describe('Palace custom rules', () => {
  it('the classic rules are exactly the classic game', () => {
    const r = cleanPalace({});
    expect(r).toEqual(CLASSIC_PALACE);
    expect(fits({ kind: 'min', v: 12 }, 2, 1, r)).toBe(true);
    expect(fits({ kind: 'min', v: 12 }, 7, 1, r)).toBe(false);
  });

  it('a special can be turned off: a plain 10 no longer clears the pile, nor goes on anything', () => {
    const rules = { ...CLASSIC_PALACE, effects: { ...CLASSIC_PALACE.effects, 10: 'none' as const } };
    expect(fits({ kind: 'min', v: 12 }, 10, 1, rules)).toBe(false);
    const g = play(playing(rules, { hand: [c(10), c(4)] }, { pile: [c(9)], need: { kind: 'min', v: 9 }, top: 9 }), [c(10)]);
    expect(g.pile.map((x) => x.value)).toEqual([9, 10]);
    expect(g.need).toEqual({ kind: 'min', v: 10 });
    expect(g.turn).toBe(1);
  });

  it('an effect can move to another card: 7 clears the pile, 10 says "10 or lower"', () => {
    const rules = { ...CLASSIC_PALACE, effects: { 2: 'reset', 3: 'copy', 7: 'burn', 10: 'lower' } as PalaceRules['effects'] };
    const burned = play(playing(rules, { hand: [c(7), c(4)] }, { pile: [c(9)], need: { kind: 'min', v: 9 }, top: 9 }), [c(7)]);
    expect(burned.pile).toEqual([]);
    expect(burned.turn).toBe(0);
    const lower = play(playing(rules, { hand: [c(10), c(4)] }, { pile: [c(5)], need: { kind: 'min', v: 5 }, top: 5 }), [c(10)]);
    expect(lower.need).toEqual({ kind: 'max', v: 10 });
    expect(fits(lower.need, 12, 1, rules)).toBe(false);
    expect(fits(lower.need, 9, 1, rules)).toBe(true);
  });

  it('Chaos: an 8 skips the next player, a Jack turns the direction round', () => {
    const rules = { ...CLASSIC_PALACE, mode: 'chaos' as const };
    expect(play(playing(rules, { hand: [c(8), c(4)] }), [c(8)]).turn).toBe(2);
    const j = play(playing(rules, { hand: [c(11), c(4)] }), [c(11)]);
    expect(j.turn).toBe(2);
    expect(j.dir).toBe(-1);
    // The classic game: neither.
    expect(play(playing(undefined, { hand: [c(8), c(4)] }), [c(8)]).turn).toBe(1);
  });

  it('Hardcore: no risking it from the stock, and four of a kind are only cards', () => {
    const rules = { ...CLASSIC_PALACE, mode: 'hardcore' as const };
    const g = playing(rules, { hand: [c(4)] }, { stock: [c(9, 'diamonds')], pile: [c(9)], need: { kind: 'min', v: 9 }, top: 9 });
    expect(apply(g, 0, { t: 'risk' })).toBe(g);
    expect(fits({ kind: 'min', v: 12 }, 5, 4, rules)).toBe(false);
    const row = play(playing(rules, { hand: [c(6, 'clubs'), c(4)] }, { pile: [c(6), c(6, 'hearts'), c(6, 'diamonds')], need: { kind: 'min', v: 6 }, top: 6 }), [c(6, 'clubs')]);
    expect(row.pile).toHaveLength(4);
  });

  it('only real effects and modes; without Premium the classic game', () => {
    expect(cleanPalace({ effects: { 2: 'boom', 7: 'burn' }, mode: 'wild' })).toEqual({ ...CLASSIC_PALACE, effects: { ...CLASSIC_PALACE.effects, 7: 'burn' } });
    const custom = { effects: { ...CLASSIC_PALACE.effects, 10: 'none' }, mode: 'chaos' };
    expect(allowedPalace(custom, () => false)).toEqual(CLASSIC_PALACE);
    expect(allowedPalace(custom, (id) => id === 'palace.rules')).toEqual({ ...custom, mode: 'classic' });
    expect(allowedPalace(custom, () => true)).toEqual(custom);
  });
});
