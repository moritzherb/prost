import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanPacks, packsFor } from './packs';

const server = [
  { product: 'dice_coins_4000', coins: 4000 },
  { product: 'dice_coins_500', coins: 500 },
  { product: 'dice_coins_10000', coins: 10000 },
];

describe('coin packages', () => {
  it('reads only well-formed server rows', () => {
    expect(cleanPacks([{ product: 'dice_coins_500', coins: 500 }, { product: 'x', coins: 0 }, { product: 1, coins: 5 }, null])).toEqual([{ product: 'dice_coins_500', coins: 500 }]);
    expect(cleanPacks(null)).toEqual([]);
  });

  it('offers what the server pays and the store sells as a coin package, with the store price', () => {
    const store = [
      { id: 'dice_coins_500', title: '500', price: '0,99 €', coins: true as const },
      { id: 'dice_coins_4000', title: '4000', price: '5,99 €', coins: true as const },
      // Sold by the store, but not flagged as a coin package (a Premium offering): never here.
      { id: 'dice_coins_10000', title: '10000', price: '12,99 €' },
      { id: 'premium_monthly', title: 'Premium', price: '5,99 €', period: 'P1M' },
    ];
    expect(packsFor(server, store)).toEqual([
      { product: 'dice_coins_500', coins: 500, price: '0,99 €' },
      { product: 'dice_coins_4000', coins: 4000, price: '5,99 €' },
    ]);
    expect(packsFor(server, null)).toEqual([]);
  });
});

describe('coin packages in the store app', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('are asked for again after the store could not be reached: the Wallet had none until the next start of the app', async () => {
    vi.resetModules();
    const listen = { addEventListener: () => {}, removeEventListener: () => {} };
    let online = false;
    const sold = [{ id: 'dice_coins_500', title: '500', price: '0,99 €', coins: true }];
    vi.stubGlobal('window', {
      __PROST_NATIVE__: { platform: 'ios', version: '1.0.0', storeSafe: true },
      location: { hash: '#/hub/coins' },
      ReactNativeWebView: {
        postMessage: (m: string) => {
          if (JSON.parse(m).type === 'products') queueMicrotask(() => window.__prostNative!({ type: 'products', items: online ? sold : null } as never));
        },
      },
      ...listen,
    });
    vi.stubGlobal('document', { documentElement: { classList: { add: () => {} } }, ...listen });
    vi.doMock('../net/cloud', () => ({ keptUser: () => null, signedIn: async () => ({ rpc: async () => ({ data: server, error: null }) }) }));
    const { fetchPacks } = await import('./packs');
    expect(await fetchPacks()).toEqual([]);
    online = true;
    expect(await fetchPacks()).toEqual([{ product: 'dice_coins_500', coins: 500, price: '0,99 €' }]);
  });
});
