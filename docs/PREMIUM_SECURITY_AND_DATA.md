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
| `private.has_entitlement(user, id)` | Not callable by phones (the `private` schema is not exposed, and EXECUTE is revoked). It applies the same rules as the app: Premium covers `no_ads`, `season_pass:*` and `item:*`, and an expired row counts for nothing. |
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
