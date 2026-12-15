# Phase 4: accounts, profiles, friends, Stories and cloud sync

Branch `claude/phase4-accounts`, started from `claude/phase3-games` at 8b489b2. Requirements P4-A to P4-G in `docs/REQUIREMENTS.md`. This file is the architecture assessment (batch 4.0) and the record of each batch after it.

## 4.0 Assessment

### What exists today

| Part | Code | On the production database |
| --- | --- | --- |
| Identity | `src/net/cloud.ts`: one Supabase anonymous user per install, made the first time the app needs the backend. The session is kept in `prost:cloud-auth`, never in a backup. | Anonymous sign-in is on. |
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

1. While still signed in anonymously, the phone asks for a merge ticket (`account_merge_ticket()`): a random 32-byte secret, stored hashed with the anonymous user id, valid 15 minutes, only for an anonymous user.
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

After a merge the guest user has no rows left. Its empty sign-in stays in `auth.users` until the owner's routine cleanup of old anonymous users (Supabase documents a SQL statement for it); it holds nothing. Local data on the phone stays as it is; cloud sync (below) then merges it with the account's other phones.

### Accounts (P4-A)

- **E-mail first, code based.** Sign up and sign in with a six-digit code sent by e-mail (`signInWithOtp` / `verifyOtp`). A code works inside the store app's WebView, where a magic link would open the browser and miss the app's session. A password can be set afterwards and then used to sign in; it is optional.
- **Recovery.** "Forgot password" sends a code (`resetPasswordForEmail`, then `verifyOtp` type `recovery`), after which a new password is set. Someone who never set a password signs in with a code, so recovery never depends on remembering anything.
- **Apple and Google.** Native sign-in in the store app (`expo-apple-authentication`, Google Sign-In for Android and iOS), returning an ID token over the bridge; the page links it (`linkIdentity`) or signs in with it (`signInWithIdToken`). Google refuses its sign-in page inside a WebView, so a web OAuth redirect is not an option in the store app. On iOS, Sign in with Apple is required by App Review once Google is offered. On the website (no store app) only e-mail is offered. The native modules need a new native build, which is out of scope here: the code is written and unit tested, the native part needs device verification.
- **Usernames.** Chosen once the account is permanent: 3 to 20 characters, letters, digits, `_` and `.`, unique without regard to case, a short reserved list (admin, prost, support, …), changeable at most once every 30 days. Stored in `public.account_profiles` (closed to phones, reached through functions). The friend code stays as a second way to add a friend.
- **Logout.** Signing out of a permanent account starts a fresh anonymous session on the phone. Before that the app syncs, then asks whether to keep this phone's local data (it stays, and later merges into whatever account signs in) or to clear it (a phone that was shared). Purchases go with the account: the store app is told the new anonymous id.
- **Deletion.** A new Edge Function `delete-account` (service role) deletes the user's rows (`delete_my_data`, extended) and then the auth user, after the user confirms by typing their username. Active subscriptions are not cancelled by deleting an account (stores don't allow it); the screen says so and links to the store's subscription page, as the existing Manage button does.

### Profiles and statistics (P4-C)

The profile shows the account's name, username and avatar, and two kinds of numbers, labelled as such:

- **Verified** (from the server: `private.plays`, `private.wins`, achievements): games played to the end and room wins, per game. These are the numbers friends see and leaderboards use, when the person allows it.
- **On this phone** (`src/lib/stats.ts`): including one-phone games and sips, as today.

### Friends and online status (P4-D, P4-E)

The existing social tables are keyed by the user id, so they become account relationships as soon as the user is permanent. Added: find a friend by username (exact match only, no browsing of users), friends shown with username, and "online now". Online is reported by the app itself every few minutes while it is open (`last_seen`), shown as "online" within the last five minutes, and only to friends; anyone can switch it off. It is a heartbeat, not a guarantee, and the screen words it that way ("active now").

Friends features need a permanent account. A guest keeps what it already has (the friend code profile keeps working) but sees "Create an account to add friends" for new requests. **Decision needed (D1):** whether guests should keep the ability to send new friend requests at all. The default implemented is that existing guests keep their profile and friends, and new friend requests need an account.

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
5. Edge Function `delete-account` deployed with the service role key (it is in the repository only).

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
| D1 | May guests (no account) still send friend requests? | No: existing guest profiles keep working, new requests need an account | Yes, one check in `friend_add` |
| D2 | Photo stories at launch? | Implemented, behind a flag | Yes |
| D3 | Offer Google sign-in at all? It makes Sign in with Apple mandatory on iOS. | Both implemented | Yes |
