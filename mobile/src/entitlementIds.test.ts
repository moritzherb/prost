import { describe, expect, it } from 'vitest';
import { fromRevenueCat } from './entitlementIds';

describe('fromRevenueCat', () => {
  it('maps RevenueCat entitlement identifiers to the app’s ids and drops the rest', () => {
    expect(fromRevenueCat(['premium', 'no_ads', 'season_pass__s1', 'item__quiz-movies', 'junk id', 'item__', 'admin'])).toEqual([
      'premium',
      'no_ads',
      'season_pass:s1',
      'item:quiz-movies',
    ]);
  });
});
