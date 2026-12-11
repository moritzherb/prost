import { describe, expect, it } from 'vitest';
import { allowedDeck, cleanDeck, CLASSIC, poolOf, type Pack } from './deck';

const packs: Pack[] = [
  { id: CLASSIC, name: 'Classic', cards: ['a', 'b'], free: true },
  { id: 'party', name: 'Party', cards: ['p1', 'p2', 'p3'] },
];

describe('card decks (packs, filters, saved cards of your own)', () => {
  it('the classic deck is the free pack alone', () => {
    const d = cleanDeck(null, packs);
    expect(d).toEqual({ packs: [CLASSIC], custom: [], off: [] });
    expect(poolOf(d, packs, true)).toEqual([{ text: 'a' }, { text: 'b' }]);
  });

  it('packs in pack order, a pack can be turned off; saved cards of your own are kept, never dealt', () => {
    const d = cleanDeck({ packs: ['party', CLASSIC, 'nope'], custom: [{ id: 'x1', text: ' Dance! ', cat: 'Moves' }, { id: 'x2', text: 'Sing', cat: '' }], off: ['cat:Moves'] }, packs)!;
    expect(d.packs).toEqual([CLASSIC, 'party']);
    expect(d.custom).toEqual([{ id: 'x1', text: 'Dance!', cat: 'Moves' }, { id: 'x2', text: 'Sing', cat: '' }]);
    expect(poolOf(d, packs, true).map((c) => c.text)).toEqual(['a', 'b', 'p1', 'p2', 'p3']);
    expect(poolOf({ ...d, off: [CLASSIC] }, packs, true).map((c) => c.text)).toEqual(['p1', 'p2', 'p3']);
  });

  it('without Premium: only the free pack, whatever was picked', () => {
    const d = cleanDeck({ packs: ['party'], custom: [{ id: 'x', text: 'Mine', cat: 'Me' }], off: [CLASSIC] }, packs)!;
    expect(poolOf(d, packs, false).map((c) => c.text)).toEqual(['a', 'b']);
  });

  it('an empty pool falls back to the free pack; damaged cards are dropped; caps hold', () => {
    expect(poolOf({ packs: [CLASSIC], custom: [], off: [CLASSIC] }, packs, true).map((c) => c.text)).toEqual(['a', 'b']);
    const many = Array.from({ length: 300 }, (_, i) => ({ id: `c${i}`, text: 'x'.repeat(300), cat: 'y'.repeat(40) }));
    const d = cleanDeck({ custom: [...many, { id: 7, text: 'bad' }, { id: 'ok', text: '' }] }, packs)!;
    expect(d.custom).toHaveLength(200);
    expect(d.custom[0].text).toHaveLength(160);
    expect(d.custom[0].cat).toHaveLength(24);
  });

  it('each part only with its feature; saved cards of your own always kept as they are', () => {
    const d = { packs: [CLASSIC, 'party'], custom: [{ id: 'a', text: 'Mine', cat: 'Me' }], off: ['party'] };
    expect(allowedDeck(d, { packs: false, filters: false })).toEqual({ packs: [CLASSIC], custom: d.custom, off: [] });
    expect(allowedDeck(d, { packs: true, filters: true })).toEqual(d);
  });

  it('classic only: the free pack, your saved cards kept', async () => {
    const { classicOnly } = await import('./deck');
    const d = cleanDeck({ packs: [CLASSIC, 'party'], custom: [{ id: 'a', text: 'Mine', cat: 'party' }], off: ['party'] }, packs);
    expect(classicOnly(d)).toEqual({ packs: [CLASSIC], custom: d.custom, off: [] });
    expect(poolOf(classicOnly(d), packs, true).map((c) => c.text)).toEqual(['a', 'b']);
  });
});
