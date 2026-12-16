import Purchases, { type CustomerInfo, type PurchasesPackage } from 'react-native-purchases';
import { fromRevenueCat } from './entitlementIds';
import type { PurchaseResult, Purchases as Store, StoreProduct } from './purchases';

/*
 * Purchases through RevenueCat (App Store and Google Play). RevenueCat checks every receipt with
 * the store and keeps the customer's state, offline copy included; the server learns it from
 * RevenueCat's webhook (supabase/functions/revenuecat-webhook), never from this app.
 */

const owned = (info: CustomerInfo) => fromRevenueCat(Object.keys(info.entitlements.active));

/** RevenueCat's error codes (PURCHASES_ERROR_CODE): the user backed out, or the store still has to approve. */
const CANCELLED = '1';
const PENDING = '20';

export function revenueCat(apiKey: string, onChange: () => void): Store {
  Purchases.configure({ apiKey });
  Purchases.addCustomerInfoUpdateListener(() => onChange());
  // The packages last offered, to buy one by its product id.
  let offered: PurchasesPackage[] = [];

  return {
    entitlements: async () => owned(await Purchases.getCustomerInfo()),
    products: async () => {
      const offerings = await Purchases.getOfferings();
      // Premium and No Ads from the current offering; Dice Coin packages from the offering "coins"
      // (docs/PHASE5_ECONOMY.md 5.8). The page keeps them apart by product id.
      const coins = offerings.all.coins?.availablePackages ?? [];
      const coinIds = new Set(coins.map((p) => p.product.identifier));
      if (!offerings.current && !coins.length) return null;
      const seen = new Set<string>();
      offered = [...(offerings.current?.availablePackages ?? []), ...coins].filter((p) => !seen.has(p.product.identifier) && !!seen.add(p.product.identifier));
      return offered.map(
        ({ product }): StoreProduct => ({
          id: product.identifier,
          title: product.title,
          price: product.priceString,
          ...(product.subscriptionPeriod ? { period: product.subscriptionPeriod } : {}),
          ...(coinIds.has(product.identifier) ? { coins: true as const } : {}),
        }),
      );
    },
    buy: async (productId): Promise<PurchaseResult> => {
      const pkg = offered.find((p) => p.product.identifier === productId);
      if (!pkg) return 'error';
      try {
        await Purchases.purchasePackage(pkg);
        return 'ok';
      } catch (e) {
        const code = (e as { code?: unknown }).code;
        return code === CANCELLED ? 'cancelled' : code === PENDING ? 'pending' : 'error';
      }
    },
    restore: async () => {
      try {
        await Purchases.restorePurchases();
        return 'restored';
      } catch {
        return 'error';
      }
    },
    manageUrl: async () => (await Purchases.getCustomerInfo()).managementURL,
    identify: async (userId) => {
      await Purchases.logIn(userId);
    },
  };
}
