# prost! Premium: release readiness audit (batches 8–9, Phases 4–6)

As of batch 9 (2026-12-03), updated 2026-12-08 for the Hub, progression and native work (Phases 4–6). The app has **not been released**. There are no existing users and no grandfathering. The Premium boundaries apply from the first release.

This audit adds no features and changes no boundaries. It sorts what is still open into three groups: what blocks the release, what should be fixed before it, and what can wait. The item numbers refer to `PREMIUM_OPEN_ISSUES.md`.

## Critical: release blockers

Every code-side blocker is fixed. What is left needs real devices, or production actions that wait for the owner's approval.

| # | Blocker | Why it blocks | Who / what is needed |
|---|---|---|---|
| C1 | **Real-device room test (#70) has not been run.** The plan is in `PREMIUM_ROOM_TEST_PLAN.md`. It covers 13 room games, free and Premium phones in one room, the older-app fallback, leave/rejoin, the host leaving, reconnects, turn order and scores. | Room code has only been tested in units and a desktop browser. | Owner, on real iOS and Android phones. **Stays open until that test has been run.** |
| C2 | **Supabase migrations are not applied:** `20261201000000_premium.sql`, `20261202000000_party_premium.sql` and `20261203000000_sync_rate_limit.sql` (new in batch 9); since 2026-12-08 also `20261208000000_social.sql` (friends, groups, feed, leaderboards), `20261208000100_backup_sync.sql` (Cloud Sync) and `20261208000200_progress.sql` (Season Pass, XP, claims); and, from the release audit, the corrective `20261209000000_hub_hardening.sql` (join race, code-lookup limit, both-sided friend limit, caps under locks, sync rate limit). | Without them, the server can't record or check Premium, and `sync-entitlements` refuses every call (503). Without the three new ones, the Hub's Friends area, Cloud Sync and the Season Pass show their error state. | Owner approval, after the backup confirmation (`PREMIUM_MIGRATION_REVIEW.md`). Rollbacks are in `supabase/rollbacks/`. |
| C3 | **Edge functions are not deployed and their secrets are not set.** Since batch 9, both have been type-checked and run in Deno against a local stand-in for the Supabase API. The Supabase Edge Runtime and real RevenueCat answers are still unverified (`PREMIUM_BILLING_SETUP.md`, "Edge Functions: what was verified"). | Without them, no purchase reaches the server. | Owner approval. Run `supabase functions serve` locally (needs Docker) with test secrets, then deploy. |
| C4 | **Live billing is not configured:** store products, the RevenueCat project, entitlements, offering and webhook, and the EAS public SDK keys. RevenueCat's webhook and REST fields still need checking against the current docs (#1). | Without billing the paywall says "Not available yet". | Owner approval (`PREMIUM_BILLING_SETUP.md`, steps 1–4 and 6). |
| C5 | **Purchase flow has not been tested with sandbox and license testers:** buy, cancel, pending, restore (also on a second phone, which checks the TRANSFER event), expiry, refund, and Manage subscription on both platforms. | Store review tests restore and the subscription terms. The new restore messages and the Manage destination need a real store. | Owner, after C2–C4. |
| C6 | **Store privacy forms are not filled in.** The privacy policy and the forms' preparation now cover RevenueCat and purchases (`public/privacy.html`, `PREMIUM_STORE_PRIVACY.md`). The policy's `[ … ]` placeholders and the facts marked † still need the owner. | A wrong declaration can get the app rejected or removed. | Owner, in App Store Connect and Play Console. |

**Owner decision connected to C2–C4:** if the first release ships before billing is live, every Premium lock leads to a paywall that says "Not available yet". Either release with billing, or accept this state for the first release.

## Phases 4–6 (2026-12-08): what needs the owner

| # | Item | Status |
|---|---|---|
| H1 | Hub social, Cloud Sync and Season Pass need the three new migrations (C2). Rollbacks: `supabase/rollbacks/20261208*_down.sql`, tested down and forward again in PGlite. | owner approval |
| H2 | **No season is configured.** Dates, XP per game, levels and rewards are a row in `public.seasons` (service role). Until one exists the pass says "no season running". A proposal for review is in `SEASON_PASS_PROPOSAL.md` (nothing activated). It raises one product decision: Premium already includes every Collection look, so a Premium subscriber gains nothing new from the pass unless season looks are sold separately. | owner content and decision |
| H3 | **Android shortcuts and widget** were generated with `expo prebuild` but not compiled (no Android SDK here) and not tried on a phone. | owner: EAS build and device steps in `NATIVE_RELEASE_CHECKS.md` |
| H4 | **iOS widgets and Quick Actions are not built.** Options compared and a recommendation in `NATIVE_RELEASE_CHECKS.md`: check for an official Expo widgets package first, otherwise `@bacons/apple-targets` for the widget; Quick Actions in our own config plugin. Nothing installed. | owner decision |
| H5 | **Advanced Host Mode** (Game Nights) and **Premium profile styling** are not built. Host Mode changes the room protocol, so it waits for #70 (C1). To close #70: run `PREMIUM_ROOM_TEST_PLAN.md` A1–A19 on real iOS and Android phones for all 13 room games, with free and Premium phones in one room and one older build (`b148c7d`), and record each result; every 🔴 room row (ROOM-01–08) must pass. Only then design Host Mode on the tested protocol, with its own capability flag and the older-app fallback. | open, waits for #70 |
| H6 | Social identity is the anonymous sign-in of one phone. A friend code does not move to a new phone (a backup restore leaves the old profile on the server). | documented limit |
| H7 | Deep links `prost://hub/<area>`: tested in units on both sides; a device check belongs to H3. | owner, with H3 |
| H8 | **CI runs only on pull requests** (`.github/workflows/ci.yml`, `on: pull_request`). Pushes to the branch start no CI run. The last run was on the last merged pull request (moritzherb/prost#224, `a2cb2e7`); none of the Phases 4–6 work or the release audit after it has been through CI. The jobs cover type check, every Vitest suite (including the PGlite migration tests), the web build, the store app's tests and `expo export`. | owner: open a pull request (or approve one), then check both jobs are green before merging |
| H9 | Anonymous sign-ins: per-user limits can be dodged by making new anonymous users. | owner: check Supabase Auth's rate limit for anonymous sign-ins (and consider a captcha) before release |
| H10 | Collection looks and season rewards unlock on the phone. Someone who edits their own phone's storage or code can show locked looks on that phone. Nothing reaches the server or other players, and server-side features (leaderboards, group stats, season claims) check Premium on the server. | accepted limit, documented |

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

1. Confirm the backup requirement. Then apply `20261201000000_premium.sql`, `20261202000000_party_premium.sql`, `20261203000000_sync_rate_limit.sql`, `20261208000000_social.sql`, `20261208000100_backup_sync.sql`, `20261208000200_progress.sql` and `20261209000000_hub_hardening.sql`, in that order (hashes in `PREMIUM_MIGRATION_REVIEW.md`).
2. Set the Edge Function secrets (`REVENUECAT_WEBHOOK_AUTH`, `REVENUECAT_SECRET_API_KEY`).
3. Deploy `sync-entitlements` (JWT checks on) and `revenuecat-webhook` (`--no-verify-jwt`), after step 1.
4. Configure App Store Connect, Google Play, RevenueCat (products, entitlements, offering, restore behavior "transfer", webhook URL and Authorization value) and the EAS public SDK keys.
5. Run the sandbox and license-tester purchase tests (C5) and the real-device room test (C1).
6. Fill in the privacy policy placeholders and publish it; complete the App Store privacy labels and the Play Data safety form (C6).
7. Build, submit and publish the store apps.
8. After the decision in `SEASON_PASS_PROPOSAL.md`: insert the first season row (service role).
