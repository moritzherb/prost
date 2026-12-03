# prost! Premium: release readiness audit (batch 8)

As of batch 8 (2026-12-03). The app has **not been released**. There are no existing users and no grandfathering. The Premium boundaries apply from the first release.

This audit adds no features and changes no boundaries. It sorts what is still open into three groups: what blocks the release, what should be fixed before it, and what can wait. The item numbers refer to `PREMIUM_OPEN_ISSUES.md`.

## Critical: release blockers

| # | Blocker | Why it blocks | Who / what is needed |
|---|---|---|---|
| C1 | **Real-device room test (#70) has not been run.** The plan is in `PREMIUM_ROOM_TEST_PLAN.md`. It covers 13 room games, free and Premium phones in one room, the older-app fallback, leave/rejoin, the host leaving, reconnects, turn order and scores. | Room code has only been tested in units and a desktop browser. A desync or crash in a room is the most likely real-world failure. | Owner, on real iOS and Android phones. |
| C2 | **Supabase migrations are not applied:** `20261201000000_premium.sql` (entitlements, server-side Premium checks) and `20261202000000_party_premium.sql` (Premium-only sharing of Party boards). | Without them, the server can't record or check Premium. Sharing presets and boards, which needs a server-side Premium check, doesn't work. | Owner approval, after the backup requirement is confirmed (`PREMIUM_MIGRATION_REVIEW.md`). Rollbacks are in `supabase/rollbacks/`. |
| C3 | **Edge functions are not deployed and have never run in Deno** (#12): `revenuecat-webhook`, `sync-entitlements`. Their secrets are not set. | Without them, no purchase reaches the server. | Owner approval. Run `supabase functions serve` locally first, then deploy (`PREMIUM_BILLING_SETUP.md`, step 5). |
| C4 | **Live billing is not configured:** App Store Connect and Play products, the RevenueCat project, entitlements and offering, and the EAS public SDK keys. Also check RevenueCat's webhook and REST fields against the current docs (#1). | Without billing the paywall says "Not available yet", so Premium can't be bought. | Owner approval (`PREMIUM_BILLING_SETUP.md`, steps 1–4 and 6). |
| C5 | **Rate limit for `sync-entitlements`** (#3): it calls the RevenueCat API on every request, with no limit per user. | It is marked "before billing" because it costs API calls and can be abused. | Code change, before C3 goes live. |
| C6 | **Purchase flow has not been tested with sandbox and license testers:** buy, cancel, pending, restore on a second device, expiry, refund and Manage subscription (`PREMIUM_BILLING_SETUP.md`, step 7). | Store review tests restore and the subscription terms. | Owner, after C2–C4. |
| C7 | **Store privacy declarations.** App Store privacy labels and the Play data-safety form name only AdMob and Supabase today (`STORE.md` §8–9). RevenueCat adds purchase history and an app user id. | A wrong declaration can get the app rejected or removed. | Owner: update the declarations and `public/privacy.html` for RevenueCat. |

**Owner decision connected to C2–C4:** if the first release ships before billing is live, every Premium lock leads to a paywall that says "Not available yet". Either release with billing, or decide that this state is acceptable for the first release.

## Important: fix before release

| # | Item | Where |
|---|---|---|
| I1 | Restore failure shows the purchase-failure text (#6) | `Paywall.tsx` |
| I2 | "Manage subscription" shows when there is no management URL (#7) | `Paywall.tsx` |
| I3 | Report on a shared preset gives no confirmation, and the reported preset stays in the list (#13). Reporting user content is a store requirement, so it should visibly work. | `PresetShelf.tsx` |
| I4 | Share has no busy state, so a double tap makes two codes. Share also shows while the backend is off (#14). | `PresetShelf.tsx` |
| I5 | Accessibility: locked options inside radiogroups lack the radio role and arrow keys (#9, #15) | `NumberFlip.tsx`, `Collection.tsx`, `PresetShelf.tsx` |
| I6 | A game's own help sheet describes the classic game. The lobby and the in-game rules line show the custom rules (#65). Fine for release if the room test (C1) confirms the rules line is always visible. | game help |
| I7 | The store app trusts any UUID the page sends as identity (#2). This is low risk while the page renders no untrusted HTML. Re-check it before billing, because entitlements are tied to that id. | `mobile/App.tsx` |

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

## Resolved in batch 8

- Horse Race: the finish screen shows the picked figure (horse, car or dog), not an Ace (#114, part).
- Horse Race: the mode labels are "Championship" and "Mystery Race", one per row on a phone. The Mystery Race text says it never adds drinking.
- 5000: Premium rules and teams work in rooms (`rules-5000-1`), with the older-app fallback (#42, #114, part).
- Speed: Team Relay teams follow the pick order. This is the owner's v1 decision, so it is not an open issue (#114, part).
- Pub Quiz: the boundaries apply from the first release, with no grandfathering. #106 is closed.

## Production steps that need the owner's explicit approval

None of these have been done. Each one waits for the owner's go-ahead:

1. Apply `20261201000000_premium.sql`, then `20261202000000_party_premium.sql`. This also needs the backup requirement confirmed first.
2. Set the Supabase secrets and deploy `revenuecat-webhook` (`--no-verify-jwt`) and `sync-entitlements`.
3. Configure App Store Connect, Google Play, RevenueCat (products, entitlements, offering, webhook) and the EAS public SDK keys.
4. Build and submit the store apps, and publish them.
