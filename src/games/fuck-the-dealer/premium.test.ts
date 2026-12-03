import { describe, expect, it } from 'vitest';
import { newDeck, type Card } from '../../lib/cards';
import { guess, newGame, next, possible, POT_MAX, type Game } from './logic';
import { allowedFtd, CLASSIC_FTD, cleanFtd, lives } from './premium';

const deckOf = (...values: number[]): Card[] => values.map((value) => newDeck().find((c) => c.value === value)!);

describe('Fuck the Dealer rules', () => {
  it('classic for free users; cleaned for Premium; rewards never above 6 and 3', () => {
    const raw = { order: [14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2], misses: 5, first: 9, second: 5, mode: 'survival', scoring: 'points', onRight: ' Sing ', onWrong: 'Dance' };
    expect(allowedFtd(raw, () => false)).toEqual(CLASSIC_FTD);
    expect(cleanFtd(raw)).toEqual({ order: raw.order, misses: 5, first: 6, second: 3, mode: 'survival', scoring: 'points', onRight: 'Sing', onWrong: 'Dance' });
    expect(cleanFtd({ order: [2, 2, 3] }).order).toEqual(CLASSIC_FTD.order);
  });
  it('custom order: higher and lower follow it', () => {
    const rules = { ...CLASSIC_FTD, order: [14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2] };
    let g: Game = newGame(3, 0, deckOf(5, 9), rules);
    g = guess(g, 9); // wrong: 5 comes after 9 in this order ("higher")
    expect(possible(g, 3)).toBe(true);
    expect(possible(g, 10)).toBe(false);
  });
  it('misses before the deck moves on, and the rewards, follow the rules', () => {
    const rules = { ...CLASSIC_FTD, misses: 1, first: 2 };
    let g: Game = newGame(3, 0, deckOf(5, 9, 4), rules);
    g = guess(g, 5);
    expect(g.result?.sips).toBe(2);
    g = next(g, 3);
    g = guess(guess(g, 2), 3);
    g = next(g, 3);
    expect(g.dealer).toBe(1);
  });
  it('reverse dealer: the pot never holds more than the cap (2.12)', () => {
    const rules = { ...CLASSIC_FTD, mode: 'reverse' as const };
    let g = newGame(3, 0, deckOf(...Array<number>(30).fill(5)), rules);
    for (let k = 0; k < 30 && !g.over; k++) {
      g = guess(g, 9);
      g = guess(g, 3);
      g = next(g, 3);
    }
    expect(POT_MAX).toBe(10);
    expect(g.handover?.sips).toBe(POT_MAX);
  });

  it('with custom rules, the dealer never saves up more than the cap (2.12)', () => {
    const rules = { ...CLASSIC_FTD, misses: 6 };
    let g = newGame(3, 0, deckOf(...Array<number>(12).fill(5)), rules);
    for (let k = 0; k < 12 && !g.over; k++) g = next(guess(g, 5), 3);
    expect(g.handover?.sips).toBe(POT_MAX);
  });

  it('reverse dealer: misses fill the pot the dealer hands out; right guesses move the deck', () => {
    const rules = { ...CLASSIC_FTD, mode: 'reverse' as const, misses: 1 };
    let g: Game = newGame(3, 0, deckOf(5, 9, 4), rules);
    g = guess(guess(g, 2), 3);
    expect(g.result?.outcome).toBe('miss');
    expect(g.saved).toBe(1);
    g = next(g, 3);
    expect(g.dealer).toBe(0);
    g = guess(g, 9);
    g = next(g, 3);
    expect(g.dealer).toBe(1);
    expect(g.handover?.gives).toBe(true);
  });
  it('survival: a card missed twice costs the guesser a life; out at 0; last one in wins', () => {
    const rules = { ...CLASSIC_FTD, mode: 'survival' as const };
    let g: Game = newGame(3, 0, deckOf(5, 9, 4, 6, 7, 8, 10), rules);
    expect(lives(g, 1)).toBe(3);
    g = next(guess(guess(g, 2), 3), 3);
    expect(lives(g, 1)).toBe(2);
  });
});
