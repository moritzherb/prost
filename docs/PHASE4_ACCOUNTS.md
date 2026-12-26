# Phase 4: accounts, profiles, friends, Stories and cloud sync

Branch `claude/phase4-accounts`, started from `claude/phase3-games` at 8b489b2. Requirements P4-A to P4-G in `docs/REQUIREMENTS.md`. This file is the architecture assessment (batch 4.0) and the record of each batch after it.

## 4.0 Assessment

### What exists today

| Part | Code | On the production database |
| --- | --- | --- |
| Identity | `src/net/cloud.ts`: one Supabase anonymous user per install, made with the first game or earlier if something else needs the backend ("The automatic guest"). The session is kept in `prost:cloud-auth`, never in a backup. | Anonymous sign-in is on. |
| Purchases | The anonymous user id is the RevenueCat app user id (`identity { userId }` to the store app, `Purchases.logIn`). Entitlements are re-read from RevenueCat by `sync-entitlements` and the webhook (`docs/PREMIUM_BILLING_SETUP.md`, "Identity lifecycle"). | Not applied (`public.entitlements` does not exist). |
| Backups | `save_backup` / `load_backup` by a 12-letter code; `sync_backup` keeps one up to date (`src/net/backupSync.ts`). The whole `prost:*` local storage, minus phone-only keys, as one JSON object. | `public.backups` exists (0 rows); `sync_backup` does not. |
| Social | `src/net/social.ts`, `src/hub/Social.tsx`: a profile with an 8-letter friend code, friend requests, blocks, groups, an activity feed, leaderboards of games played. Keyed by the user id. | Not applied. |
| Progress | Verified game sessions, plays, wins, XP ledger, achievements, season claims (`20261210000000_verified_sessions.sql`). | Not applied. |
| Local statistics | `src/lib/stats.ts`: games played, lost, Arschloch ranks and sips, per phone; `crew-stats` for one-phone crews. | Phone only. |

Read-only check of production on 2026-12-15: the only tables are `public.boards` (1 row) and `public.backups` (0 rows), and the migration history is empty (the first migration was run by hand). Everything else in `supabase/migrations` is unapplied. So no live data has to be migrated; what has to be preserved is what sits on people's phones, plus whatever exists when the unapplied migrations go live first.

### The decision that keeps progress: upgrade the anonymous user in place

Supabase lets an anonymous user become a permanent one without changing its id:

- e-mail: `auth.updateUser({ email })`, then the six-digit code from the e-mail (`verifyOtp`, type `email_change`), then optionally `updateUser({ password })`;
- Apple or Google: `auth.linkIdentity({ provider, token })` with the ID token from the native sign-in (supported by the installed `@supabase/auth-js` 2.118).

The user id stays the same, so every row the server keys by it (purchases through RevenueCat, entitlements, social profile, friends, verified plays, XP, achievements, backups) belongs to the new account with nothing copied. Local data on the phone is not touched at all. This is the default path, and the only one that runs when the e-mail or the Apple or Google account is new to prost.

### When the account already exists

If the e-mail or the Apple or Google account already belongs to a prost account (made on another phone), the anonymous user can't be upgraded. The phone signs in to the existing account instead, and the anonymous user's server data is moved into it:

1. While still signed in anonymously, the phone asks for a merge ticket (`account_merge_ticket()`): a random secret (244 bits from two version-4 UUIDs), stored hashed with the anonymous user id, valid 15 minutes, only for an anonymous user.
2. The phone signs in to the existing account (code, password, or the native ID token).
3. The phone redeems the ticket (`account_merge(ticket)`). The server checks the ticket, that its user is still anonymous and is not the caller, and moves the rows inside one transaction.

How each kind of row moves, so that nothing is counted twice:

| Data | Rule | Why it can't double |
| --- | --- | --- |
| Verified plays | Re-owned; a play for a session the account also has a play in is dropped | Primary key (owner, session) |
| XP ledger | Re-owned; a grant whose source the account already has is dropped | `unique (owner, source)`; the caps are applied when progress is read, so merged grants still respect the daily 1,000 and weekly 1,800 |
| Wins, seats | Re-owned; a seat in a session the account also sat in is dropped | One win per session; primary key (session, account) |
| Achievements, season claims | Union; the earlier unlock time is kept; a claim the account already made is dropped | Primary keys |
| Social profile | The account's own profile stays. If it has none, the guest profile moves over. Friendships, requests and blocks move to the account; a pair that would point at the account itself, or exists already, is dropped. Group memberships move; groups the guest owned change owner. | Primary keys and the `a < b` rule |
| Backups and shares | Boards and shared content change owner. A guest backup is kept only if the account has none. | `backups.owner` is unique |
| Purchases | Not moved by the database. The phone tells the store app the new user id (`identity`), and Restore moves the store receipt to it (RevenueCat's default "transfer" behaviour, no setting changed). Entitlement rows are then re-read from RevenueCat. | RevenueCat owns them |

After a merge the guest user has no rows left, except the note in `private.merged_guests` which account it became (the cleanup keeps that note, so a purchase the store reports late still arrives) and a backup it kept because the account had its own (so the guest's backup code still restores). Its sign-in stays in `auth.users` until the owner's cleanup ("Cleaning up abandoned guests"). Do not use the statement in Supabase's documentation: it deletes every anonymous user older than 30 days, players included. Local data on the phone stays as it is; cloud sync (below) then merges it with the account's other phones.

### The automatic guest

Owner decision, 2026-12-21: the first game makes the guest. Nothing is shown and no other page has to be opened first. The server's rules for rewards are unchanged.

- **When.** A game that has a setup makes the guest when the setup is done. A game without its own "past the setup" signal does so one second after its screen opens. For those games, and in rooms, the setup is part of the time the server counts. Starting the app or looking around the Hub's start page makes none. The other pages that need the server (Achievements, Dice Coins, backups and so on) still make it if no game came before.
- **One per installation.** Calls at the same time share one sign-in, and tabs of one browser take turns (`navigator.locks`). A saved sign-in that cannot be refreshed at the moment is kept and tried again; it is never replaced by a new guest. Only when Supabase says that the sign-in is gone for good does the phone get a new one.
- **What can still make a second one.** Signing out of an account (the phone goes on as a new guest, which merges into the next account that signs in), deleting the app or the browser data, a browser that blocks storage, and an answer lost on the way after the server had already made the user. The last one leaves an empty guest for the cleanup.
- **If signing in fails at the start of a game,** the phone tries again after 5, 10, 20, 40 and then every 60 seconds while the game runs. The server's clock starts when it succeeds. The phone's own time is never sent, so nobody can claim time the server did not see.
- **One session per game.** While a game runs, its session is never opened a second time. Before, a game with round screens (Pub Quiz, Quiz Board, 5000 and others) could open a new one for each round, which gave up the time already played.
- **Rooms.** Each phone makes its own guest and reports its own finish. Since 2026-12-22 the phones of a room share one session (`src/progress/roomSession.ts`); a phone that cannot take a seat in it falls back to a one-phone session.
- **If the game ends without having counted,** because there was no connection or the rest was shorter than the minimum, the app says so in a short note. A finished game whose report cannot be sent stays on the phone and is sent later; no new session is opened before that, because opening one would abandon the finished game. The report is also sent before signing out or moving to another account, and a backup no longer carries or overwrites it.
- **Upgrade.** Unchanged: e-mail, Apple and Google are added to the same user (`updateUser`, `linkIdentity`), so the id and all progress stay. Signing in to an account that already exists merges the guest into it.

### Protection against invented guests

| Layer | State |
| --- | --- |
| Supabase's limit on anonymous sign-ins per IP address: 30 an hour by default (Authentication, Rate limits) | On by default. The owner checks the value in the dashboard; it cannot be read from here. A group in one Wi-Fi shares an address, so lowering it would hit parties. A phone over the limit plays on and tries again as described above. |
| No guest for merely opening the app | In the app. |
| A guest is worth little: no friends, Stories, account sync or username, no standalone ad, no 100 coins for a confirmed account, and one running session at a time with the server's own clock and minimum lengths | In the database since Phases 4 and 5. |
| CAPTCHA (Cloudflare Turnstile or hCaptcha, Authentication, Attack protection) | **Off, and it must stay off until the steps in `docs/CAPTCHA.md` are done.** The app can send a token, but only in a build with a provider and site key set, and none has them. Switching it on in Supabase before such a build is out would stop every new guest. Provider and date are the owner's decision. |

To watch it (read only):

```sql
select date_trunc('day', u.created_at) as day, count(*) as guests,
       count(*) filter (where exists (select 1 from private.plays p where p.owner = u.id)) as with_a_counted_game
from auth.users u where u.is_anonymous group by 1 order by 1 desc limit 30;
```

### Cleaning up abandoned guests

Supabase does not clean up anonymous users. Two files do it by hand, and nothing runs on its own:

1. `supabase/maintenance/abandoned_guests_list.sql` lists the guests that may go. It changes nothing.
2. `supabase/maintenance/abandoned_guests_delete.sql`, run in the same SQL editor tab after checking the list, deletes exactly those.

A guest is listed only if it is still anonymous, was not seen for 180 days (not created, signed in or refreshed), and has nothing on the server except games started that never counted and rate-limit records. One counted game, a coin entry, XP, an achievement, a purchase or entitlement, a backup, a shared board, a room session or any other row with its id keeps it for good, however old it is. The check goes through every uuid column of every table, so tables added later are covered. Accounts are never listed. Idle times under 90 days are refused.

So the number of guests with progress only grows. Deleting those would delete progress, which is excluded.

Suggested use: list once a month, take a database backup before the first deletion, and delete only on the owner's word. The 180 days are a proposal. Tested in PGlite (`supabase/tests/abandonedGuests.test.ts`); the deletion has not been run on any real project.

If a deleted guest's phone comes back, its sign-in is refused and the next game makes a new guest. It had nothing on the server to lose.

### Accounts (P4-A)

- **E-mail first, code based.** Sign up and sign in with a six-digit code sent by e-mail (`signInWithOtp` / `verifyOtp`). A code works inside the store app's WebView, where a magic link would open the browser and miss the app's session. A password can be set afterwards and then used to sign in; it is optional.
- **Recovery.** "Forgot password" sends a code (`resetPasswordForEmail`, then `verifyOtp` type `recovery`), after which a new password is set. Someone who never set a password signs in with a code, so recovery never depends on remembering anything.
- **Apple and Google.** Native sign-in in the store app (`expo-apple-authentication`, Google Sign-In for Android and iOS), returning an ID token over the bridge; the page links it (`linkIdentity`) or signs in with it (`signInWithIdToken`). Google refuses its sign-in page inside a WebView, so a web OAuth redirect is not an option in the store app. On iOS, Sign in with Apple is required by App Review once Google is offered. On the website (no store app) only e-mail is offered. The native modules need a new native build, which is out of scope here: the code is written and unit tested, the native part needs device verification.
- **Usernames.** Chosen once the account is permanent: 3 to 20 characters, letters, digits, `_` and `.`, unique without regard to case, a short reserved list (admin, prost, support, …), changeable at most once every 30 days. Stored in `public.account_profiles` (closed to phones, reached through functions). The friend code stays as a second way to add a friend.
- **Logout.** Signing out of a permanent account starts a fresh anonymous session on the phone. Before that the app syncs, then asks whether to keep this phone's local data (it stays, and later merges into whatever account signs in) or to clear it (a phone that was shared). Purchases go with the account: the store app is told the new anonymous id.
- **Deletion.** A new Edge Function `delete-account` (service role) deletes the user's rows (`delete_my_data`, extended) and then the auth user, after the user confirms by typing their username. An Apple account is also let go of at Apple, see "Deleting an Apple account". Active subscriptions are not cancelled by deleting an account (stores don't allow it); the screen says so and links to the store's subscription page, as the existing Manage button does.

### Profiles and statistics (P4-C)

The profile shows the account's name, username and avatar, and two kinds of numbers, labelled as such:

- **Verified** (from the server: `private.plays`, `private.wins`, achievements): games played to the end and room wins, per game. These are the numbers friends see and leaderboards use, when the person allows it.
- **On this phone** (`src/lib/stats.ts`): including one-phone games and sips, as today.

### Friends and online status (P4-D, P4-E)

The existing social tables are keyed by the user id, so they become account relationships as soon as the user is permanent. Added: find a friend by username (exact match only, no browsing of users), friends shown with username, and "online now". Online is reported by the app itself every few minutes while it is open (`last_seen`), shown as "online" within the last five minutes, and only to friends; anyone can switch it off. It is a heartbeat, not a guarantee, and the screen words it that way ("active now").

**Decision needed (D1):** whether guests (no account) should keep the ability to send new friend requests. Restricting them would take away something guests can do today, so nothing was changed: guests still add friends by code (and, since 4.4, by username), exactly as before. If the owner decides otherwise, it is one check in `friend_add`.

### Stories (P4-F)

The requirement fixes the presentation (a horizontal row of rings, green when unseen, grey when watched) but not the content. Implemented content, smallest that fits the app: a story is a short text (up to 120 characters) with an optional game it is about and an optional photo, visible to friends for 24 hours, then gone from the server. Viewing marks it as seen for that viewer only. Every story can be reported and its author blocked (App Review guideline 1.2 for user content). Photos go to a private storage bucket, read through short-lived signed URLs, at most 600 KB after the app's own crop and compression. **Decision needed (D2):** whether photo stories are wanted at launch; if not, the photo part is switched off by one flag and the bucket is never created.

### Cloud sync (P4-G)

Today's backup is one JSON object that replaces everything on restore, which is fine for moving to a new phone but loses data when two phones are used. Account sync works per key instead:

- Each synced key is stored on the server as its own row (`account_data`: owner, key, value, revision, updated_at, device).
- Most keys (settings, setups, saved boards, presets, crew) are "last change wins" per key, judged by the server's revision, never the phone's clock. A phone sends a change with the revision it last saw; if the server has moved on, the phone gets the newer value back and keeps it, and its own change is kept as the "other phone's version" only for keys where losing it would hurt (saved boards and presets: both are kept under different names).
- Counters (`stats`, `crew-stats`, achievements progress kept on the phone) are merged, never overwritten: each phone keeps its own counts per device id, the server stores the per-device parts, and every phone shows the sum. A game counted on one phone is never counted again on another, and syncing twice changes nothing.
- Keys that belong to the phone (the sign-in, sync state, room keys, pending XP) are never synced, as with backups today.
- Offline changes queue on the phone and go when it is back; the queue survives a restart.
- The old backup code keeps working for people without an account. Signing in on a phone that has a backup code offers to bring that backup into the account once.

Verified statistics and XP live on the server already and are not part of this sync at all; that is what keeps rewards from being duplicated by sync.

### What the project owner has to set in Supabase (not changed by this work)

These are project settings, and production settings are out of bounds here:

1. Authentication, e-mail: "Confirm email" on; the e-mail templates for sign-up, sign-in, e-mail change and recovery must contain the code (`{{ .Token }}`) rather than only a link.
2. Authentication: "Enable manual linking" on (needed for `linkIdentity`).
3. Apple and Google providers with the app's client ids (the Google web client id and the iOS client id; the Apple service id and bundle id).
4. A custom SMTP sender before launch (Supabase's built-in sender is rate limited to a few e-mails an hour).
5. Edge Function `delete-account` deployed with the service role key, and with Apple sign-in its four Apple secrets ("Deleting an Apple account").

### Batches

| Batch | Scope |
| --- | --- |
| 4.1 | Accounts on the server: usernames, merge tickets and the merge, account profile, deletion data cleanup; migration, rollback and PGlite tests; `delete-account` Edge Function |
| 4.2 | Accounts in the app: sign up, sign in, codes, password, recovery, upgrade in place, merge on conflict, sign out, delete; account screen in English and German |
| 4.3 | Apple and Google: bridge messages, store app modules, page side; device verification pending |
| 4.4 | Profiles with verified statistics; friends by username; online status and its privacy switch |
| 4.5 | Stories: tables, functions, ring row, viewer, posting, report and block, expiry |
| 4.6 | Cloud sync per key with merged counters; queue; backup-code import |
| 4.7 | Browser runs of the whole flow, documentation, report |

### Decisions the owner has to make

| # | Question | Default implemented | Reversible |
| --- | --- | --- | --- |
| D1 | May guests (no account) still send friend requests? | Decided 2026-12-16: no. Guests can't send or accept requests or post stories (4.8) | Yes, the rollback of `20261222000000` |
| D2 | Photo stories at launch? | Decided 2026-12-16: not at launch. Stories are text and an optional game; a photo can be added later as a new column and a storage bucket | Yes, an addition. **Decided anew 2026-12-26: a story is a picture or a video with texts on it** (4.9) |
| D3 | Offer Google sign-in at all? It makes Sign in with Apple mandatory on iOS. | Decided 2026-12-16: Google, Apple and e-mail with password, side by side | Yes |

## 4.1 Accounts on the server

Status: Implemented and tested (PGlite and unit tests). Not in production (on staging since 2026-12-21).

### What was added

- `supabase/migrations/20261218000000_accounts.sql`, with `supabase/rollbacks/20261218000000_accounts_down.sql`.
  - `private.is_permanent(user)`: an account is a user whose `auth.users.is_anonymous` is false.
  - `public.account_profiles` (closed; functions only) with a unique index on `lower(username)`.
  - `account_username_available(name)`: format, reserved list and uniqueness; counted by the existing lookup limiter (100 a day), so nobody can list accounts by trying names.
  - `account_set_username(name)`: accounts only. Errors: `P0003` guest, `22023` bad format, `23505` taken or reserved, `55000` changed in the last 30 days. A change of case only is always allowed and does not restart the 30 days.
  - `account_me()`: `{permanent, username, changeable_at}`.
  - `account_merge_ticket()` and `account_merge(ticket)`, with the per-table rules above. Both sides' XP locks are taken in a fixed order. The ticket is deleted as it is redeemed, so it works once. Rate-limit counters (lookups, friend requests) move with the data, so a merge never resets them.
  - `private.delete_data(user)`: the old `delete_my_data` body for any user id, plus usernames, tickets and lookup counters. `delete_my_data()` now calls it.
  - `account_delete(user, confirm)`: service role only. Returns false unless `confirm` equals the username (or the e-mail if no username was set), ignoring case and outer spaces.
- `supabase/functions/delete-account/index.ts`, handled by `handleDeleteAccount` in `supabase/functions/_shared/handlers.ts`: the user comes from the verified token only; a guest token is refused (403); body at most 1 KB; a wrong confirmation is 403; a failure after the data is gone is 500. The username is gone too then, so the next request has to carry the e-mail; the app asks for it.

### Tests

- `supabase/tests/accounts.test.ts` (16 tests): tables and `account_delete` closed to phones; username rules (format, reserved list, case-insensitive uniqueness, case-only change, 30-day wait, lookup limit); tickets (guest only, stored hashed, single use, expiry, replaced by a newer ticket, refused for a guest caller and for a guest who has since become an account); merge (shared session counted once for plays, seats and XP; wins and hosted sessions move; achievements and claims kept once at the earlier time; boards and presets move; backup moves only when the account has none; profile and friend code taken over when the account has none; friends, requests and group membership each once when it has one; a block wins over a friendship the guest brought); deletion (usernames and tickets cleared; typed confirmation required).
- `supabase/functions/_shared/handlers.test.ts`: 5 new delete-account tests (token user only, wrong confirmation, refusals before anything is deleted, 500 on failure, CORS).
- Deno is not installed here, so `index.ts` was not type-checked by Deno; it is three lines around the tested handler.

### Limits found while building it

- The merge secret travels through the page's memory during sign-in. Anyone who obtained it within its 15 minutes could pull that guest's server data into their own account. It never leaves the phone otherwise and is stored only as a hash.
- `private.linked()` (verification tiers for achievements) counts Apple and Google identities only. An e-mail-only account does not count as "linked" for those tiers. Changing that would change who qualifies for achievement XP, so it is left as it is and recorded for the owner.
- The merged guest's empty `auth.users` row is not removed by this migration (that needs the service role); the owner's anonymous-user cleanup removes it.

## 4.2 Accounts in the app

Status: Implemented and tested with unit tests against a fake backend. Not run against a real Supabase project (none may be used); needs the owner's settings above and the 4.1 migration before it can work end to end.

### What was added

- `src/net/account.ts`
  - `sendCode(email)`: a guest's e-mail is attached to the guest itself (`updateUser({ email })`), so the code turns the guest into the account with the same id. If Supabase answers that the e-mail already has an account (`email_exists`), a sign-in code is sent instead (`signInWithOtp`, never creating a user).
  - `verifyCode(pending, code)`: `email_change` for the upgrade (no restart, the account state is re-read); `email` or `recovery` for an existing account. Both of those go through the merge.
  - `signInWithPassword`, `sendRecovery`, `finishRecovery(password | null)`, `setPassword` (at least 8 characters on the phone; the server's own rules still apply), `setUsername`, `usernameAvailable`.
  - The merge: the ticket is made while the phone is still the guest. If that fails (offline), the sign-in does not happen, so a guest's data is never stranded. After the sign-in the ticket is redeemed; if that call fails, the ticket is kept in `prost:merge-pending` (phone-only, never backed up) and retried on the next start while it is valid.
  - After moving to another user (sign-in to an existing account, sign-out, deletion): the joined friend profile, season cache and unsent sessions are forgotten, the backup switch goes off, the store app is told the new user id, and the app restarts. A merge from a guest that owned something also asks the store app to restore, so the receipt follows the data to the account (RevenueCat's transfer on restore; no RevenueCat setting changed).
  - `signOut(clear)`: signs out on this phone only (`scope: 'local'`), continues as a new guest; with `clear`, every `prost:` key is removed.
  - `deleteAccount(confirm)`: calls `delete-account`; a 403 is shown as "doesn't match". For an Apple account see "Deleting an Apple account".
- `src/components/AccountSection.tsx` in Settings, above "New phone?", only when the backend is configured. A guest sees one row; an account sees username, password, sign out and delete. Every error kind has its own sentence (English and German, `src/i18n/de/accounts.ts`).

### Tests

- `src/net/account.test.ts` (12): upgrade in place; existing e-mail leads to a sign-in code and a merge in the right order (ticket before sign-in, merge after, identity and restore, restart); no ticket means no sign-in; a failed merge is kept and resumed; wrong code, bad e-mail and rate limit; password sign-in and recovery both merge, recovery restarts only after the new password; wrong password leaves the guest as it was; account state; password and username errors; sign-out keeps or clears local data; deletion needs the confirmation; error mapping.
- `src/components/AccountSection.test.tsx` (2): a guest sees only the way in; every error kind has its own message.

### Limits

- Not verified against a real Supabase Auth server. Error codes come from `@supabase/auth-js` 2.118; if the project's Auth version answers an existing e-mail differently than `email_exists` or `user_already_exists`, the upgrade would show "That didn't work" instead of switching to sign-in.
- The e-mail templates must contain `{{ .Token }}` (owner setting 1). With link-only templates, users would get a link the store app cannot use.
- Signing out while offline: `signOut({ scope: 'local' })` clears the session on the phone even without a connection, but the new guest can only be created online; until then the phone has no user and the account section shows the guest row.
- Size: the main bundle grew from 679.45 kB to 695.00 kB (gzip 211.45 to 215.67 kB), because Settings is part of the startup bundle. Loading the account section lazily would save most of that but needs an offline fallback for the chunk; left for the bundle pass in 4.7.

## 4.3 Apple and Google

Status: Implemented, awaiting simulator/device verification. The native modules are new, so they only exist after a new native build, which is not made here (no EAS builds). The page side and the pure native helpers are unit tested.

### What was added

- Store app (`mobile/`):
  - Dependencies `expo-apple-authentication` (~58.0.3) and `@react-native-google-signin/google-signin` (^17.0.0).
  - `app.config.ts`: `ios.usesAppleSignIn`, the `expo-apple-authentication` plugin, and the Google plugin only when `GOOGLE_IOS_URL_SCHEME` is set; `extra.googleWebClientId` and `extra.googleIosClientId` from the environment. `npx expo config` resolves with and without the Google variables.
  - `src/signIn.ts` (testable): which providers this build offers (Apple on iPhones where the system has it; Google only with real client ids, and on iOS its own id too), and checks of what the page asks for.
  - `src/nativeSignIn.ts`: the native calls. Apple with the page's hashed nonce; Google with the web client id as audience. Cancelling answers `cancelled`; nothing else leaves the phone but the ID token.
  - `App.tsx`: sends `sign-in-options` when the page is ready; answers `sign-in` with the token or why there is none.
- Page:
  - `src/lib/native.ts`: the two messages each way.
  - `src/net/account.ts` `providerSignIn(provider)`: a fresh 32-byte nonce per attempt (Apple gets its SHA-256, Supabase the raw value); `linkIdentity` first, so a guest becomes the account with the same id and an account gains a way to sign in; if the identity already has an account, a guest signs in to it with `signInWithIdToken` and its data is merged (same ticket flow as e-mail); an account is told the identity is taken.
  - `AccountSection.tsx`: "Continue with Apple / Google" on the sign-in sheet (store app only, in each provider's button style), "Connect Apple / Google" rows for an account that lacks them.
  - The achievements hint no longer says Apple or Google linking is unavailable.
- `docs/STORE.md`: the Apple capability, the Google OAuth clients, the three variables and "Manual linking".

### Tests

- `mobile/src/signIn.test.ts` (3): provider availability rules and message checks.
- `src/net/account.test.ts` (4 more): options heard from the store app; a guest links (hashed nonce to Apple, raw to Supabase, no nonce for Google); an identity with an account switches with a merge; an account can't take another account's identity; cancel and unavailable.

### Limits

- Nothing here ran on a phone or simulator. The Apple and Google sheets, the token audience and the Supabase provider settings can only be checked on a device build with the owner's credentials.
- The Google SDK in this version takes no nonce from the app, so the app cannot give Supabase one to compare. "Skip nonce check" therefore has to be **on** for the Google provider (Supabase's Google guide asks for it on iOS). It weakens the protection against a stolen token being used again. Not tried on a phone yet.
- When linking fails because the identity has an account, the same token is used for the sign-in that follows. If Supabase ever refuses a token twice, the user would have to tap again.
- An e-mail account linked to Apple or Google now counts as "linked" for the achievement tiers (`private.linked()` reads `auth.identities`), as it did before for any user with such an identity. An e-mail-only account still does not.

## 4.4 Profiles, friends by username, active now

Status: Implemented and tested (PGlite and unit tests). The migration is not applied to production (on staging since 2026-12-21). Not run against a real Supabase project or on a device.

### What was added

- `supabase/migrations/20261219000000_social_accounts.sql`, with `supabase/rollbacks/20261219000000_social_accounts_down.sql`.
  - `social_profiles.last_seen` and `social_profiles.show_online` (on by default).
  - `social_heartbeat()`: sets `last_seen`, at most once a minute, and not while the switch is off.
  - `social_online(on)`: the switch. Turning it off also clears `last_seen`.
  - `social_friends()` now also returns each person's username (null for a guest) and, for friends only, whether the app was open in the last five minutes. Pending requests and blocked people never show it.
  - `social_me()` now also returns the switch and the user's own username.
  - `friend_add_username(name)`: exact match, ignoring case and outer spaces; the same answers as `friend_add` (which it calls, so blocks and the lookup limit apply). A name that matches nobody, your own name, an account without a friend profile and a blocked pair all answer `not-found`, and a miss still counts against the 100-a-day lookup limit, so names can't be tried for free.
  - `profile_stats(handle default null)`: your own verified stats (games the server saw finish, room wins, room losses, achievements, games per game), or a friend's totals while they share their stats. A friend's games per game are left out on purpose: game by game is the Premium head-to-head, and this free call must not hand it out. Strangers and friends who don't share both get null, so the answer can't tell them apart.
- `src/net/social.ts`: `addTarget` and `addFriendTyped` (one box takes a friend code or a username; `@name`, or anything with `_` or `.` or of another length, is a username; a word that could be either is tried as a code first, then as a username), `addFriendByUsername`, `setOnline`, `profileStats` (never signs in by itself), `readVerified`, and `watchPresence`, started in `main.tsx`: a heartbeat when the app comes to the front on a phone that has joined, then every two minutes while it stays there, nothing while hidden.
- `src/hub/Social.tsx`: the add box says "Friend code or @username"; your own username is shown under your code; friends show `@username` (or the code for guests) and a green dot with "active now"; a third privacy switch "Show when I'm active"; the friend sheet shows their verified totals when they share their stats.
- `src/hub/VerifiedStats.tsx` and `src/screens/Profile.tsx`: a "Verified stats" section under the phone's own numbers, only once the phone has a user on the server, with loading, offline and retry states.

### Tests

- `supabase/tests/socialAccounts.test.ts` (14): username requests (case, spaces, both directions to friends), every `not-found` case, misses counted by the lookup limit, sign-in and profile required; active now only for friends, stale after five minutes, one write a minute, switch off clears and stops it, switch on again; `social_me` username and switch; own stats with wins, losses, achievements and per game, own stats without a friend profile, a friend's totals only while shared and never per game, strangers get null; private helper and `last_seen` closed to phones; rollback restores `social_me` and `social_friends` exactly and the migration applies again.
- `src/net/socialAccounts.test.ts` (8): code or username detection, code-then-username order, reading usernames and active now (friends only, bad usernames dropped), own switch and username, verified numbers cleaned, stats never sign in, the heartbeat (only joined, only in front, stops when hidden, starts again, stops on cleanup).

### Limits

- "Active now" is a heartbeat from the app, not a guarantee. A phone that loses its connection, is killed, or sits in the background shows as active for up to five minutes after the last beat. iOS stops timers in the background, so a phone put away shows the last beat until it goes stale. The screen says "active now", never "online".
- Each heartbeat is one request every two minutes per open app. With many users that is load the owner should keep an eye on; the server writes at most once a minute per user.
- Usernames show to everyone who has a friend relationship or a pending request with the user, and anyone who knows a username can send a request (as with codes). There is no search or browsing of users.
- Verified wins and losses only exist for room games with a winner, so many players will see 0 wins and 0 losses at first. The Profile says so.
- Size: the main bundle grew from 698.52 kB to 700.92 kB (gzip 216.88 to 217.62 kB).

## 4.5 Stories

Status: Implemented and tested (PGlite and unit tests). The migration is not applied to production (on staging since 2026-12-21). Not run against a real Supabase project or on a device. Photos are not implemented (decision D2 is open): the request fixed the ring row, not photo content, and photos would bring a storage bucket, signed URLs and image moderation that nobody has approved.

### What was added

- `supabase/migrations/20261220000000_stories.sql`, with `supabase/rollbacks/20261220000000_stories_down.sql`.
  - `private.stories` (text of 1 to 120 characters, an optional game id, 24 hours), `private.story_views` (seen per viewer) and `private.story_reports` (a copy of the reported text, so the report outlives the story). All closed; functions only. Rows go with the author's or viewer's friend profile, so "Delete my data" and account deletion remove them.
  - `story_post(body, game)`: trims, checks length and game id (`22023`), at most 10 live stories (`54000`), and clears expired stories from the server first.
  - `stories_feed()`: your own and your friends' live stories, yours first, with whether you have seen each. Strangers, pending requests and blocked people see nothing (a block removes the friendship).
  - `story_seen(id)`, `story_delete(id)` (author only), `story_report(id, reason)` (not your own, only what you can see, 20 reports a day as for shared content).
  - `private.story_cleanup()`: the owner can schedule it (pg_cron) so expired stories leave even when nobody posts; the feed hides them either way.
- `src/net/social.ts`: `storyFeed`, `storyRings` (one ring per person, unseen while any story is), `postStory`, `deleteStory`, `markStorySeen`, `reportStory`.
- `src/hub/Stories.tsx`, in Friends above the requests: a sideways row of rings, green while a person has a story you haven't seen, grey once all are seen; yours first with a + to add one. The viewer shows one story at a time with steps, the game and how long ago, Next, and Report (then Block) or Delete for your own. The composer has a 120-character counter and, optionally, one of your recent games. Loading (skeleton rings), empty, error with retry, and offline states.

### Tests

- `supabase/tests/stories.test.ts` (8): friends only and yours first, strangers and pending requests see nothing; seen per viewer and never for a story you can't see; length, game and 10-story limits; expiry from the feed and from the server; author-only delete and block hides; reports keep a copy, not your own, not unseen stories, empty reason filled, 20 a day; profile required, tables and helpers closed, deleted with your data; rollback and reapply.
- `src/net/social.test.ts` (1 more): grouping the feed into rings.

### Limits

- Moderation is a report queue in `private.story_reports` with no tool to read it yet; someone with database access has to look at it. Blocking is immediate for the person who blocks.
- Deleting a story frees a slot, so the 10-story limit counts live stories, not stories posted in a day.
- A guest's live stories are dropped when the guest is merged into an account, because they belong to the guest's friend profile. They expire within 24 hours anyway.
- Seen is sent without waiting; if it fails, the ring stays green on the next load.
- Size: the main bundle grew from 700.92 kB to 707.05 kB (gzip 217.62 to 218.89 kB).

## 4.6 Account sync

Status: Implemented and tested (PGlite and unit tests, including two simulated phones against a fake server with the migration's rules). The migration is not applied to production (on staging since 2026-12-21). Not run against a real Supabase project or on two real phones.

What changed from the plan: conflicts on lists are merged by item id instead of keeping a renamed "other phone's copy", because that keeps both phones' items without inventing names; and changes from other phones are put in place at the next app start rather than at once (below).

### What was added

- `supabase/migrations/20261221000000_account_sync.sql`, with `supabase/rollbacks/20261221000000_account_sync_down.sql`.
  - `private.account_data` (owner, key, value or null for a deletion, revision from one sequence). Closed; functions only.
  - `sync_pull(since)`: the rows changed after a revision. Accounts only (`P0003` for a guest).
  - `sync_push(changes)`: up to 100 changes a call, each with the revision the phone last saw. A stale change gets the server's newer row back and writes nothing, also when two phones send a new key at the same moment. Keys must look like `prost:...`; a value is at most 256 KB; an account at most 400 keys and 5 MB (`54000`, and nothing of that call is kept).
  - `private.delete_data` also removes the synced rows, so "Delete my data" and account deletion include them.
- `src/net/accountSync.ts`:
  - Counters (`prost:stats`, `prost:crew-stats`, `prost:hose-runter:stats`): each phone sends only its own part as `prost:<key>@<device>`, keeps the total for the screens, and works out its own part as the total minus the other phones' parts. Numbers add up; `best` takes the lower; `last`, `v` and names stay each phone's own.
  - `prost:history`: the union of both phones' entries in time order, newest 2,000 kept.
  - Lists whose items all have an `id` (presets, people, boards): on a conflict, both phones' items are kept; the server's version wins for the same id.
  - Everything else: the change sent last wins. A key this phone has never synced takes the account's value the first time.
  - Not synced: the phone-only keys of backups, sync's own state, the device id, room keys and games in progress (`:match`, `:game`, `:session`, `:shared`, `-active`).
  - What comes from the server is kept aside and put in place at the next start, before the first screen (`applyPending` in `main.tsx`). Writing it while the app runs would let an open screen save its old copy over it and undo the other phone's change.
  - Offline: nothing is queued separately. Changes are found by comparing each value with a hash of what was last synced, so they go up whenever sync next runs, also after a restart.
  - Restoring a backup code makes the phone a new device for sync. Its restored counters are replaced by the server's parts when the server has any (so the phone the backup came from is not counted twice), and kept as its own when it has none (a guest's backup).
  - Signing in to another account keeps only this phone's own counts, not the previous account's other phones'.
- `src/net/backupSync.ts`: for an account, the existing sync switch syncs key by key instead of the backup; for a guest nothing changed. It also runs when the app comes back to the front (when due), so changes from other phones arrive.
- `src/components/CloudBackup.tsx`: for an account, the switch reads "Sync with my account". It stays off until the user turns it on, as the backup sync was.

### Tests

- `supabase/tests/accountSync.test.ts` (7): pull and push with revisions, stale changes refused with the newer row, deletions kept, rows per account only, guests and signed-out callers refused, key, size and count limits with nothing kept on failure, closed tables, deleted with the user's data, rollback restores `private.delete_data` exactly.
- `src/net/accountSync.test.ts` (12): counter, history and id-list merging; which keys never sync; a setting arrives at the next start and not before; each phone's games counted once over many syncs and later games added once; presets and history kept from both phones; deletions; offline changes going up later; guests left to the backup code; a restored backup from a syncing phone not counted twice; a guest's restored backup kept; another account keeps only this phone's counts.

### Limits

- Changes from another phone show after the app is restarted, not live. On iPhone the app usually restarts when it has been in the background for a while; a phone that keeps it open sees them later.
- "The change sent last wins" is by when a phone syncs, not by when the change was made. A phone that was offline for a day can overwrite a newer setting from another phone with its older one when it comes back. Counters, history and id lists don't have this problem.
- Deleting an item from an id list on one phone while the other phone still has it brings it back after a conflict (there are no deletion markers per item).
- Values over 256 KB (a party board full of photos) stay on the phone; the backup code still carries them.
- A restored phone's old device part stays on the server and keeps counting (correctly, since it holds games that were played); it is never removed.
- Each phone keeps the server's pending rows in localStorage until its next start, so a full first sync of a large account briefly needs space for both copies.


## 4.7 Browser runs and fixes

Status: Implemented and tested in Chromium against a fake backend. Not run against a real Supabase project, in a simulator or on a device.

### How it was run

A production build with a placeholder Supabase URL, served locally and opened in Playwright Chromium at 390 by 844 (iPhone size), once in English and once in German. Every Supabase request was answered by a fake backend in the test script that follows the migrations' rules for the functions used (social, stories, profile stats, account, sync). An account session was put in place first, as after a sign-in. 16 checks per language:

- Friends: the story ring row (yours first, Lena unseen with a green ring, Jonas seen with a grey ring), the "active now" dot on Lena only, usernames in the list and your own under the code, the privacy switch, the heartbeat sent.
- Stories: the viewer opens Lena's first story and marks it seen, Next goes to her second, Report then Block, her ring turns grey after watching, a new story is posted with a game.
- Adding a friend by username calls `friend_add_username`.
- The friend sheet shows the four verified totals.
- The Profile shows the verified section when opened directly.
- Settings shows "Sync with my account" for an account.

All 32 checks passed and the console had no errors in either language. An offline run shows the offline notice on Friends.

### What the runs found and what was fixed

- The story viewer drew its text and buttons outside the sheet, over the page. An older placeholder, `src/components/Stories.tsx` (fixed sample stories, not shown anywhere), already used the class names `story-view`, `story-body`, `story-ring` and `story-name` for a full-screen viewer. The new Stories now use `hub-story-*` class names. The placeholder is left as it was.
- The add-friend field showed "Friend code or" in English: the translation helper drops a trailing `@word` as a tag, so "@username" disappeared. The string now carries its own tag (`Friend code or @username@input`). German was not affected.
- The verified section on the Profile stayed hidden when the Profile was the first screen opened, because only Settings read the account state. `MyVerifiedStats` now reads it once too (it never creates a user).
- German said "Boards" in two account strings where the app says "Bretter" everywhere else.

### Bundle size

The main bundle grew from 679.45 kB before Phase 4 to 707.53 kB (gzip 219.05 kB), about 28 kB for accounts, sign-in, verified stats, Stories and sync. The account screen and the Stories sheet could be loaded on demand like the games if the start-up size matters; not done, because they are small and Settings and Friends need them on first open.

## Phase 4 summary

| Batch | Status |
| --- | --- |
| 4.1 Accounts on the server | Implemented and tested (PGlite); migration not in production; `delete-account` not deployed |
| 4.2 Accounts in the app | Implemented and tested (unit tests); not run against a real Auth server |
| 4.3 Apple and Google | Implemented, awaiting simulator/device verification and the owner's provider settings |
| 4.4 Profiles, friends by username, online status | Implemented and tested (PGlite, unit tests, Chromium with a fake backend); migration not in production |
| 4.5 Stories | Partially implemented: text stories done and tested; photos not implemented pending D2 |
| 4.6 Account sync | Implemented and tested (PGlite, two simulated phones); migration not in production; not tried on real phones |
| 4.7 Browser runs | Implemented and tested in Chromium with a fake backend |

Migrations written and committed, none applied to production (all are on staging since 2026-12-21):

1. `20261218000000_accounts.sql`
2. `20261219000000_social_accounts.sql`
3. `20261220000000_stories.sql`
4. `20261221000000_account_sync.sql`

They depend on the earlier migrations in `supabase/migrations/`, which are not in production either (a read-only check of production on 2026-12-15 found only the `boards` and `backups` tables and no migration history), and have to be applied in file order after them. Each has a rollback in `supabase/rollbacks/`.

Security, stated plainly: the tables are closed and reached only through functions that check the caller, and the PGlite tests check those rules. That is not proof the system is secure. Nothing has been tested against a real Supabase project, its Auth settings or its rate limits; e-mail sending is Supabase's default sender until a custom SMTP sender is set up; usernames, stories and reports have no moderation beyond report and block; and the online status, stories and sync trust the server's clock and the client's honesty about what it sends (sync values are the user's own data, so a modified app can only damage its own account).

Decisions D1, D2 and D3 were made on 2026-12-16; see 4.8.

## 4.8 The owner's decisions on D1, D2 and D3

Status: Implemented and tested (PGlite, unit tests, Chromium against a fake backend in English and German). The migration is not applied to production (on staging since 2026-12-21).

Decided on 2026-12-16:

- **D1, guests and friends.** Guests can't send or accept friend requests. Social relationships belong to accounts; the local crew stays as it is for everyone.
- **D2, photo stories.** Not at launch. Text stories with an optional game are the launch version. Replaced on 2026-12-26, see 4.9.
- **D3, sign-in.** Google, Apple and e-mail with a password, side by side. E-mail works with any provider and needs no Google or Apple account.

### What changed

- `supabase/migrations/20261222000000_accounts_only_social.sql`, with `supabase/rollbacks/20261222000000_accounts_only_social_down.sql`. It replaces three functions with the same grants:
  - `friend_add` (and so `friend_add_username`): a guest gets `P0003`. An account adding a guest's code gets `not-found`, so guests can't be found either.
  - `friend_answer`: a guest can't accept (`P0003`) but can still decline a request that predates the rule.
  - `story_post`: a guest gets `P0003`.
  - Removing, blocking and groups are unchanged. A guest's old friendships (made before the rule) still move into an account on a merge, as before.
- `src/net/cloud.ts`: `P0003` maps to a new error kind `account`.
- `src/hub/Social.tsx`: Friends reads the account first. A guest sees a card saying friends and stories need an account, with a button to Settings, instead of the friend code and the add field. The Stories row is not shown, and requests can only be declined.
- `src/components/AccountSection.tsx`: after the e-mail code makes a new account, the next step asks for a password (at least 8 characters). The user can still choose to sign in with codes for now; closing the sheet there goes on to the username as before.

### Linking identities

Identities are never merged on an e-mail address alone. A guest joins an existing account only through the merge ticket, after proving the account (the e-mail code, the password, or the Apple or Google token). Supabase links an Apple or Google identity to an e-mail account automatically only when that provider reports the address as verified, which is Supabase's own rule; the app adds no linking of its own by address. This needs checking on a real Supabase project (release verification below).

### Tests

- `supabase/tests/accountsOnlySocial.test.ts` (6): a guest can't send a request by code or username; an account finds nobody behind a guest's code; a guest can't accept an old request but can decline it; accounts still befriend each other; a guest can't post a story, an account can; the rollback restores the earlier definitions and the migration applies again.
- Fixtures in `accounts.test.ts`, `socialAccounts.test.ts` and `stories.test.ts` that befriended guests now use accounts, or write the old friendships directly where a test is about merging them. No assertion was removed.
- Chromium against a fake backend, English and German: a guest on Friends sees the account card, no friend code, no Stories, Decline without Accept, and no stories request; the button opens Settings; sign-up by e-mail code then asks for a password, sends it, and goes on to the username sheet. 9 of 10 checks passed in each language; the failure was the check itself (it counted the Groups name field as an add-friend field; the screenshot shows no add field).

## 4.9 Stories with a picture or a video

Decided by the owner on 2026-12-26: a story is a picture or a video with texts on it, as on Instagram or Snapchat. It replaces the text stories of 4.5, whose ring row lives on as a widget on the home screen. Written and tested locally. **Not applied anywhere**, and Supabase Storage itself has not been tried.

- `supabase/migrations/20270115000000_story_media.sql`: the file's name and the texts (at most 10, 200 characters each, with place, size and colour) on the story, `story_share(p_media, p_texts)`, both also in `stories_feed()` and in a report. The private bucket `stories` takes JPEG, MP4, MOV and WebM up to 50 MB. A phone may add files to its own folder only (30 at most), open its own and those of a friend's live story, and take its own off unless they were reported. `story_post` is no longer called.
- `src/lib/storyFile.ts`: a picture is drawn anew at 1080 by 1920 at most, about 100 to 400 kB; a video may last 30 seconds. The place it was taken is removed from both.
- `src/home/`: `Stories.tsx` (widget), `StoryEditor.tsx` (texts on the picture), `StoryViewer.tsx` (full screen). The server gives a file's address for an hour.
- Files whose story is over are taken off by their owner's app at its next start. **Known limit:** whoever never opens the app again leaves theirs until the account is deleted. A scheduled function on the server would close that.
- `delete-account` removes a person's files before the account: Supabase refuses to delete a user who still owns some. Order: migration first, then this function.

Open, for the owner: applying both on staging and trying them on two phones; who looks at reported stories (4.5, there is still no screen for it); the privacy page, which does not mention stories; and what Storage costs once many people send videos.

## Deleting an Apple account

Added on 2026-12-22. Apple asks apps to revoke its tokens when an account is deleted ([TN3194](https://developer.apple.com/documentation/technotes/tn3194-handling-account-deletions-and-revoking-tokens-for-sign-in-with-apple)).

- **How.** Nothing from Apple is stored, no migration is needed. On the iPhone, deleting shows Apple's sheet once more. The one-time code from it goes to `delete-account`, which first deletes the account and then exchanges the code for a token and revokes that ([generate and validate](https://developer.apple.com/documentation/signinwithapplerestapi/generate-and-validate-tokens), [revoke](https://developer.apple.com/documentation/signinwithapplerestapi/revoke-tokens)). The code counts only if it belongs to the Apple account that is being deleted.
- **It never blocks a deletion.** If Apple cannot be asked (another phone, the website, secrets missing, Apple does not answer), the account is deleted and the app says how to remove prost in the Apple account by hand.
- **Closing Apple's sheet** deletes nothing the first time. Pressing "Delete account" again deletes without Apple.
- **Secrets of the function:** `APPLE_TEAM_ID`, `APPLE_KEY_ID`, `APPLE_PRIVATE_KEY` (the text of the .p8 file) and `APPLE_CLIENT_ID` (the bundle id). All four or none. The key is made in the Apple developer account under Keys with "Sign in with Apple" ([client secret](https://developer.apple.com/documentation/accountorganizationaldatasharing/creating-a-client-secret)). Enter them in the Supabase dashboard, never in the repository or a chat.
- **Tested:** the signature, both requests, a foreign code, refusals and a timeout with a fake Apple; the whole way in a browser with a fake phone, English and German. **Not tested:** real Apple servers, a phone, and whether the wording for the manual way matches the menus of the current iOS.

### Release verification still open (Phase 4)

- Apple sign-in and Google sign-in on real devices, and deleting an Apple account with the real Apple servers.
- The Edge Functions running on Supabase (the Deno type check passes).
- Applying the migrations to a Supabase staging project and checking the security rules there.
- Sync conflicts and deletions on two real phones.
- Account linking and recovery against the real Auth server, including the same e-mail reached through different providers.
