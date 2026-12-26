import { isNative, onNative, storeProducts, toNative, type PurchaseResult, type StoreProduct } from '../lib/native';
import { cloudFail, cloudUserId, signedIn } from '../net/cloud';
import { lastAnswer } from '../net/last';

/*
 * Dice Coin packages (docs/PHASE5_ECONOMY.md 5.8). The store sells them through the store app;
 * the server pays the coins once RevenueCat has the purchase (supabase/migrations/
 * 20261227000000_coin_purchases.sql). This side never says that something was bought or how many
 * coins it gave: it shows the server's amount beside the store's price and waits for the wallet.
 */

export interface Pack {
  product: string;
  coins: number;
  /** The store's localized price. */
  price: string;
}

/** The server's list: product and coins, each well-formed, else nothing. */
export function cleanPacks(raw: unknown): { product: string; coins: number }[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (p): p is { product: string; coins: number } =>
      !!p && typeof p === 'object' && typeof p.product === 'string' && Number.isInteger(p.coins) && p.coins > 0,
  );
}

/** Packages both the server pays and the store sells now, smallest first. */
export const packsFor = (server: { product: string; coins: number }[], store: StoreProduct[] | null | undefined): Pack[] =>
  server
    .flatMap((s) => {
      const sold = store?.find((p) => p.id === s.product && p.coins);
      return sold ? [{ product: s.product, coins: s.coins, price: sold.price }] : [];
    })
    .sort((a, b) => a.coins - b.coins);

/** The store's products, asked for when not known yet (null: it could not be reached, or sells nothing). */
function products(): Promise<StoreProduct[] | null> {
  if (storeProducts) return Promise.resolve(storeProducts);
  return new Promise((resolve) => {
    const stop = onNative((msg) => {
      if (msg.type !== 'products') return;
      stop();
      resolve(storeProducts ?? null);
    });
    toNative({ type: 'products' });
  });
}

/** What can be bought here: only in the store app, only what the server and the store both have. */
export const lastPacks = lastAnswer<Pack[]>();
export async function fetchPacks(): Promise<Pack[]> {
  if (!isNative) return [];
  const { data, error } = await (await signedIn()).rpc('coin_packages');
  if (error) cloudFail(error);
  const server = cleanPacks(data);
  if (!server.length) return [];
  return lastPacks.set(packsFor(server, await products()));
}

/** Buys one package as the signed-in user; resolves with the store's answer. */
export async function buyPack(product: string): Promise<PurchaseResult> {
  const user = await cloudUserId();
  // The store app buys under this backend id, so RevenueCat and then the server place the purchase.
  if (user) toNative({ type: 'identity', userId: user });
  return new Promise((resolve) => {
    const stop = onNative((msg) => {
      if (msg.type !== 'purchase' || msg.product !== product) return;
      stop();
      resolve(msg.result);
    });
    toNative({ type: 'buy', product });
  });
}
