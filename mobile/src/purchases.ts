/*
 * In-app purchases. The page asks for products, a purchase, a restore; the store (Apple or Google,
 * through a provider SDK) answers. Which provider is the owner's decision (docs/PREMIUM_BILLING_SETUP.md):
 * until one is set up, `purchases` is `notConfigured` and the app has no products and owns nothing.
 * Never log purchase tokens or the store's error details.
 */

export interface StoreProduct {
  id: string;
  /** What it unlocks: 'premium', 'no_ads', 'season_pass:<id>' or 'item:<id>'. */
  entitlement: string;
  title: string;
  /** The store's localized price. */
  price: string;
  /** ISO 8601 period for subscriptions. */
  period?: string;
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
  manageUrl(): string | null;
}

/** No provider yet: nothing for sale, nothing owned. */
export const notConfigured: Purchases = {
  entitlements: async () => [],
  products: async () => null,
  buy: async () => 'error',
  restore: async () => 'error',
  manageUrl: () => null,
};

export const purchases: Purchases = notConfigured;

/** Owning either means no ads. */
export const adFree = (active: readonly string[]) => active.includes('premium') || active.includes('no_ads');
