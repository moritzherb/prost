import { describe, expect, it } from 'vitest';
import { CARDS, DECK } from './cards';
import { cardsFor, cleanDeckConfig, deckOf, ICONS } from './premium';

describe('Klatschen custom decks', () => {
  it('the original 60-card deck is the default', () => {
    expect(DECK).toHaveLength(60);
    expect(deckOf(null)).toHaveLength(60);
  });
  it('turns cards off, changes how many, adds your own', () => {
    const cfg = cleanDeckConfig({ counts: { slap: 0, you: 4 }, custom: [{ id: 'c1', title: 'Dance', text: 'Dance for 10 seconds.', icon: ICONS[0], count: 1 }] })!;
    const deck = deckOf(cfg);
    expect(deck.filter((id) => id === 'slap')).toHaveLength(0);
    expect(deck.filter((id) => id === 'you')).toHaveLength(4);
    expect(deck.filter((id) => id === 'custom-c1')).toHaveLength(1);
    expect(deck).toHaveLength(59);
    expect(cardsFor(cfg).find((c) => c.id === 'custom-c1')).toMatchObject({ title: 'Dance', text: 'Dance for 10 seconds.', icon: ICONS[0] });
  });
  it('keeps the glass at 1 to 4 (never more to clap), cards 8 to 60, sound custom cards', () => {
    expect(cleanDeckConfig({ counts: { glass: 9 } })!.counts.glass).toBe(4);
    expect(cleanDeckConfig({ counts: { glass: 0 } })!.counts.glass).toBe(1);
    expect(cleanDeckConfig({ counts: Object.fromEntries(CARDS.map((c) => [c.id, 0])) })).toBeNull();
    const cfg = cleanDeckConfig({ counts: { slap: 0 }, custom: [{ id: 'x', title: '', text: 'no title', icon: 'beer', count: 1 }, { id: 'y', title: 'ok', text: 'ok', icon: '<svg>', count: 1 }, { id: 'z', title: 'T'.repeat(80), text: 'fine', icon: ICONS[1], count: 2 }] })!;
    expect(cfg.custom).toHaveLength(1);
    expect(cfg.custom[0].title).toHaveLength(30);
    expect(deckOf(cleanDeckConfig({ counts: Object.fromEntries(CARDS.map((c) => [c.id, 8])) })).length).toBeLessThanOrEqual(60);
  });

  it('cards of your own with the same id keep only the first', () => {
    const card = { id: 'a', title: 'One', text: 'First.', icon: ICONS[0], count: 1 };
    const cfg = cleanDeckConfig({ counts: { slap: 0 }, custom: [card, { ...card, title: 'Two' }] })!;
    expect(cfg.custom.map((c) => c.title)).toEqual(['One']);
  });
});
