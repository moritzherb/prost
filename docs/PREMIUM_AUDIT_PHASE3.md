# Premium audit, Phase 3 batch 3.1

Date: 2026-12-15. Branch `claude/phase3-games`. Approved scope: audit every existing Premium feature and gate, fix what clearly contradicts an approved requirement, and add the approved Hose Runter stats gate (Q19). Not in scope and not touched: subscription products, prices, RevenueCat, AdMob, Supabase (production or preview), the No Ads purchase, and every existing gate.

## Result

No existing gate contradicts an approved requirement, so no gate was changed or removed. One gate was added: `hose-runter.stats`. The catalog now has 94 gates, all `requires: 'premium'`, frozen by `src/premium/catalog.test.ts`.

## How the audit was done

1. Every id in `FEATURES` (`src/premium/catalog.ts`) was searched in the code. All 93 existing ids are used by a screen or a rules module.
2. Ids that were not checked on the same line as `useMay`, `mayNow`, `unlocked`, `useFeature`, `gated` or `<Locked feature=…>` were traced to where they are checked:

| Gate | Where it is checked |
| --- | --- |
| `number-flip.survival`, `.daily`, `.time-attack`, `.challenges` | `MODE_FEATURE` in `number-flip/logic.ts`, read by `allowedMode` (a locked mode falls back to Classic) and by the setup |
| `who-drinks.presets` | `DeckPanel.tsx` (`may(features.presets)`, else a `Locked` row) |
| `beat-the-deck.stats` | `SoloSheet.tsx` (`may(features.stats)`, else a `Locked` row) |
| `cosmetics.*` | `Collection.tsx` and `selectedCosmetic`; a locked look falls back to the free one (`revealLook`, for example, falls back to Flip) |
| `game-nights.planner` | `useFeature` in `hub/GameNightsView.tsx` |
| `profile.long-term-stats` | `useFeature` in `hub/LongStatsView.tsx` |
| `season.premium-track` | `hub/SeasonPass.tsx`, locked cells open the paywall |
| `friends.boards` | `useFeature` in `hub/Social.tsx` (twice) |

3. The approved per-game items (spec list P3-U, `docs/PREMIUM_FEATURE_MATRIX.md`) were checked against the code:

| Approved item | Code | Verdict |
| --- | --- | --- |
| Bus Driver: Classic road free; Diamond and Zigzag Premium; ride lengths Premium; custom rides Premium | `BusRide.tsx:187` locks every road except Classic with `bus-driver.roads`; `:205` locks every length except Classic with `bus-driver.length`; `:227` gates custom rides with `bus-driver.custom-ride`; `allowedRide` in `premium.ts` turns a locked ride back into the classic one (`premium.test.ts`) | Matches |
| Kings Cup: own rules, own deck, card reveals | `HouseRules.tsx` gates `kings-cup.rules` and `kings-cup.deck`; `allowedRules` and `allowedDeck` fall back to the classic rules and deck; reveals are the `cosmetics.reveal` looks (Flip free; Spin, Drop and Pop Premium) read by `KingsCup.tsx` through `revealLook` | Matches |
| Rulebreaker (Klatschen): own deck Premium | `Klatschen.tsx` gates `klatschen.deck`; `allowedDeck` returns the original 60-card deck when locked | Matches |
| Party: own boards Premium; Free users can't load friends' boards; deleting is free; the 20 classic pawn colours are free | `party.boards` gates making and editing; `party.share` gates Share and Load board (`Setup.tsx`, and `onShared` in `Party.tsx` opens the paywall); the board and draft menus offer Delete with no gate; boards saved before the gate stay playable (`freeToPlay`, `mayOpenDraft`); `allowedPawn` keeps every classic pawn free (`premium.test.ts` counts 20) | Matches |
| Number Flip: keep the modes and gates, no Custom Scoring | Six gates, no scoring gate | Matches |
| Pigs (Schweinerei): keep the mode gates | `schweinerei.risk` and `schweinerei.challenges`, with `allowedRules` falling back to the classic game | Matches |
| Hose Runter: lives 1 to 10 free (default 5), no presets, long-term stats Premium | Lives: `MIN_LIVES` 1, `MAX_LIVES` 10, `START_LIVES` 5, free; no presets; stats were missing | Stats added (below) |

4. Earlier this phase the 33-game browser sweep ran in English and German, Free and Premium, on the production build (`docs/CODE_SPLITTING.md`); it found no gating problem.

## Hose Runter long-term stats (`hose-runter.stats`)

Approved on 2026-12-15 (Q19) as a new Premium gate under the existing subscription, kept on the phone.

What it shows, in a "Your stats" section of the Pants Down lobby (the host's setup and the guests' waiting screen):

- games, wins, losses and win rate;
- lives lost in all, and per game (one decimal);
- best performance: the fewest lives lost in a game you won;
- a breakdown of everyone this phone played with: games, wins and lives lost each, most games first.

Free users see the section with a locked row that opens the paywall. Every finished game is counted on every phone, Free or Premium, so the numbers are already there when someone unlocks Premium (as Beat the Deck's records do).

How it is counted:

- `logic.ts`: each seat now carries `lost`, the lives it lost so far. A life that is lost and then given back (the one extra life, or the decider when everyone left would go out) still counts as lost. The field is optional: a host on an older version doesn't send it, and those games count no lives lost.
- `stats.ts`: `addGame` adds a finished game. The numbers for "you" count only games this phone played in; a table phone that didn't play only adds to the breakdown. Each game is counted once: its key is the room code plus the last round's cards, so a reload or a second end screen doesn't count it again.
- Stored under `prost:hose-runter:stats`. Damaged data is cleaned on reading (`cleanStats`).
- Players are keyed by their phone's id (the profile's `clientId`), with the name from their latest game.

## Phase 4: migration and cloud sync (documented only, nothing built)

No database change was made in Phase 3. What Phase 4 needs:

- The stats already travel with the existing backup codes, because `collectBackup` (`net/cloud.ts`) copies every `prost:` key except the sign-in ones. Restoring a backup replaces the phone's stats; it doesn't merge.
- Cloud sync across a user's phones needs a merge rule. Totals can't be merged from two copies without double counting, so sync should store finished games (one row per game: room code, game key, the seats with `lost` and the winner) and compute the totals from them. A unique key on (user, game key) keeps a game from counting twice.
- Player identity: the breakdown is keyed by phone id. With accounts, a friend who changes phones becomes a second entry. Phase 4 should map phone ids to account ids where the friend is known, and keep the phone id for guests.
- A server table for this needs a migration, RLS that limits rows to their owner, and an approval before it reaches production.

## Tests

- `src/games/hose-runter/stats.test.ts` (7 tests): the totals, rate, average and best win; one game counted once; a table phone; a seat from an older host; damaged storage; the gate is Premium (and No Ads alone doesn't open it); a Free user sees the locked row.
- `src/games/hose-runter/logic.test.ts`: a new test that `lost` counts every life lost, the extra life and the decider included.
- `src/premium/catalog.test.ts`: the frozen list gains `hose-runter.stats`. No assertion was removed or weakened.
- Browser (Chromium, 390 × 844, production build with a local MQTT broker on this machine, because the public brokers are not reachable from here): a real two-phone room, lives set to 1, played to the end. Run once with a Premium host and a Free guest, and once the other way round. Both times the Free phone showed the locked row, the Premium phone showed the numbers after the game (Games 1, Losses 1, Lives lost 2, the other player 1 game, 1 win), a reload of the guest on the end screen didn't count the game twice, and there were no page errors.

## Not tested

- Real phones, the iOS simulator and the Android emulator.
- The store build in a WebView (only `npm run build:app` was run; it builds).
- Mixed versions in one room (a host without the `lost` field); covered by a unit test only.
- German on screen; the strings are covered by the i18n test.

## Known limitations

- The lobby's setup sections fold, so on the host's phone "Your stats" starts folded, like the other sections there.
- Stats live on the phone: deleting the app's data deletes them, unless a backup code was made.
- The pre-existing lobby text "{lives} lives each" reads "1 lives each" when lives are set to 1. Not changed here.
