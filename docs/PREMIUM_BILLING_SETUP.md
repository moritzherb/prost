# Premium billing setup

No secrets belong in this file or anywhere in the repo.

## Current state

- The page and the native bridge are complete for products, purchase, restore, manage and entitlements (`src/lib/native.ts`, `mobile/src/bridge.ts`).
- `mobile/src/purchases.ts` defines the `Purchases` interface. The only implementation is `notConfigured`: no products, nothing owned. The store app therefore shows "Not available yet" and never a price.
- Ads: `mobile/App.tsx` hides the banner and skips interstitials whenever the provider reports `premium` or `no_ads`.
- The browser/PWA sells nothing. It says Premium is bought in the app.

## Entitlement ids (stable, used by the app)

| Entitlement | Unlocks |
|---|---|
| `premium` | Subscription: No Ads, every catalog feature, every season's Premium track while active, every `item:*` except those in `SOLD_SEPARATELY` (`src/premium/entitlements.ts`) |
| `no_ads` | Standalone No Ads, one-time purchase. Nothing else. |
| `season_pass:<seasonId>` | That season's Premium track |
| `item:<packId>` | One pack (quiz pack, design pack, avatar pack, …) |

Ids must match `^(premium|no_ads|(season_pass|item):[a-z0-9][a-z0-9._-]{0,63})$`. Anything else from the native side is ignored.

Store product ids (App Store / Play) are **not** used by the web app. The provider maps each store product to one entitlement. Prices, periods, trials and offers come from the store only.

## Owner decision needed: provider

| Option | Cost | Work |
|---|---|---|
| RevenueCat (`react-native-purchases`, Expo config plugin) | Free up to a monthly revenue threshold, then a share of revenue. Check current pricing on revenuecat.com before agreeing. | Small: entitlements, restore, receipts and webhooks are handled by RevenueCat |
| `expo-iap` / `react-native-iap` direct | No fee | Large: own receipt validation server (Edge Function) with Apple and Google API credentials |

Nothing is installed until the owner chooses.

## Manual steps once chosen (RevenueCat path)

1. **App Store Connect:**
   - Create a subscription group "prost! Premium" and add its subscription(s).
   - Add non-consumables: No Ads, season passes and packs.
   - Agree to the Paid Apps agreement and fill in tax and banking.
2. **Google Play Console:**
   - Create the same subscription with its base plan(s) and one-time products.
   - Set up a merchant account.
3. **RevenueCat project:**
   - Add both apps.
   - Create entitlements with exactly the ids above, and attach products.
   - Create an offering, which becomes the paywall's product list.
4. **EAS:** set the public SDK keys as `EXPO_PUBLIC_REVENUECAT_IOS_KEY` / `EXPO_PUBLIC_REVENUECAT_ANDROID_KEY`. These are public SDK keys, safe in the app. Never use the secret API key.
5. **Webhook (server-side entitlement, Phase 2):**
   - Create a RevenueCat webhook to a Supabase Edge Function.
   - Its auth header secret lives only in the Edge Function's secrets.
6. **Testing:** use sandbox testers (App Store) and license testers (Play).
   - Check buy, cancel, pending ("Ask to Buy" or a slow card), restore on a second device, and expiry. Sandbox subscriptions renew within minutes.
   - The Manage subscription button opens the store's management page.

## Development

`setDevEntitlements` and the "DEV: simulate Premium" button in the paywall exist only in `vite` dev builds. `import.meta.env.DEV` is false in production. The function throws (tested), and the button is not in `dist/` (checked by grepping the build).
