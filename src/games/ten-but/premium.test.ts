import { describe, expect, it } from 'vitest';
import { CLASSIC } from '../../premium/deck';
import { FLAWS } from './cards';
import { allowedTen, cardsOf, CLASSIC_TEN, cleanTen } from './premium';

describe('He’s a 10/10, but… Premium', () => {
  it('the classic cards are the free deck', () => {
    expect(cardsOf(CLASSIC_TEN).map((c) => c.text)).toEqual(FLAWS);
  });
  it('modes of your own: a name and a lead; damaged ones dropped; at most 6', () => {
    const s = cleanTen({ modes: [{ id: 'a', name: 'They', lead: 'They’re a 10, but …' }, { id: 'b', name: '', lead: 'x' }, ...Array.from({ length: 9 }, (_, i) => ({ id: `m${i}`, name: 'N', lead: 'L' }))] });
    expect(s.modes[0]).toEqual({ id: 'a', name: 'They', lead: 'They’re a 10, but …' });
    expect(s.modes).toHaveLength(6);
  });
  it('without Premium: the classic cards and modes', () => {
    const s = cleanTen({ deck: { packs: [CLASSIC, 'funny'], custom: [{ id: 'x', text: 'Mine', cat: '' }] }, modes: [{ id: 'a', name: 'They', lead: 'L' }] });
    expect(allowedTen(s, () => false)).toEqual(CLASSIC_TEN);
    expect(cardsOf(allowedTen(s, () => true)).length).toBe(FLAWS.length + 8 + 1);
  });
});
