import { describe, expect, it } from 'vitest';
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
