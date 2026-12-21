# prost Premium: store privacy forms (preparation)

**Status:** preparation only. Nothing here has been entered, submitted or approved. The owner fills in App Store Connect ("App Privacy") and Google Play Console ("Data safety").

The app's existing declarations are in `STORE.md` §8 and §9: AdMob, plus Supabase for rooms, backups and sharing. This file adds what Premium brings: purchases through RevenueCat, the entitlement copy on the server, shared presets and reports. The user-facing text is in `public/privacy.html` (sections "Käufe / Purchases" and "Geteilte Vorlagen / Shared presets"). Its `[ … ]` placeholders still need the owner's details.

Facts marked † come from memory, not from RevenueCat's current docs: the docs host was blocked from this environment. Check them against RevenueCat's "Apple App Privacy" and "Google Play Data Safety" guides before you enter anything.

## What the purchase path collects

| Data | Where | Why | Linked to |
|---|---|---|---|
| Random app user id: the Supabase anonymous user id, a UUID with no e-mail or name. Before linking, RevenueCat's own anonymous id. | RevenueCat, Supabase | Tie purchases to this install. Server-side Premium checks. | the random id only |
| Purchase history: product, price, currency, store country, purchase and expiry dates, store transaction ids or receipts | RevenueCat (processor), Apple/Google (their own policies) | Provide and restore purchases | random id |
| What the user owns now, and until when (`public.entitlements`) | Supabase | Server-side Premium checks (sharing) | random id |
| A per-user count of sync requests (`private.entitlement_syncs`) | Supabase | Abuse protection | random id |
| Device and app information, IP address † | RevenueCat SDK | Technical operation of the SDK | random id |
| Shared presets (name and content) and reports (code, reason) | Supabase | Sharing; content moderation | random id |

**What is never collected:** payment details (card, address), real names, e-mail addresses.

## App Store Connect: App Privacy (proposal)

Tracking: purchases are **not used for tracking**. The tracking answers for AdMob stay as in `STORE.md`.

| Apple category | Type | Collected | Linked to the user | Used for tracking | Purposes |
|---|---|---|---|---|---|
| Purchases | Purchase History | yes | yes (via the random user id) | no | App Functionality |
| Identifiers | User ID | yes | yes | no | App Functionality |
| Usage Data | Product Interaction (which games were finished and when, Dice Coins, XP, achievements; from the first game on) | yes | yes (via the random user id) | no | App Functionality |
| User Content | Other User Content (shared presets and boards, backups; only when the user uses them) | yes | yes | no | App Functionality |
| Diagnostics / Device ID † | whatever RevenueCat's guide lists for the SDK | check † | check † | no | App Functionality |

Also:
- **Review notes:** add a sandbox tester account, or a note on how a reviewer can see the paywall and restore.
- **Paywall:** it shows price and period, the renewal text, and links to the Terms and the Privacy policy (`Paywall.tsx`). Check these against guideline 3.1.2 before submission.

## Google Play Console: Data safety (proposal)

| Play category | Data type | Collected | Shared | Optional | Purposes |
|---|---|---|---|---|---|
| Financial info | Purchase history | yes | no (RevenueCat is a service provider) | no, for buyers | App functionality |
| App info and performance / Device or other IDs † | per RevenueCat's guide | check † | no | no | App functionality |
| Personal info | User IDs (random, no name or e-mail) | yes | no | no | App functionality |
| App activity | App interactions (games finished, coins, XP, achievements) | yes | no | no | App functionality |
| Messages / other user-generated content | Shared presets, boards, backups, reports | yes | no | yes | App functionality |

Also:
- **Encrypted in transit:** yes. Every call uses TLS.
- **Deletion:**
  - "Settings → Delete my data on the server" deletes the game history, Dice Coins and what they bought, XP, achievements, backups, shared boards and presets, and reports.
  - Purchase entitlements are kept, because the user would otherwise lose what they bought; they are deleted on request.
  - Owner decision: confirm whether Play's account-deletion requirement applies to anonymous accounts created automatically. If it does, publish a deletion request link.

## Before submitting (owner)

1. Fill in every `[ … ]` in `public/privacy.html`: name, address, e-mail, date, Supabase region, and RevenueCat's address and transfer mechanism from the RevenueCat agreement.
2. Check the † items against RevenueCat's current privacy guides.
3. Enter the answers in App Store Connect and Play Console.
4. Have the policy and the answers reviewed. This is not legal advice.
