import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({
  bought: [] as string[],
  buy: async (): Promise<void> => {},
  restore: async (): Promise<void> => {},
  offerings: { current: null, all: {} } as { current: unknown; all: Record<string, unknown> },
  active: {} as Record<string, object>,
}));
vi.mock('react-native-purchases', () => ({
  default: {
    configure: () => {},
    addCustomerInfoUpdateListener: () => {},
    getCustomerInfo: async () => ({ entitlements: { active: m.active }, managementURL: null }),
    getOfferings: async () => m.offerings,
    purchasePackage: (p: { product: { identifier: string } }) => (m.bought.push(p.product.identifier), m.buy()),
    restorePurchases: () => m.restore(),
    logIn: async () => {},
  },
}));
import { revenueCat } from './revenuecat';

const pack = (identifier: string, more = {}) => ({ product: { identifier, title: identifier, priceString: '1 €', subscriptionPeriod: null, ...more } });
const fail = (code: string) => async () => Promise.reject(Object.assign(new Error(), { code }));

describe('the store through RevenueCat', () => {
  beforeEach(() => {
    Object.assign(m, { bought: [], buy: async () => {}, restore: async () => {}, active: {} });
    m.offerings = { current: { availablePackages: [pack('premium', { subscriptionPeriod: 'P1M' }), pack('coins_500')] }, all: { coins: { availablePackages: [pack('coins_500')] } } };
  });

  it('offers Premium and the coin packages, each once, the coins marked', async () => {
    expect(await revenueCat('key', () => {}).products()).toEqual([
      { id: 'premium', title: 'premium', price: '1 €', period: 'P1M' },
      { id: 'coins_500', title: 'coins_500', price: '1 €', coins: true },
    ]);
    m.offerings = { current: null, all: {} };
    expect(await revenueCat('key', () => {}).products()).toBeNull();
  });

  it('buys only what it offered, and tells backing out, waiting for approval and failing apart', async () => {
    const store = revenueCat('key', () => {});
    expect(await store.buy('premium')).toBe('error');
    await store.products();
    expect(await store.buy('unknown')).toBe('error');
    expect(m.bought).toEqual([]);
    expect(await store.buy('premium')).toBe('ok');
    for (const [code, result] of [['1', 'cancelled'], ['20', 'pending'], ['10', 'error']]) {
      m.buy = fail(code);
      expect(await store.buy('premium'), code).toBe(result);
    }
  });

  it('restores, says when that failed, and names what is owned the way the page does', async () => {
    const store = revenueCat('key', () => {});
    expect(await store.restore()).toBe('restored');
    m.restore = fail('10');
    expect(await store.restore()).toBe('error');
    m.active = { premium: {}, 'season_pass__2027-1': {}, other: {} };
    expect(await store.entitlements()).toEqual(['premium', 'season_pass:2027-1']);
  });
});
