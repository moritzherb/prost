import { Platform } from 'react-native';

/*
 * In-app purchases. The page asks for products, a purchase, a restore; the store (Apple or Google,
 * through a provider SDK) answers. RevenueCat (src/revenuecat.ts) once its key is set (docs/PREMIUM_BILLING_SETUP.md);
 * without a key `notConfigured`: no products, nothing owned. Never a pretend purchase.
 * Never log purchase tokens or the store's error details.
 */

export interface StoreProduct {
  id: string;
  title: string;
  /** The store's localized price. */
  price: string;
  /** ISO 8601 period for subscriptions. */
  period?: string;
  /** A Dice Coin package (from the offering "coins"), not part of Premium. */
  coins?: true;
}

export type PurchaseResult = 'ok' | 'cancelled' | 'pending' | 'error' | 'restored';

export interface Purchases {
  /** What this user owns now (the provider keeps the offline copy). */
  entitlements(): Promise<string[]>;
  /** null: nothing configured, or the store can't be reached. */
  products(): Promise<StoreProduct[] | null>;
  buy(productId: string): Promise<PurchaseResult>;
  /** 'restored' or 'error'; then ask entitlements() again. */
  restore(): Promise<PurchaseResult>;
  /** Where the store manages subscriptions, if anywhere. */
  manageUrl(): Promise<string | null>;
  /** Buy as this backend user (a UUID), so the server's webhook can match purchases to them. */
  identify(userId: string): Promise<void>;
}

/** No provider yet: nothing for sale, nothing owned. */
export const notConfigured: Purchases = {
  entitlements: async () => [],
  products: async () => null,
  buy: async () => 'error',
  restore: async () => 'error',
  manageUrl: async () => null,
  identify: async () => {},
};

/** RevenueCat's public SDK key for this platform (EAS environment variables, see docs/PREMIUM_BILLING_SETUP.md). */
export const revenueCatKey = Platform.select({ ios: process.env.EXPO_PUBLIC_REVENUECAT_IOS_KEY, android: process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_KEY, default: undefined }) || null;

export const isUserId = (id: unknown): id is string => typeof id === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);

/** Owning either means no ads. */
export const adFree = (active: readonly string[]) => active.includes('premium') || active.includes('no_ads');
