# Premium: security and data

## Entitlements

- **Source:** the purchase provider in the store app. The app sends `entitlements { active }` to the page on every start, after every purchase and after every restore. The page keeps the list **in memory only** (`src/premium/store.ts`).
- **Never in localStorage.** Users can edit `localStorage`, and cloud backups (`collectBackup`) copy every `prost:` key to another phone. A test sets `prost:premium` in storage and checks that it grants nothing.
- **Validation:** ids from the native side are checked against a strict pattern. A message that isn't a list grants nothing. Each message replaces the whole set, so an expired subscription locks again.
- **Offline:** the provider SDK keeps its own signed cache on the device. If the provider can't answer, the app keeps the last list it had in this session. It never invents one.
- **Gates:** UI (`Locked`) and actions (`gated`, and checks repeated at game start, e.g. Number Flip `allowedMode`).
- **Client state is presentation only.** Server actions that need Premium will check a server-side `entitlements` table written by a signed webhook (Phase 2). Until then, no server action trusts a client claim of Premium.
- **Logs:** no purchase tokens and no store error details are logged or sent to the page. The page sees only `ok | cancelled | pending | error | restored`.

## Backups

- Unchanged format. Entitlements are not in a backup. A restored phone gets its purchases back through Restore Purchases, from the store.
- New Premium data (presets, inventory, Phase 2+) will use versioned `prost:` keys. Each is listed here when it is added.

## Supabase (migration `20261201000000_premium.sql`, tested in `supabase/tests/premium.test.ts`, **not yet applied remotely**)

| Object | Who can do what |
|---|---|
| `public.entitlements` | RLS on. A signed-in user selects only their own rows. Only `service_role` (the webhook) writes, through `set_entitlements`, which replaces the whole set. |
| `private.has_entitlement(user, id)` | Not callable by phones (the `private` schema is not exposed, and EXECUTE is revoked). It applies the same rules as the app: Premium covers `no_ads`, `season_pass:*` and `item:*`, and an expired row counts for nothing. Premium never covers `season_item:*` (season rewards, below). |
| `public.my_entitlements()` | Security invoker: the caller's own active rows, through RLS. |
| `public.shared_content` | RLS on. The owner may list their own shares; others see none. Writes go only through functions. |
| `share_content` | Signed in, and **server-side** `has_entitlement(auth.uid(), 'premium')`. At most 200 per owner. `data` must be an object under 64 KB; game and kind must match `^[a-z0-9-]{1,32}$`; the name is 1–40 characters. |
| `get_content(code)` | Anyone with the 6-letter code: about 887 million codes, so they can't be listed. |
| `unshare_content` | The owner only. |
| `content_reports` / `report_content` | Signed in, at most 20 reports per day. Phones can't read reports; a person reviews them in the dashboard. |
| `delete_my_data()` | Now also deletes shared content and the user's reports. Entitlements are **kept**: they mirror the store's purchase records, and a lifetime purchase would never be re-sent. |

- Every new `security definer` function sets `search_path = ''` and has EXECUTE revoked from `public` (and from `anon` where it requires sign-in).
- The webhook's secrets (`REVENUECAT_WEBHOOK_AUTH`, `REVENUECAT_SECRET_API_KEY`) live only in Edge Function secrets. It never logs response bodies.
- Shared presets are user content. Each game checks `data` with its own `importPreset` spec before use, so an unknown version, the wrong game or the wrong shape is refused with a reason. Text from shared presets must go through the store-safe rules in each game that renders it (Phase 3).

## Season sessions, achievements and rewards (migration `20261210000000_verified_sessions.sql`, **not applied to production**, on staging since 2026-12-21)

Details, findings and residual risks: `docs/SEASON_ECONOMY_PROPOSAL.md`, part 6.

| Object | Who can do what |
|---|---|
| `private.games`, `season_rules`, `achievements`, `game_sessions`, `session_seats`, `plays`, `wins`, `xp_ledger`, `achievement_unlocks` | Not readable or writable by phones (schema not exposed, privileges revoked). |
| `session_open`, `session_join`, `session_begin`, `session_finish`, `session_settle` | Signed in. The server keeps every time itself (`now()`), computes XP from its own game list and rules, and takes no XP, time, duration or player count from the phone. One report per seat; one ledger row per source. (The 100 opens a day limit was removed in migration 20270101.) |
| `session_seat(id)` | Signed in: the random code of the caller's own seat, nothing else. Phones in a room tell each other this code to name the winner, never an account id. |
| `achievements_mine()` | Signed in: the caller's own achievements, evaluated on the server from verified plays. The phone cannot unlock anything. |
| `season_current()`, `season_claim()`, `season_rewards()` | Signed in. Claims need the level reached by the capped XP; the premium track also needs `premium` or `season_pass:<id>` and the season still running. Rewards come back as `{season, item}`; the app owns them as `season_item:<season>:<item>`. |
| `delete_my_data()` | Also deletes the user's sessions (not rooms other people played in), seats, plays, wins, ledger, unlocks and claims. |

- Account locks: each call locks only the caller's own account (an advisory lock), never another's, so two finishes can't wait on each other.
- Strong-tier achievements read `auth.identities` (provider `apple` or `google`). No linking exists, so they stay locked.
- Personal data: none new. Sessions store account ids, the game id and server times; nothing about drinking.

## Edge Functions (batch 9 hardening; not deployed)

| Function | Who may call | Limits and checks |
|---|---|---|
| `revenuecat-webhook` | Only with the exact `REVENUECAT_WEBHOOK_AUTH` value, compared in constant time. With no secret set, nobody gets in. | POST only. Body at most 64 KB (413). Invalid JSON gets 400. At most 10 backend users per event. Anonymous RevenueCat ids are skipped. Refuses to run without the RevenueCat key. The event only names whom to re-read: what they own always comes from RevenueCat's REST API. |
| `sync-entitlements` | A signed-in user. JWT checks stay on at deploy. The function also needs a JWT-shaped bearer before it asks the auth server. | The user id comes only from the verified token; the request body is never read. Per-user limit in the database: `claim_entitlement_sync`, at most 6 per 10 minutes, `service_role` only (migration `20261203000000`). Over the limit: 429 with `Retry-After`. If the limiter can't be asked: 503, never unlimited. Another phone, a retry or a changed request can't get around it, because it counts per verified user id in Postgres. |
| both | – | `syncUser` refuses a malformed RevenueCat answer instead of storing it, because an empty set would wipe the user's rows. RevenueCat has 10 s to answer. Only UUID user ids are accepted. Responses carry no purchase details, and nothing is logged. |

- `private.entitlement_syncs` holds only a user id, a window start and a count. Phones can't read it, write it or call the claim function (tested).

## Party grandfathering (local compatibility, not security)

- `prost:party-legacy` (`{ v: 2, boards, drafts }`) notes the boards and drafts that existed the first time a Premium-era version opened Party. Those stay free:
  - legacy boards can be played;
  - legacy drafts can be opened, finished (once) and played.
- Deleting your own boards and drafts is always free.
- The note lives only on the phone and can be edited there. That is accepted: it is a compatibility mechanism, not a security boundary.
  - It frees only that phone's own boards.
  - It never feeds a server entitlement and never unlocks another feature.
  - Sharing and loading boards are checked by the server (`20261202000000_party_premium.sql`).

## Device data

- `prost:presets` holds `{ v: 1, items }`, at most 50 per game and kind. It is part of backups, as intended.
- `prost:kings-cup-setup`, `prost:klatschen-deck`, `prost:ftd:rules`, `prost:palace:setup`, `prost:president:setup`, `prost:arschloch:setup`, `prost:trash:setup`, `prost:rat-screw:setup`, `prost:color-clash:setup`, `prost:who-drinks:setup`, `prost:princess-treatment:setup`, `prost:ten-but:setup`, `prost:beat-the-deck:setup`, `prost:accordion:setup`, `prost:mega-ttt:setup`, `prost:spellbound:setup`, `prost:vierer:setup` and `prost:pub-quiz:setup` (with questions of your own); personal records in `prost:beat-the-deck:records` and `prost:accordion:records` hold the rules and decks picked for the next game. They are checked again (`allowed…`) against the entitlements whenever a game starts, so an edited value plays the classic game without Premium. Text typed by people (custom rules, cards, house rules) goes through the store-safe check before it shows.
- `prost:cosmetics` holds only the picked looks. Ownership always comes from entitlements, so a forged pick shows the free default.
