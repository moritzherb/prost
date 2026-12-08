import { afterEach, describe, expect, it } from 'vitest';
import { applyNative, getEntitlements, has, setDevEntitlements, setRewards } from './store';

afterEach(() => {
  applyNative({ active: [] });
  setRewards([]);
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

  it('adds season rewards to what was bought, and keeps them when purchases change', () => {
    setRewards([{ item: 'gold' }, { item: 'Bad Id!' }, null, 'gold']);
    expect([...getEntitlements()]).toEqual(['item:gold']);
    applyNative({ active: ['no_ads'] });
    expect([...getEntitlements()].sort()).toEqual(['item:gold', 'no_ads']);
    setRewards(null);
    expect([...getEntitlements()]).toEqual(['no_ads']);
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
