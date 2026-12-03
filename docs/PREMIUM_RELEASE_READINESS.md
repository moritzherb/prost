# prost! Premium: release readiness audit (batches 8–9)

As of batch 9 (2026-12-03). The app has **not been released**. There are no existing users and no grandfathering. The Premium boundaries apply from the first release.

This audit adds no features and changes no boundaries. It sorts what is still open into three groups: what blocks the release, what should be fixed before it, and what can wait. The item numbers refer to `PREMIUM_OPEN_ISSUES.md`.

## Critical: release blockers

Every code-side blocker is fixed. What is left needs real devices, or production actions that wait for the owner's approval.

| # | Blocker | Why it blocks | Who / what is needed |
|---|---|---|---|
| C1 | **Real-device room test (#70) has not been run.** The plan is in `PREMIUM_ROOM_TEST_PLAN.md`. It covers 13 room games, free and Premium phones in one room, the older-app fallback, leave/rejoin, the host leaving, reconnects, turn order and scores. | Room code has only been tested in units and a desktop browser. | Owner, on real iOS and Android phones. **Stays open until that test has been run.** |
| C2 | **Supabase migrations are not applied:** `20261201000000_premium.sql`, `20261202000000_party_premium.sql` and `20261203000000_sync_rate_limit.sql` (new in batch 9). | Without them, the server can't record or check Premium, and `sync-entitlements` refuses every call (503). | Owner approval, after the backup confirmation (`PREMIUM_MIGRATION_REVIEW.md`). Rollbacks are in `supabase/rollbacks/`. |
| C3 | **Edge functions are not deployed and their secrets are not set.** Since batch 9, both have been type-checked and run in Deno against a local stand-in for the Supabase API. The Supabase Edge Runtime and real RevenueCat answers are still unverified (`PREMIUM_BILLING_SETUP.md`, "Edge Functions: what was verified"). | Without them, no purchase reaches the server. | Owner approval. Run `supabase functions serve` locally (needs Docker) with test secrets, then deploy. |
| C4 | **Live billing is not configured:** store products, the RevenueCat project, entitlements, offering and webhook, and the EAS public SDK keys. RevenueCat's webhook and REST fields still need checking against the current docs (#1). | Without billing the paywall says "Not available yet". | Owner approval (`PREMIUM_BILLING_SETUP.md`, steps 1–4 and 6). |
| C5 | **Purchase flow has not been tested with sandbox and license testers:** buy, cancel, pending, restore (also on a second phone, which checks the TRANSFER event), expiry, refund, and Manage subscription on both platforms. | Store review tests restore and the subscription terms. The new restore messages and the Manage destination need a real store. | Owner, after C2–C4. |
| C6 | **Store privacy forms are not filled in.** The privacy policy and the forms' preparation now cover RevenueCat and purchases (`public/privacy.html`, `PREMIUM_STORE_PRIVACY.md`). The policy's `[ … ]` placeholders and the facts marked † still need the owner. | A wrong declaration can get the app rejected or removed. | Owner, in App Store Connect and Play Console. |

**Owner decision connected to C2–C4:** if the first release ships before billing is live, every Premium lock leads to a paywall that says "Not available yet". Either release with billing, or accept this state for the first release.

## Important: fix before release

| # | Item | Status |
|---|---|---|
| I1 | Restore failure shows the purchase-failure text (#6) | **fixed (batch 9)**: its own message, plus one for "nothing found" |
| I2 | "Manage subscription" shows when there is no management URL (#7) | **fixed (batch 9)**: shown only with a destination |
| I3 | Reporting a shared preset gives no confirmation (#13) | **fixed (batch 9)**: confirmation or failure message; the preset is deleted from the phone |
| I4 | A double tap on Share makes two codes; Share shows without a backend (#14) | **fixed (batch 9)** |
| I5 | Radiogroup accessibility (#9, #15) | **fixed (batch 9)**: locked choices are radios; arrow keys, Home and End; the preset list is a list. The checks used `renderToStaticMarkup` tests and a browser keyboard run. A screen-reader run on real devices (VoiceOver, TalkBack) is still open: add it to C1. |
| I6 | A game's own help sheet describes the classic game, while the lobby and the in-game rules line show the custom rules (#65) | open, acceptable if C1 confirms the rules line is always visible |
| I7 | The store app trusts the identity the page sends (#2) | **reviewed (batch 9)**: lifecycle, login, logout and restore are documented (`PREMIUM_BILLING_SETUP.md`, "Identity lifecycle"). Low risk: the WebView loads only the bundled page, and ids are unguessable and never shown. Upgrade path documented. |

## Minor: can wait until after release

- **Number Flip (#16–#22):** Time attack text, Play again saving a challenge's settings, the box built ahead, a deleted challenge, tournament stats, old keys, no screen test.
- **Bus Driver (#27–#30):** editor Save hint, Diamond text, duplicate constants, a missing test.
- **Party (#25, #38–#41):** damaged legacy list, "roll again" wording, the start field, legacy id kept on edit, no screen test.
  - **Note:** Party's legacy-board grandfathering (`prost:party-legacy`, owner decision 2026-12-01) only marks boards saved before this version. A fresh install has none, so it has no effect at the first release. It can stay, or be removed later.
- **Dice games (#45–#48):** dice outline on a same-colour table, Schweinerei loser sips not shown, the Mäxchen hint, an empty shared rule set.
- **Kings Cup (#51, #52):** an invalid deck can still be closed; preset editing pattern.
- **Rooms and card games (#60, #72, #75):** a game isn't counted if the host leaves on the end screen; a one-phone Trash tournament lives in memory; Rat Screw lives on the table.
- **Party-card games and solitaires (#78, #79, #85, #91, #98):** Who Drinks? scores in memory, crowded Mixed tile, challenge card codes, Mega TTT match in memory, minor 6c items.
- **Pub Quiz (#102):** the Wager stake is picked on the buzz.
- **Tests (#55, #63):** no DOM screen tests (the repo has no DOM test setup); the logic is tested.
- **Backend (#4, #5, #10, #11):** `SOLD_SEPARATELY` is unused, the listener is never removed, `get_content`/`get_board` have no rate limit, the share cap is not serialized.

## Resolved in batch 9

- **Billing UX:** see I1–I4 above.
- **Accessibility:** see I5. **Identity review:** see I7.
- **`sync-entitlements` per-user rate limit (#3):** at most 6 per 10 minutes, counted in Postgres by the verified user id, `service_role` only. Over the limit it answers 429; if the limiter can't be asked, 503.
- **Both functions hardened:** body cap, users-per-event cap, required configuration, malformed RevenueCat answers never stored, 10 s timeout. Function-level tests; run in Deno (#12, partly: not the Edge Runtime, not deployed).
- **Mystery Race drinking safety:** tested, and the code needed no change. The classic race always turns over every side card, so its side sips are exactly the sum of those rows. A Mystery Race turns each over at most once, so it never gives out more for the same deal. The stakes are settled the same way in both.
- **Older apps:** the 5000 team-game crash only affects unreleased builds from before this branch. The compatibility boundary is documented in `PREMIUM_ROOM_TEST_PLAN.md`.
- **Privacy:** the policy and the store-form preparation cover RevenueCat and purchases.

## Resolved in batch 8

- Horse Race: the finish screen shows the picked figure (horse, car or dog), not an Ace (#114, part).
- Horse Race: the mode labels are "Championship" and "Mystery Race", one per row on a phone. The Mystery Race text says it never adds drinking.
- 5000: Premium rules and teams work in rooms (`rules-5000-1`), with the older-app fallback (#42, #114, part).
- Speed: Team Relay teams follow the pick order. This is the owner's v1 decision, so it is not an open issue (#114, part).
- Pub Quiz: the boundaries apply from the first release, with no grandfathering. #106 is closed.

## Production steps that need the owner's explicit approval

None of these have been done. Each one waits for the owner's go-ahead, in this order:

1. Confirm the backup requirement. Then apply `20261201000000_premium.sql`, `20261202000000_party_premium.sql` and `20261203000000_sync_rate_limit.sql`, in that order.
2. Set the Edge Function secrets (`REVENUECAT_WEBHOOK_AUTH`, `REVENUECAT_SECRET_API_KEY`).
3. Deploy `sync-entitlements` (JWT checks on) and `revenuecat-webhook` (`--no-verify-jwt`), after step 1.
4. Configure App Store Connect, Google Play, RevenueCat (products, entitlements, offering, restore behavior "transfer", webhook URL and Authorization value) and the EAS public SDK keys.
5. Run the sandbox and license-tester purchase tests (C5) and the real-device room test (C1).
6. Fill in the privacy policy placeholders and publish it; complete the App Store privacy labels and the Play Data safety form (C6).
7. Build, submit and publish the store apps.
