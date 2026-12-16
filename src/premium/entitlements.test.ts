import { describe, expect, it } from 'vitest';
import { grants, isEntitlement, type Entitlement } from './entitlements';

const set = (...e: Entitlement[]) => new Set<Entitlement>(e);

describe('grants', () => {
  it('gives nothing to a free user', () => {
    expect(grants(set(), 'premium')).toBe(false);
    expect(grants(set(), 'no_ads')).toBe(false);
  });

  it('lets Premium cover No Ads, every season pass and items included in Premium', () => {
    expect(grants(set('premium'), 'no_ads')).toBe(true);
    expect(grants(set('premium'), 'season_pass:s1')).toBe(true);
    expect(grants(set('premium'), 'item:quiz-movies')).toBe(true);
  });

  it('keeps items sold only on their own out of Premium', () => {
    expect(grants(set('premium'), 'item:collab-pack', ['item:collab-pack'])).toBe(false);
    expect(grants(set('premium', 'item:collab-pack'), 'item:collab-pack', ['item:collab-pack'])).toBe(true);
  });

  it('gives standalone No Ads nothing else', () => {
    expect(grants(set('no_ads'), 'no_ads')).toBe(true);
    expect(grants(set('no_ads'), 'premium')).toBe(false);
    expect(grants(set('no_ads'), 'item:quiz-movies')).toBe(false);
  });

  it('gives a season pass only its own season', () => {
    expect(grants(set('season_pass:s1'), 'season_pass:s1')).toBe(true);
    expect(grants(set('season_pass:s1'), 'season_pass:s2')).toBe(false);
    expect(grants(set('season_pass:s1'), 'premium')).toBe(false);
  });

  it('gives a bought item only that item', () => {
    expect(grants(set('item:quiz-movies'), 'item:quiz-movies')).toBe(true);
    expect(grants(set('item:quiz-movies'), 'item:quiz-music')).toBe(false);
  });
});

describe('isEntitlement', () => {
  it('accepts the known shapes only', () => {
    expect(isEntitlement('premium')).toBe(true);
    expect(isEntitlement('no_ads')).toBe(true);
    expect(isEntitlement('season_pass:2027-1')).toBe(true);
    expect(isEntitlement('item:quiz-movies')).toBe(true);
    expect(isEntitlement('admin')).toBe(false);
    expect(isEntitlement(1)).toBe(false);
    expect(isEntitlement('item:')).toBe(false);
    expect(isEntitlement('item:<script>')).toBe(false);
    expect(isEntitlement('season_item:s1:gold')).toBe(true);
    expect(isEntitlement('season_item:s1')).toBe(false);
    expect(isEntitlement('season_item::gold')).toBe(false);
  });

  it('never covers a season item with Premium', () => {
    expect(grants(set('premium'), 'season_item:s1:gold')).toBe(false);
    expect(grants(set('premium', 'season_pass:s1'), 'season_item:s1:gold')).toBe(false);
    expect(grants(set('season_item:s1:gold'), 'season_item:s1:gold')).toBe(true);
  });
});

describe('shop items', () => {
  it('accepts shop_item:<id> only', () => {
    expect(isEntitlement('shop_item:frame-gold')).toBe(true);
    expect(isEntitlement('shop_item:')).toBe(false);
    expect(isEntitlement('shop_item:<b>')).toBe(false);
  });

  it('never covers a shop look with Premium or another item', () => {
    expect(grants(set('premium'), 'shop_item:frame-gold')).toBe(false);
    expect(grants(set('item:frame-gold'), 'shop_item:frame-gold')).toBe(false);
    expect(grants(set('shop_item:frame-gold'), 'shop_item:frame-gold')).toBe(true);
    expect(grants(set('shop_item:frame-gold'), 'shop_item:frame-red')).toBe(false);
  });
});
