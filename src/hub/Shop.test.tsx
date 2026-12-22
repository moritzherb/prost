import { describe, expect, it, vi } from 'vitest';
import type { Entitlement } from '../premium/entitlements';

// No real look is for sale yet (docs/PHASE5_ECONOMY.md E8), so the tests add one.
vi.mock('../premium/cosmetics', async (original) => {
  const m = await original<typeof import('../premium/cosmetics')>();
  return { ...m, COSMETICS: [...m.COSMETICS, { id: 'test-gold', category: 'card-back', name: 'Gold', requires: 'shop_item:test-gold' }] };
});

const { offers, SHOP_CATEGORIES } = await import('./Shop');
const { galleryLooks } = await import('../premium/Collection');
const set = (...e: Entitlement[]) => new Set<Entitlement>(e);

describe('Prost Shop', () => {
  it('names every approved price category once (E8: no animated looks, no deck themes)', () => {
    expect(SHOP_CATEGORIES.map((c) => c.id).sort()).toEqual(
      ['avatar', 'background', 'board_theme', 'card_back', 'card_collection', 'frame', 'full_theme', 'pack_large', 'pack_small', 'pack_standard', 'table_theme'],
    );
  });

  it('shows only server items this app has a look for, with the server price', () => {
    const groups = offers({
      items: [
        { id: 'test-gold', category: 'card_back', price: 300 },
        { id: 'from-a-newer-app', category: 'frame', price: 250 },
      ],
      prices: {},
    });
    expect(groups.map((g) => g.id)).toEqual(['card_back']);
    expect(groups[0].offers).toMatchObject([{ id: 'test-gold', price: 300, look: { id: 'test-gold' } }]);
    expect(offers({ items: [], prices: {} })).toEqual([]);
  });

  it('keeps a shop look out of the gallery until it is bought, Premium or not', () => {
    const ids = (owned: Set<Entitlement>) => galleryLooks('card-back', owned).map((c) => c.id);
    expect(ids(set())).not.toContain('test-gold');
    expect(ids(set('premium'))).not.toContain('test-gold');
    expect(ids(set('premium'))).toContain('neon');
    expect(ids(set('shop_item:test-gold'))).toContain('test-gold');
  });
});
