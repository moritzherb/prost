import { describe, expect, it } from 'vitest';
import { CLASSIC } from '../../premium/deck';
import { FLAWS } from './cards';
import { PACKS } from './packs';
import { allowedTen, cardsOf, CLASSIC_TEN, cleanTen } from './premium';

const size = (id: string) => PACKS.find((p) => p.id === id)!.cards.length;

describe('He’s a 10/10, but… Premium', () => {
  it('the classic cards are the free deck', () => {
    expect(cardsOf(CLASSIC_TEN).map((c) => c.text)).toEqual(FLAWS);
  });
  it('saved modes and cards of your own (removed features) stay in storage but are never dealt', () => {
    const modes = [{ id: 'a', name: 'They', lead: 'L' }];
    const custom = [{ id: 'x', text: 'Mine', cat: '' }];
    const s = cleanTen({ deck: { packs: [CLASSIC, 'funny'], custom }, modes });
    expect(s.modes).toEqual(modes);
    expect(s.deck.custom).toEqual(custom);
    expect(cardsOf(allowedTen(s, () => true)).map((c) => c.text)).not.toContain('Mine');
  });
  it('without Premium: the classic cards; with it: the packs picked', () => {
    const s = cleanTen({ deck: { packs: [CLASSIC, 'funny'] } });
    expect(allowedTen(s, () => false)).toEqual(CLASSIC_TEN);
    expect(cardsOf(allowedTen(s, () => true)).length).toBe(FLAWS.length + size('funny'));
  });
});
