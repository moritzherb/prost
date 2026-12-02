import { describe, expect, it } from 'vitest';
import { cleanDeck, cleanRules, deckFrom, kingsIn, ruleFor, CLASSIC_COUNTS } from './premium';
import { CARD_RULES } from './rules';

describe('Kings Cup custom rules', () => {
  it('keeps the classic rule where none is set, and trims what people type', () => {
    const rules = cleanRules({ 2: { title: '  Pick two ', text: 'Pick two people.' }, 99: { title: 'x', text: 'y' }, 5: { title: '', text: 'no title' } });
    expect(rules).toEqual({ 2: { title: 'Pick two', text: 'Pick two people.' } });
    expect(ruleFor(2, rules)).toMatchObject({ title: 'Pick two', text: 'Pick two people.', icon: CARD_RULES[2].icon, custom: true });
    expect(ruleFor(3, rules)).toEqual(CARD_RULES[3]);
    expect(cleanRules('junk')).toEqual({});
  });
});

describe('Kings Cup custom deck', () => {
  it('the classic deck is 4 of each value', () => {
    expect(deckFrom(CLASSIC_COUNTS)).toHaveLength(52);
    expect(kingsIn(deckFrom(CLASSIC_COUNTS))).toBe(4);
  });
  it('builds a deck from counts, suits going round', () => {
    const deck = deckFrom({ ...Object.fromEntries(Object.keys(CLASSIC_COUNTS).map((v) => [v, 0])), 13: 2, 2: 6 });
    expect(deck.filter((c) => c.value === 2)).toHaveLength(6);
    expect(new Set(deck.filter((c) => c.value === 2).map((c) => c.suit)).size).toBe(4);
    expect(kingsIn(deck)).toBe(2);
  });
  it('a deck needs 1 to 4 Kings and 8 to 52 cards (never a longer game, never more cups)', () => {
    expect(cleanDeck({ 13: 0, 2: 8 })).toBeNull();
    expect(cleanDeck({ 13: 6, 2: 8 })).toEqual({ ...Object.fromEntries(Object.keys(CLASSIC_COUNTS).map((v) => [v, 0])), 13: 4, 2: 8 });
    expect(cleanDeck({ 13: 1, 2: 2 })).toBeNull();
    expect(cleanDeck(Object.fromEntries(Object.keys(CLASSIC_COUNTS).map((v) => [v, 8])))).toBeNull();
    expect(cleanDeck('x')).toBeNull();
  });
});
