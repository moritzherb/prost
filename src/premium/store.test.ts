import { afterEach, describe, expect, it } from 'vitest';
import { applyNative, getEntitlements, has, setDevEntitlements, setRewards, setShopItems } from './store';

afterEach(() => {
  applyNative({ active: [] });
  setRewards([]);
  setShopItems([]);
});

describe('entitlement store', () => {
  it('starts free', () => {
    expect(getEntitlements().size).toBe(0);
    expect(has('premium')).toBe(false);
  });

  it('keeps only valid ids from the app', () => {
    applyNative({ active: ['premium', 'bogus', 3, 'item:quiz-movies'] });
    expect([...getEntitlements()].sort()).toEqual(['item:quiz-movies', 'premium']);
  });

  it('adds season rewards as season items, and keeps them when purchases change', () => {
    setRewards([{ season: 's1', item: 'gold' }, { item: 'gold' }, { season: 's1', item: 'Bad Id!' }, null, 'gold']);
    expect([...getEntitlements()]).toEqual(['season_item:s1:gold']);
    applyNative({ active: ['no_ads'] });
    expect([...getEntitlements()].sort()).toEqual(['no_ads', 'season_item:s1:gold']);
    setRewards(null);
    expect([...getEntitlements()]).toEqual(['no_ads']);
  });

  it('never makes a season reward an item: or takes one from the store app', () => {
    applyNative({ active: ['premium', 'season_item:s1:gold'] });
    expect([...getEntitlements()]).toEqual(['premium']);
    // Premium owns every item:, but no season item.
    expect(has('item:gold')).toBe(true);
    expect(has('season_item:s1:gold')).toBe(false);
    setRewards([{ season: 's1', item: 'gold' }]);
    expect(has('season_item:s1:gold')).toBe(true);
    expect(has('season_item:s2:gold')).toBe(false);
  });

  it('owns shop items only from the server list, never from the store app', () => {
    applyNative({ active: ['premium', 'shop_item:frame-gold'] });
    expect(has('shop_item:frame-gold')).toBe(false);
    setShopItems(['frame-gold', 'Bad Id!', 7, null]);
    expect(has('shop_item:frame-gold')).toBe(true);
    expect([...getEntitlements()].sort()).toEqual(['premium', 'shop_item:frame-gold']);
    applyNative({ active: [] });
    expect([...getEntitlements()]).toEqual(['shop_item:frame-gold']);
    setShopItems('frame-gold');
    expect(getEntitlements().size).toBe(0);
  });

  it('ignores a message that is not a list', () => {
    applyNative({ active: 'premium' });
    expect(getEntitlements().size).toBe(0);
    applyNative(null);
    expect(getEntitlements().size).toBe(0);
  });

  it('replaces the set: an expired subscription locks again', () => {
    applyNative({ active: ['premium'] });
    applyNative({ active: ['no_ads'] });
    expect(has('premium')).toBe(false);
    expect(has('no_ads')).toBe(true);
  });

  it('never reads localStorage', () => {
    const stored = new Map([['prost:premium', 'true'], ['prost:entitlements', '["premium"]']]);
    (globalThis as { localStorage?: unknown }).localStorage = { getItem: (k: string) => stored.get(k) ?? null };
    expect(has('premium')).toBe(false);
    delete (globalThis as { localStorage?: unknown }).localStorage;
  });

  it('allows the simulator only in development', () => {
    expect(() => setDevEntitlements(['premium'], false)).toThrow('dev only');
    expect(has('premium')).toBe(false);
    setDevEntitlements(['premium'], true);
    expect(has('premium')).toBe(true);
  });
});
