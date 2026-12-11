import { describe, expect, it } from 'vitest';
import { newDeck, type Card } from '../../lib/cards';
import { alive, guess, lost, newGame, won, type BtdRules } from './logic';
import { allowedBtd, CLASSIC_BTD, cleanBtd } from './premium';

const c = (value: number, suit: Card['suit'] = 'spades'): Card => ({ value, suit });
/** A deck dealt from its end: the places get the last cards, then the pile is drawn from the end too. */
const deckOf = (places: Card[], pile: Card[]) => [...pile.reverse(), ...places.reverse()];

describe('Beat the Deck Premium', () => {
  it('5 or 12 places', () => {
    expect(newGame(newDeck(), { ...CLASSIC_BTD, places: 5 }).places).toHaveLength(5);
    expect(newGame(newDeck(), { ...CLASSIC_BTD, places: 12 }).deck).toHaveLength(40);
  });
  it('easy: the same rank counts as right', () => {
    const g = newGame(deckOf([c(7), c(2), c(3), c(4), c(5)], [c(7, 'hearts')]), { ...CLASSIC_BTD, places: 5, level: 'easy' });
    expect(guess(g, 0, 'higher').last?.right).toBe(true);
    expect(guess({ ...g, rules: undefined }, 0, 'higher').last?.right).toBe(false);
  });
  it('hard: never the same place twice in a row', () => {
    const g = newGame(deckOf([c(7), c(2), c(3), c(4), c(5)], [c(9), c(10)]), { ...CLASSIC_BTD, places: 5, level: 'hard' });
    const once = guess(g, 0, 'higher');
    expect(guess(once, 0, 'higher')).toBe(once);
    expect(guess(once, 1, 'higher')).not.toBe(once);
  });
  it('survival: a wrong guess costs one of 3 lives first, then the place', () => {
    let g = newGame(deckOf([c(7), c(2), c(3), c(4), c(5)], [c(2, 'hearts'), c(2, 'clubs'), c(2, 'diamonds'), c(3, 'hearts')]), { ...CLASSIC_BTD, places: 5, mode: 'survival' });
    for (let k = 0; k < 3; k++) g = guess(g, 0, 'higher');
    expect(g.lives).toBe(0);
    expect(alive(g)).toBe(5);
    g = guess(g, 0, 'lower');
    expect(alive(g)).toBe(4);
  });
  it('perfect run: one wrong guess ends it', () => {
    const g = guess(newGame(deckOf([c(7), c(2), c(3), c(4), c(5)], [c(2, 'hearts'), c(9)]), { ...CLASSIC_BTD, places: 5, mode: 'perfect' }), 0, 'higher');
    expect(lost(g)).toBe(true);
    expect(won(g)).toBe(false);
  });
  it('only real values; without Premium the classic game', () => {
    expect(cleanBtd({ places: 7, level: 'x', mode: 'y' })).toEqual(CLASSIC_BTD);
    const r: BtdRules = { places: 12, level: 'hard', mode: 'perfect' };
    expect(allowedBtd(r, () => false)).toEqual(CLASSIC_BTD);
    expect(allowedBtd(r, (id) => id === 'beat-the-deck.difficulty')).toEqual({ ...r, mode: 'classic' });
    expect(allowedBtd(r, () => true)).toEqual(r);
  });

  it('hard: with one place left, it may be picked again (no frozen game)', () => {
    const g = newGame(deckOf([c(7), c(2), c(3), c(4), c(5)], [c(9), c(10)]), { ...CLASSIC_BTD, places: 5, level: 'hard' });
    const one = { ...guess(g, 0, 'higher'), places: guess(g, 0, 'higher').places.map((p, i) => (i === 0 ? p : { ...p, dead: true })) };
    expect(guess(one, 0, 'higher')).not.toBe(one);
  });
});
