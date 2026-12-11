import { afterEach, describe, expect, it } from 'vitest';
import { FEATURES, gated, unlocked, type FeatureId } from './catalog';
import { isEntitlement } from './entitlements';
import { closePaywall, getPaywall } from './paywallStore';

afterEach(closePaywall);

describe('feature catalog', () => {
  it('describes every feature with a valid entitlement and copy', () => {
    for (const [id, f] of Object.entries(FEATURES)) {
      expect(isEntitlement(f.requires), id).toBe(true);
      expect(f.name.length, id).toBeGreaterThan(0);
      expect(f.description.length, id).toBeGreaterThan(0);
    }
  });

  it('locks Premium features for free users', () => {
    expect(unlocked('number-flip.survival', new Set())).toBe(false);
    expect(unlocked('number-flip.survival', new Set(['premium']))).toBe(true);
    expect(unlocked('number-flip.survival', new Set(['no_ads']))).toBe(false);
  });
});

describe('gated', () => {
  const id: FeatureId = 'number-flip.daily';

  it('opens the paywall for this feature instead of acting when locked', () => {
    let ran = false;
    gated(id, () => (ran = true), new Set())();
    expect(ran).toBe(false);
    expect(getPaywall()).toEqual({ open: true, feature: id });
  });

  it('acts when unlocked', () => {
    let ran = 0;
    gated(id, (n: number) => (ran = n), new Set(['premium']))(4);
    expect(ran).toBe(4);
    expect(getPaywall().open).toBe(false);
  });
});
