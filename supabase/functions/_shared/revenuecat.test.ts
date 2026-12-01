import { describe, expect, it } from 'vitest';
import { activeRows, authorized, userIdsOf } from './revenuecat';

const ALICE = '11111111-1111-4111-8111-111111111111';
const BOB = '22222222-2222-4222-8222-222222222222';

describe('authorized', () => {
  it('accepts only the exact configured header', () => {
    expect(authorized('Bearer s3cret', 'Bearer s3cret')).toBe(true);
    expect(authorized('Bearer s3cre', 'Bearer s3cret')).toBe(false);
    expect(authorized(null, 'Bearer s3cret')).toBe(false);
    expect(authorized('', '')).toBe(false);
    expect(authorized('x', '')).toBe(false);
  });
});

describe('userIdsOf', () => {
  it('finds the backend users among every id the event names, never anonymous ones', () => {
    expect(userIdsOf({ event: { app_user_id: '$RCAnonymousID:abc', aliases: [ALICE, '$RCAnonymousID:abc'] } })).toEqual([ALICE]);
    expect(userIdsOf({ event: { type: 'TRANSFER', transferred_from: [ALICE], transferred_to: [BOB] } })).toEqual([ALICE, BOB]);
    expect(userIdsOf({ event: { app_user_id: ALICE, original_app_user_id: ALICE } })).toEqual([ALICE]);
    expect(userIdsOf({})).toEqual([]);
    expect(userIdsOf(null)).toEqual([]);
  });
});

describe('activeRows', () => {
  it('keeps what still runs, grace period included, with the app’s ids', () => {
    const now = new Date('2027-01-10T00:00:00Z');
    const subscriber = {
      subscriber: {
        entitlements: {
          premium: { expires_date: '2027-02-01T00:00:00Z', grace_period_expires_date: null },
          no_ads: { expires_date: null },
          season_pass__s1: { expires_date: '2027-01-01T00:00:00Z', grace_period_expires_date: '2027-01-15T00:00:00Z' },
          item__old: { expires_date: '2027-01-01T00:00:00Z' },
          'bad id': { expires_date: null },
        },
      },
    };
    expect(activeRows(subscriber, now)).toEqual([
      { id: 'premium', expires_at: '2027-02-01T00:00:00.000Z' },
      { id: 'no_ads', expires_at: null },
      { id: 'season_pass:s1', expires_at: '2027-01-15T00:00:00.000Z' },
    ]);
  });

  it('gives nothing for a malformed answer', () => {
    expect(activeRows({}, new Date())).toEqual([]);
    expect(activeRows({ subscriber: { entitlements: [] } }, new Date())).toEqual([]);
  });
});
