# prost! Premium: release notes (first release)

These notes are for the store text, the "What's new" text and the support FAQ. **The app has not been released yet.** The first release has no existing users, so nothing moves from free to Premium for anyone and nothing is grandfathered. The Free/Premium boundaries below apply from day one. Written as of batch 9 (pre-release hardening).

## Free and Premium at a glance

Every game's base game is free. Premium adds rules, modes, editors, presets, packs and looks on top of it. The full list per game is in `PREMIUM_FEATURE_MATRIX.md`. The boundaries players are most likely to ask about:

| Game | Free | Premium |
|---|---|---|
| Pub Quiz | Categories: General Knowledge, Geography, History, Sports, Music & Movies (in the app: Film & TV, Music & stars). Classic open questions. Easy and Medium. Room quiz and one-phone quiz, 10/20/30 questions, the buzzers. | All other categories (Science, Food & drink, Gaming, Art & fashion, Mythology, Reality TV, Decades). The special question types (True or false, Estimate, What came first, Two truths and a lie, Odd one out, Wordplay & logic, Badly explained, Connections). Hard and Impossible. Quiz packs (Couples, Party & Pop Culture), questions of your own, advanced settings, Sudden Death/Speed/Wager/Survival, saved quizzes, quiz designs. |
| Number Flip | Classic, the 1–9 and 1–12 boxes, Normal/Hard | Tournament, Survival, Daily challenge, Time attack, advanced settings, teams, challenges |
| Bus Driver | The Classic route, the Daily challenge (today's cards, the same for everyone) | Diamond and Zigzag routes, ride lengths, the ride editor |
| Party | The free boards, the classic pawns (20 colours), deleting your own boards | Making, editing, saving and sharing boards, loading boards by code, board packs, the 12 special pawns, game settings |
| Horse Race | The classic race: 5–8 rows, a side card in every row, sips | 3–12 rows, fewer side cards, Championship (3 or 5 races), Mystery Race, points instead of sips, highest stake, presets, race looks. A Championship and a track over 8 rows are always played for points. Mystery effects only move Aces and never add drinking. |
| Room games | Every classic game | The host's Premium sets the room's rules. Free players in the room play them. |

**The prost! Hub (new, 2026-12-08):** the dock's third app opens the Hub: Discover, My Profile, Friends, Game Nights and Collection & Studio.

| Area | Free | Premium |
|---|---|---|
| Friends | Friend codes, requests, blocking, groups, the activity feed, privacy switches, playing together and inviting | Leaderboards, head-to-head and group stats (checked on the server) |
| My Profile | Profile, stats, badges and a title | Long-term stats and history |
| Game Nights | Play now | The planner: order, duration, date, repeat |
| Progress | Achievements; the Season Pass's free track (when a season runs) | The Season Pass's Premium track, including levels reached before buying |
| Backup | Backup code, Cloud Sync ("Keep my backup up to date") | – |

Nothing in the Hub is about how much anyone drinks. Friends, groups, Cloud Sync and the Season Pass need the server; offline, games still count on the phone.

**Purchases (FAQ):**
- **Restore:** if Restore finds nothing, sign in to the App Store or Google Play account you bought with, then restore again. On a new phone, Restore moves the purchase to it.
- **Manage subscription:** this appears in the Premium sheet for subscribers and opens the store's subscription page.
- **Payment:** goes through Apple or Google; prost! never sees payment details.

**In the app:** a locked option shows a Premium badge and opens the paywall. It is a choice like any other for screen readers. The free Pub Quiz setup lists which categories, question types and levels are free. If Premium ends, a saved pick that includes Premium content plays its free part and shows a notice. Nothing is deleted, and the content comes back with Premium.

**Suggested store text (EN):** "Pub Quiz is free with General Knowledge, Geography, History, Sports and Music & Movies, classic questions at Easy and Medium. Premium adds every other category, special question types, Hard and Impossible, quiz packs, your own questions and new modes."

**Suggested store text (DE):** "Pub Quiz ist kostenlos mit Allgemeinwissen, Geografie, Geschichte, Sport sowie Musik & Film, klassischen Fragen in Leicht und Mittel. Premium bringt alle weiteren Kategorien, besondere Fragetypen, Schwer und Unmöglich, Quiz-Pakete, eigene Fragen und neue Modi."

## Always free

- Every game's base game.
- Hose Runter's starting lives (1 to 10, set by the host before dealing).
- Bus Driver's Daily challenge.
- Deleting your own Party boards and drafts, from the ⋯ menu on each one.
- Settings → Cards: the classic card backs and the classic flip.
- Achievements (when they ship).

## Technical notes for the release

- **Release blockers** are listed in `PREMIUM_RELEASE_READINESS.md`. The real-device room test is in `PREMIUM_ROOM_TEST_PLAN.md`. Neither has been run yet.
- Apply `supabase/migrations/20261201000000_premium.sql`, `20261202000000_party_premium.sql` and `20261203000000_sync_rate_limit.sql` before the first release that sells Premium, and before `sync-entitlements` is deployed. This needs the owner's approval and the backup confirmation. Builds made before `20261202000000` (internal test builds only) can't load shared Party boards once it is applied.
- Party's legacy-board grandfathering (`prost:party-legacy`) only marks boards saved before this version. A fresh install has none, so it does nothing at the first release. It is a compatibility aid, not a security boundary.
- Premium rules in room games need every phone in the room on a version that knows them:
  - Fuck the Dealer, Palace, President, Arschloch
  - Trash, Egyptian Rat Screw, Color Clash, Spellbound, 4er
  - Pub Quiz, Speed, 5000

  If one phone can't play them, the room plays the classic rules and the lobby says who needs to update. This guards future version differences.
- `sync-entitlements` lets each user sync at most 6 times in 10 minutes. The app syncs only after a purchase, a restore, or once a session for someone who owns something; opening the paywall doesn't sync. Normal use stays far below the limit.
- The privacy policy and the store privacy forms must cover purchases through RevenueCat before release (`PREMIUM_STORE_PRIVACY.md`).
- Room compatibility starts with the first release: every released version knows every current room capability. Unreleased internal builds are not supported (`PREMIUM_ROOM_TEST_PLAN.md`, "Compatibility boundary").
