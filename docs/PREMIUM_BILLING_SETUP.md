# Premium billing setup (RevenueCat)

The owner authorized RevenueCat on 2026-12-01. No secrets belong in this file or anywhere in the repo.
**Check RevenueCat's current pricing and fees before launch.** They could not be checked from the build environment, because its network can't reach revenuecat.com.

## How it fits together

1. **Purchase.** The store app uses `react-native-purchases`, pinned to `11.0.3` (`mobile/src/revenuecat.ts`). It shows the current offering's packages and buys or restores through Apple and Google. It reports `entitlements` to the page.
2. **Who.** When the paywall opens, the page signs in to Supabase anonymously, as backups do, and sends its user id. The app calls `Purchases.logIn(userId)`, so RevenueCat's `app_user_id` equals `auth.uid()`.
   - Buy and Restore wait until that `logIn` has finished.
   - A purchase made before it (offline, for example) sits under an anonymous RevenueCat id. `logIn` moves it to the user but sends no webhook. So after every `logIn`, purchase and restore, the page calls the Edge Function `sync-entitlements`, which re-reads RevenueCat for the signed-in caller (`src/premium/serverSync.ts`). At every app start, the page links again for anyone who owns something.
   - Keep user ids private. Anyone who knows one could `logIn` as that user in RevenueCat.
3. **Server.** RevenueCat calls `supabase/functions/revenuecat-webhook`. The function:
   - checks the Authorization value;
   - reads each named user's current state from `GET https://api.revenuecat.com/v1/subscribers/{id}`;
   - replaces their rows in `public.entitlements` through `public.set_entitlements`.
   Server rules that need Premium (for example `share_content`) check that table, never the phone.
4. **App UI.** The page shows locks and features from the app's report. That report is display only. Ads are off for `premium` or `no_ads`.

## Identity lifecycle (reviewed in batch 9)

- **Who a buyer is.** The Supabase anonymous user id: a random UUID v4 with no e-mail or name. It is created with the first game, or earlier if something else needs the backend, for example the paywall. The session lives in `prost:cloud-auth`.
  - The store app mirrors it like any other storage key, so it survives restarts.
  - It is deleted with the app.
  - It is never in a backup (`collectBackup` skips it).
  - It is never shown and never sent to rooms. The friend code and room ids use a separate per-phone `clientId`.
- **Login.** When the paywall opens, and at start for anyone who owns something, the page sends `identity { userId }`. The store app calls `Purchases.logIn(userId)`. Buy and Restore wait for that `logIn`.
  - A purchase made before it sits under RevenueCat's anonymous id. `logIn` moves it to the user, and the page then asks `sync-entitlements` to re-read RevenueCat. That sync runs only after a purchase, a restore, or the first link of a session for someone who owns something; the `logIn` when the paywall opens asks the server nothing, so opening the paywall never uses up the rate limit.
- **Logout.** There is none. The app has no accounts to leave, and nothing calls `Purchases.logOut`. "Delete my data on the server" deletes backups, shares and reports. It keeps the id and the entitlements, so purchases are not lost.
- **Restore on a new phone, or after a reinstall.** The new install has a new anonymous id. Restore asks the store. RevenueCat then moves the purchase from the old app user id to the new one and sends a `TRANSFER` event. The webhook re-reads **both** ids (`transferred_from` and `transferred_to`), so the old id loses the rows and the new one gains them.
  - **Owner:** keep RevenueCat's "Restore behavior" set to transferring purchases to the new App User ID. That is the default; check it in the project settings.
- **Trust.**
  - The page-to-app `identity` message is not signed (`shortcut:` comment in `mobile/App.tsx`). The WebView loads only the bundled page. Any other navigation opens outside the app (`onShouldStart`), so only the app's own code can send it.
  - RevenueCat's public SDK keys let any client `logIn` as any app user id; that is by design. Keeping the ids secret is the protection, and these ids are unguessable and never displayed.
  - The server never trusts the phone. Entitlements are always re-read from RevenueCat with the secret key.
  - **Upgrade path:** if a user id could ever be shown or sent to other phones, pass a server-signed token to the store app instead.
- **Manage subscription.** The page shows the button only when the store app reports a destination (`manage { available }`, `mobile/src/manage.ts`):
  - RevenueCat's `managementURL`;
  - else, for a `premium` subscriber, `https://apps.apple.com/account/subscriptions` on iOS, or the Play subscriptions page for the app's package on Android.
- **Restore messages.**
  - A failed restore says to check the connection and the store account used to buy.
  - A restore that finds nothing says so, and how to restore a purchase made with another account.
  - The store app sends what is owned before the result, so the page can tell the two apart.

## Entitlements

| App id | RevenueCat entitlement identifier | Unlocks |
|---|---|---|
| `premium` | `premium` | Subscription: No Ads, all Premium features, every season's Premium track while active, every pack except `SOLD_SEPARATELY` ones |
| `no_ads` | `no_ads` | Standalone No Ads (one-time) |
| `season_pass:<id>` | `season_pass__<id>` | One season's Premium track |
| `item:<id>` | `item__<id>` | One pack (quiz pack, design pack, …) |

The identifiers use a double underscore because whether RevenueCat accepts `:` could not be confirmed. Both the app (`mobile/src/entitlementIds.ts`) and the webhook (`supabase/functions/_shared/revenuecat.ts`) map the first `__` to `:`. `<id>` must be lowercase letters, digits, `.`, `_` or `-`.

## Owner steps

1. **App Store Connect:**
   - Sign the Paid Apps agreement and fill in tax and banking.
   - Create a subscription group "prost Premium" with two subscriptions, one a month and one a year. The prices of Premium and No Ads are in `docs/PHASE5_ECONOMY.md` ("Season model A"); the app shows whatever the store says.
   - Create non-consumables for No Ads, each season pass and each pack.
   - Dice Coin packages (Phase 5, `docs/PHASE5_ECONOMY.md` 5.8): four **consumables** `dice_coins_500` (EUR 0.99), `dice_coins_1500` (2.99), `dice_coins_4000` (5.99) and `dice_coins_10000` (12.99) (owner decision E12, `docs/PHASE5_ECONOMY.md` "Corrections"). If they ever change, change the rows in `private.coin_packages` too. They grant no entitlement: no Premium, no No Ads.
   - Enable the In-App Purchase capability, which is on by default for new App IDs.
2. **Google Play Console:**
   - Create a merchant account.
   - Create the subscription with a monthly and a yearly base plan, and the one-time products, the four Dice Coin packages included (consumable).
   - Link a Google Cloud service account to RevenueCat, following RevenueCat's guide.
3. **RevenueCat:**
   - Create the project and add the iOS and Android apps.
   - Create the entitlements with the identifiers in the table above, and attach the products.
   - Create a **current** offering. Its packages become the paywall's list, in that order.
   - Create a second offering with the identifier **`coins`** holding the four coin packages, attached to no entitlement. The store app marks its products as coin packages; the Premium sheet leaves them out and the Store's wallet sells them. Do not put coin packages in the current offering.
4. **EAS environment variables** (public SDK keys; never the secret key):
   - `EXPO_PUBLIC_REVENUECAT_IOS_KEY`
   - `EXPO_PUBLIC_REVENUECAT_ANDROID_KEY`
   Without them, the app sells nothing and says "Not available yet".
5. **Supabase:**
   - Apply all migrations first (`docs/PRODUCTION_MIGRATION_PLAN.md`; needs your go-ahead). The rate-limit migration `20261203000000_sync_rate_limit.sql` must be in place **before** `sync-entitlements` is deployed: without `claim_entitlement_sync`, the function refuses every call with 503.
   - Set the secrets:
     ```bash
     supabase secrets set REVENUECAT_WEBHOOK_AUTH='Bearer <long random value>' REVENUECAT_SECRET_API_KEY='<RevenueCat secret API key (v1)>'
     ```
   - Deploy the webhook. RevenueCat sends no Supabase token, so JWT checks must be off; the function checks its own Authorization value instead.
     ```bash
     supabase functions deploy revenuecat-webhook --no-verify-jwt
     ```
   - Both functions also pay bought Dice Coins (`public.coin_purchases_record`, migration `20261227000000_coin_purchases.sql`, which must be applied before they are deployed with this code: they pass every one-time purchase on, No Ads and packs included, and without the function each such sync answers 500 after storing the entitlements).
   - With `20261228000000_economy_corrections.sql` applied, the webhook also handles refunds of coin packages (E14): on a `CANCELLATION` event it re-reads the user from RevenueCat and, once RevenueCat no longer lists the transaction, calls `public.coin_refund_record`. The database records each refund once, takes back only the coins still left from that purchase (never earned coins, never other purchases, never below zero) and marks the rest `review`. Deploy the functions only after that migration.
   - Sandbox purchases (TestFlight, Apple Sandbox testers, Google license testers) are recorded but pay **no coins** in this database (E15): `private.purchase_settings.credit_sandbox` stays `false` in production. Only RevenueCat's server answer (`is_sandbox`) decides; a purchase without that flag is skipped. To test coin packages end to end, use a separate Supabase staging project with its own RevenueCat project or sandbox app configuration, and there only run `update private.purchase_settings set environment = 'staging', credit_sandbox = true;`. With `20270101000000_owner_decisions.sql` the database refuses `credit_sandbox = true` while `environment` is `'production'` (constraint `purchase_settings_no_sandbox_in_production`), so a production project cannot pay sandbox coins even by mistake. The client never sends the environment; only the server setting and RevenueCat's `is_sandbox` count. The staging project exists and has this setting (`docs/STAGING_SETUP.md`); its RevenueCat project, keys and webhook are owner steps and have not been set up or tested yet.
   - Deploy `sync-entitlements` with JWT checks **on** (the default). It syncs only the signed-in caller, whose id comes from the verified token.
     ```bash
     supabase functions deploy sync-entitlements
     ```
   - Shared code lives in `supabase/functions/_shared/` and is bundled with each function.
6. **RevenueCat webhook:**
   - URL: `https://<project-ref>.supabase.co/functions/v1/revenuecat-webhook`.
   - Authorization header: exactly the `REVENUECAT_WEBHOOK_AUTH` value.
   - Send a test event. The function answers 200 with "nothing to sync", because a test user isn't a Supabase id.
7. **Testing:**
   - Use Sandbox testers (Apple) and license testers (Google).
   - Check that buy, cancel, pending ("Ask to Buy"), restore on a second device, expiry (sandbox renewals take minutes), refund and Manage subscription all work.
   - After each, check the user's rows: `select * from public.entitlements where user_id = '<id>'`.
   - Coin packages (in the test project with `credit_sandbox`): a purchase pays once (`select * from private.coin_purchases where owner = '<id>'`), a restore on a second account pays nothing, a refund shows in `private.coin_refunds`. In production, the same sandbox purchase must show `credited_at` null and no coins.
   - Refunds to review (read only): `select transaction, owner, coins, taken, coins - taken as open, reason, recorded_at from private.coin_refunds where status = 'review' and reviewed_at is null order by recorded_at;`
   - Admin review (with `20270101000000_owner_decisions.sql`): add reviewers once with `insert into private.admins (user_id) values ('<auth user id>');`. An admin then calls `select * from public.admin_economy_reviews(true);` for open cases (refunds whose coins were already spent, and merges where a duplicate challenge reward was already spent). Each row shows the original purchase, the bought coins, the refunded amount, the bought coins still left, the spending since, the reason, the status, the decision and its time. `select public.admin_review_resolve('refund', '<transaction>', '<decision>');` (or `'merge'` with the review id) records a decision once and answers `resolved`, `already_reviewed` or `unknown`; it never moves coins, never bans and never deletes history. Everyone else gets an error.
   - Refunds are decided by Apple and Google under their own policies; the app promises none.

## Facts to check against RevenueCat's docs before launch

These are taken from the SDK's own TypeScript types. Facts marked † are from memory, because the docs host was unreachable.

- SDK: `configure({ apiKey })`, `logIn`, `getCustomerInfo().entitlements.active`, `getOfferings().current.availablePackages[].product.{identifier,title,priceString,subscriptionPeriod}`, `purchasePackage`, `restorePurchases`, `addCustomerInfoUpdateListener`, `CustomerInfo.managementURL`, error codes `"1"` (cancelled) and `"20"` (payment pending). These come from the types.
- † The webhook sends the configured Authorization header value verbatim, and retries on non-2xx responses.
- † Event fields: `event.app_user_id`, `original_app_user_id`, `aliases`, and `transferred_from` / `transferred_to` on TRANSFER.
- † REST v1 `GET /v1/subscribers/{app_user_id}` with `Authorization: Bearer <secret key>` returns `subscriber.entitlements.<id>.expires_date`, which is null for lifetime purchases, and `grace_period_expires_date`.
- † REST v1 lists one-time purchases under `subscriber.non_subscriptions.<product id>[]` with `store_transaction_id`, `store`, `is_sandbox` and `purchase_date`. Coins are paid per `store_transaction_id`; a row without it is skipped.
- `getOfferings().all.coins` (the offering by identifier) comes from the SDK's types.
- † A refund or chargeback arrives as a `CANCELLATION` event with `cancel_reason` (for example `CUSTOMER_SUPPORT`) and the transaction id. Check before launch that Google Play refunds of consumables reach RevenueCat this way; if not, they need a manual review.
- † Google Play consumables must be consumed after the purchase so they can be bought again; check that RevenueCat does this for products in the `coins` offering (its product settings) before launch.
- † Which characters entitlement identifiers may contain. If `:` is allowed, the `__` mapping still works and can stay.

## Development

`setDevEntitlements` and the "DEV: simulate Premium" button exist only in `vite` dev builds. Neither is in `dist/`; this was checked by grepping the build. A development store build without RevenueCat keys sells nothing. It never fakes a purchase.

## Edge Functions: what was verified (batch 9)

- **Code:** `supabase/functions/_shared/handlers.ts` holds the request handling. Function-level tests are in `handlers.test.ts`, the database limit in `supabase/tests/premium.test.ts`.
- **Deno:** both entry points type-check (`deno check`) and run in Deno 2.9.6, installed from npm into a scratch folder. Each was served locally against a stand-in for the Supabase API:
  - webhook: 405 for GET; 401 without or with a wrong Authorization value; 400 for bad JSON; 413 above 64 KB; "nothing to sync" for anonymous ids; 500 when RevenueCat refuses the (fake) key.
  - sync-entitlements: 204 for preflight; 405 for GET; 401 without a token, for a token not shaped like a JWT, and for one the auth API rejects; with a valid token, the limiter was asked for the token's user and a user id in the body was ignored; 429 with `Retry-After: 600` once the limiter refused.
- **Not verified:**
  - the Supabase Edge Runtime itself (`supabase functions serve` needs Docker, which is not available here);
  - real RevenueCat answers (no real key, and revenuecat.com is not reachable from here);
  - the real `set_entitlements` and `claim_entitlement_sync` on the project (no migration applied).
- **Not deployed.** Neither function has been deployed, and no secrets have been set.
