import { describe, expect, it } from 'vitest';
import { CLASSIC } from '../../premium/deck';
import { TREATMENTS } from './cards';
import { PACKS } from './packs';
import { allowedPrincess, cardsOf, CLASSIC_PRINCESS, cleanPrincess } from './premium';

describe('Princess/King Treatment Premium', () => {
  it('the classic cards are the free game', () => {
    expect(cardsOf(CLASSIC_PRINCESS).map((c) => c.text)).toEqual(TREATMENTS);
  });
  it('saved verdicts of your own (a removed feature) stay in storage, never played', () => {
    const verdicts = { left: { label: 'Red Flag', color: '#e5484d', icon: 'wrong' }, right: { label: 'Green Flag', color: '#30a46c', icon: 'check' } };
    const s = cleanPrincess({ deck: { packs: [CLASSIC, 'luxury'] }, verdicts });
    expect(s.verdicts).toEqual(verdicts);
    expect(allowedPrincess(s, () => true)).not.toHaveProperty('verdicts');
  });
  it('without Premium: the classic cards; with it: the packs picked', () => {
    const s = cleanPrincess({ deck: { packs: [CLASSIC, 'luxury'] } });
    expect(allowedPrincess(s, () => false)).toEqual(CLASSIC_PRINCESS);
    expect(cardsOf(allowedPrincess(s, () => true)).length).toBe(TREATMENTS.length + PACKS.find((p) => p.id === 'luxury')!.cards.length);
  });
});
