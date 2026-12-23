import { describe, expect, it } from 'vitest';
import { activeRows, authorized, MAX_PURCHASE_ROWS, purchaseRows, refundsOf, userIdsOf } from './revenuecat';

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

describe('purchaseRows', () => {
  it('passes every one-time purchase with the store transaction id, and nothing else', () => {
    const body = {
      subscriber: {
        entitlements: {},
        non_subscriptions: {
          dice_coins_500: [
            { id: 'rc1', store_transaction_id: '2000000123', store: 'app_store', is_sandbox: false, purchase_date: '2027-01-02T03:04:05Z' },
            { id: 'rc2', store_transaction_id: 'GPA.1234-5678', store: 'play_store', is_sandbox: true, purchase_date: 'not a date' },
            { id: 'rc3', store: 'app_store' },
            { id: 'rc5', store_transaction_id: 'GPA.9', store: 'play_store' },
            { id: 'rc4', store_transaction_id: "x'; drop table" },
          ],
          'Bad Product': [{ store_transaction_id: '1' }],
          dice_coins_1500: 'not a list',
        },
      },
    };
    expect(purchaseRows(body)).toEqual([
      { product: 'dice_coins_500', transaction: '2000000123', store: 'app_store', sandbox: false, purchased_at: '2027-01-02T03:04:05.000Z' },
      { product: 'dice_coins_500', transaction: 'GPA.1234-5678', store: 'play_store', sandbox: true, purchased_at: null },
      // No is_sandbox: passed as unknown, and the server skips it instead of paying production coins.
      { product: 'dice_coins_500', transaction: 'GPA.9', store: 'play_store', sandbox: null, purchased_at: null },
    ]);
  });

  it('gives nothing for a missing or malformed list, and at most the server limit', () => {
    expect(purchaseRows({ subscriber: { entitlements: {} } })).toEqual([]);
    expect(purchaseRows({ subscriber: { non_subscriptions: [] } })).toEqual([]);
    expect(purchaseRows(null)).toEqual([]);
    const many = Array.from({ length: MAX_PURCHASE_ROWS + 5 }, (_, i) => ({ store_transaction_id: `t${i}` }));
    expect(purchaseRows({ subscriber: { non_subscriptions: { dice_coins_500: many } } })).toHaveLength(MAX_PURCHASE_ROWS);
  });
});

describe('refundsOf', () => {
  it('takes the transaction ids and reason of a CANCELLATION event only', () => {
    expect(refundsOf({ event: { type: 'CANCELLATION', transaction_id: 'GPA.1', original_transaction_id: 'GPA.1', cancel_reason: 'CUSTOMER_SUPPORT' } })).toEqual({ transactions: ['GPA.1'], reason: 'CUSTOMER_SUPPORT' });
    expect(refundsOf({ event: { type: 'CANCELLATION', transaction_id: '2000001', original_transaction_id: '2000000', cancel_reason: 'lower' } })).toEqual({ transactions: ['2000001', '2000000'], reason: null });
    expect(refundsOf({ event: { type: 'NON_RENEWING_PURCHASE', transaction_id: 'GPA.1' } })).toEqual({ transactions: [], reason: null });
    expect(refundsOf({ event: { type: 'CANCELLATION', transaction_id: "x'; drop" } })).toEqual({ transactions: [], reason: null });
    expect(refundsOf(null)).toEqual({ transactions: [], reason: null });
  });
});
