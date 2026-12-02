import { describe, expect, it } from 'vitest';
import { CLASSIC } from '../../premium/deck';
import { TREATMENTS } from './cards';
import { allowedPrincess, cardsOf, CLASSIC_PRINCESS, cleanPrincess, VERDICT_ICONS } from './premium';

describe('Princess/King Treatment Premium', () => {
  it('the classic cards and verdicts are the free game', () => {
    expect(cardsOf(CLASSIC_PRINCESS).map((c) => c.text)).toEqual(TREATMENTS);
    expect(CLASSIC_PRINCESS.verdicts).toBeNull();
  });
  it('a pair of verdicts of your own: label, colour, icon; damaged parts make it classic', () => {
    const v = { left: { label: 'Red Flag', color: '#e5484d', icon: VERDICT_ICONS[0] }, right: { label: 'Green Flag', color: '#30a46c', icon: VERDICT_ICONS[1] } };
    expect(cleanPrincess({ verdicts: v }).verdicts).toEqual(v);
    expect(cleanPrincess({ verdicts: { ...v, left: { ...v.left, color: 'red; background:url(x)' } } }).verdicts).toBeNull();
    expect(cleanPrincess({ verdicts: { ...v, right: { ...v.right, icon: '<svg>' } } }).verdicts).toBeNull();
    expect(cleanPrincess({ verdicts: { ...v, left: { ...v.left, label: '' } } }).verdicts).toBeNull();
  });
  it('without Premium: the classic cards and verdicts', () => {
    const s = cleanPrincess({ deck: { packs: [CLASSIC, 'luxury'] }, verdicts: { left: { label: 'A', color: '#000000', icon: VERDICT_ICONS[0] }, right: { label: 'B', color: '#ffffff', icon: VERDICT_ICONS[1] } } });
    expect(allowedPrincess(s, () => false)).toEqual(CLASSIC_PRINCESS);
    expect(cardsOf(allowedPrincess(s, () => true)).length).toBe(TREATMENTS.length + 8);
  });
});
