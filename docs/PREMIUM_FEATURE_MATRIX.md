# prost! Premium: feature matrix

Status: **done** (built, wired to the UI, tested) · **partial** · **exists free** (in the app today without a gate; gating pending) · **todo** · **blocked** (needs an external account or decision).
Access: F = Free, P = Premium subscription, NA = No Ads (standalone), SP = season pass, I = individual item.

Rejected features (must stay absent): listed per game under "Excluded".

## Global

| Feature | Access | Status | Code / tests |
|---|---|---|---|
| Entitlement store, single source of truth | – | done | `src/premium/store.ts`, `entitlements.ts`; `store.test.ts`, `entitlements.test.ts` |
| Feature catalog (typed ids) | – | done (grows per phase) | `src/premium/catalog.ts`; `catalog.test.ts` |
| Lock UI (muted + lock + Premium tag, tappable, labelled) | – | done | `src/premium/PremiumLock.tsx`, `src/styles/premium.css`; `Paywall.test.tsx` |
| Contextual paywall + restore + manage | – | done (UI and bridge); real purchases blocked by the provider | `src/premium/Paywall.tsx`, Settings row; `Paywall.test.tsx` |
| Dev-only entitlement simulator | – | done | `setDevEntitlements` + DEV button; absent from `dist/` |
| Purchase provider: RevenueCat (approved 2026-12-01) | – | done in code (`mobile/src/revenuecat.ts`); live once keys and products are set up (`PREMIUM_BILLING_SETUP.md`) | `entitlementIds.test.ts` |
| No Ads (Premium or standalone) | NA/P | wired (`mobile/App.tsx` `adFree`); real once billing is live | |
| Long-term stats across all games | P | todo (Phase 4) | |
| Cosmetic inventory (cards, tables, dice, icons, avatars, sounds) | P/I/SP/F (achievements) | partial: inventory model; **card backs** (every card game), **card reveals** (Kings Cup), **wheels** (Who Drinks?), **talking-game card designs**, **dice** (Number Flip, Party, 5000, Mäxchen), **tables** (5000, Mäxchen, Schweinerei, Kings Cup, Klatschen, Palace, President, Arschloch), **Number Flip box**, **Party worlds**, **throw characters**; gallery with previews; icons, avatars and sounds later | `src/premium/cosmetics.ts`, `Collection.tsx`; `cosmetics.test.ts` |
| Achievements | F | todo (Phase 5) | |
| Season pass, 8 weeks, two tracks, retroactive claim | F/P/SP | todo (Phase 5) | |
| Store: design, avatar, card/dice/table packs, quiz packs, season passes, No Ads | I | todo (Phase 5) | |
| Server-side entitlement table + webhook | – | done in code; needs migration applied, secrets and deploy (owner) | `supabase/migrations/20261201000000_premium.sql`, `supabase/functions/{revenuecat-webhook,sync-entitlements,_shared}`; `premium.test.ts`, `_shared/revenuecat.test.ts` |
| Versioned presets (save, rename, delete) + sharing (server-side Premium check) + report | P | done as foundation; used per game in Phase 3 | `src/premium/presets.ts`, `net/cloud.ts`; `presets.test.ts`, `premium.test.ts` |

## Games (27; there is no 28th, see the plan's audit)

| # | Game | Premium features | Free stays | Excluded | Status |
|---|---|---|---|---|---|
| 1 | Bus Driver | Custom Ride Editor (road, length, question order, rule for a miss); Diamond + Zigzag roads; Short/Classic/Long lengths (choosing; classic = today's ride, free); save/rename/edit/delete presets; share/load by code | Classic road at classic length; base game | – | **done** (Phase 3 batch 2): `bus-driver/premium.ts`, `RideEditor.tsx`, `BusRide.tsx`; a miss never costs more than 5 sips (§2.12). The spec's "Daily Challenge stays free" has no counterpart in the code: there was none, and none was invented |
| 2 | Hose Runter | none game-specific | starting lives | custom modes/presets/editors | n/a (globals only) |
| 3 | Kings Cup | Rules editor (13 values); deck builder; reveal animations | Classic deck | – | **done** (Phase 3 batch 5a): `kings-cup/premium.ts`, `HouseRules.tsx` (rule sets and decks as presets; card backs, reveals and tables in one sheet); a deck holds 8–52 cards and 1–4 Kings (§2.12); the 8, Jack, Queen and King keep their game effect, a custom rule changes what the card says; rules and deck are fixed when the first card is drawn; tests `premium.test.ts`, `cosmetics.test.ts` |
| 4 | Klatschen | Deck editor: toggle, frequency, custom cards (title/description/icon); save/rename/delete; share | 60-card deck | custom standing rules | **done** (Phase 3 batch 5a): `klatschen/premium.ts`, `DeckEditor.tsx`; 8–60 cards, 1–4 clap glasses, up to 20 cards of your own; tables; tests `premium.test.ts` |
| 5 | Fuck the Dealer | Rules editor; presets save/edit/share; card order; fails before dealer change; Reverse Dealer; Survival; correct-guess rewards; custom right/wrong rules; non-alcohol scoring | Classic | – | **done** (Phase 3 batch 5a): `fuck-the-dealer/premium.ts`, logic `rules`/`lives`, `RulesPanel.tsx`; rewards capped at the classic 6 and 3, the Reverse pot at 10 (§2.12); points scoring needs no drinking; the host's Premium sets the room's rules; tests `premium.test.ts` |
| 6 | 5000 | Custom Target (1,000–20,000); Custom Entry (0–1,000); Custom Penalties (0–1,000); rule sets save/rename/edit/delete/share/load; Team Mode (2+ teams, shared score, turns alternate, target fixed 5,000); dice designs; tables | Classic | Custom Scoring (stays absent) | **done** (Phase 3 batch 4): `five-thousand/premium.ts`, logic `rules`/`side` (old shared games play on); tests `premium.test.ts` |
| 7 | Mäxchen | House rules (blind shake, equal values, Mäxchen cost 2 or 1) saved as presets; points / lives scoring; Tournament (set rounds, fewest points); dice designs; tables | Classic | – | **done** (Phase 3 batch 4): `maexchen/premium.ts`; tests `premium.test.ts` |
| 8 | Schweinerei | Risk Mode (points only); Tournament (best of 3/5/7); throw characters (cows, ducks, frogs; same shape and odds); tables; custom challenges (own bonus throws, points to win) as presets | Classic | – | **done** (Phase 3 batch 4): `schweinerei/premium.ts`, `RulesEditor.tsx`; end-of-game sips capped at 10 at any target; tests `premium.test.ts` |
| 9 | Speed | Hand limit/start cards; Best of 3/5; Sudden Death; Team Relay; match builder presets | Classic duel | – | todo |
| 10 | Palace | Special-card editor (2, 3, 7, 10); Classic/Chaos/Hardcore sets; Tournament; presets | Classic | Custom Starting Setup | **done** (Phase 3 batch 5b): `palace/premium.ts`, logic `rules`/`dir`, `RulesPanel.tsx`; each of 2, 3, 7, 10 starts again, copies, lowers, clears or does nothing; Chaos (8 skips, Jack turns the direction), Hardcore (no risk, four of a kind only cards); tournament of 3/5/7 games (most wins); dealing unchanged (Custom Starting Setup stays absent); tests `premium.test.ts`, `premium/tournament.test.ts` |
| 11 | President | Exchange count/off; Classic/Chaos/Reverse; Tournament; presets | Classic | Custom Ranking System | **done** (Phase 3 batch 5b): `president/premium.ts`, logic `rules`/`flipped`/`points`, `RulesPanel.tsx`; exchange 0–3 cards; Chaos (revolution on four of a kind), Reverse (low beats high); tournament of 3/5/7 rounds, points by place; ranks unchanged (Custom Ranking System stays absent); tests `premium.test.ts` |
| 12 | Arschloch | Events editor incl. four-of-a-kind; losing condition other than four Jacks; Classic/Double Trouble/No Mercy; Tournament; presets | Classic | – | **done** (Phase 3 batch 5b): `arschloch/premium.ts`, logic `rules`, `RulesPanel.tsx`; loser value 7–A, 3 or 4 of it; four of a kind hand out 0–3; Double Trouble (two loser values), No Mercy (always higher); with custom rules a pile costs at most 10 sips (§2.12); tournament of 3/5/7 games (fewest losses); tests `premium.test.ts` |
| 13 | Horse Race | Track length, side cards; Championship; Mystery Race; points/chips betting; presets; figure/track collections; animation/commentator styles | Classic | – | todo |
| 14 | Trash | Jack rules/values editor; Speed/Chaos Trash; Tournament; starting slots; presets | Classic | – | **done** (Phase 3 batch 6a): `trash/premium.ts`, logic `rules`, `RulesPanel.tsx`; Jacks wild / wild but fixed / dead, Kings wild; Speed (a round costs two slots), Chaos (a thrown Queen turns a card back down); 4–10 starting slots; tournament of 3/5/7 matches; one phone and rooms; tests `premium.test.ts` |
| 15 | Who Drinks? | Fate editor; fate packs; category filters; presets + share; wheel designs; non-alcohol consequences | Classic tasks, wheel | – | **done** (Phase 3 batch 6b): `who-drinks/premium.ts`, `packs.ts` (Party, Funny, Dares, Couples, Brain Games: alcohol-free), shared `premium/deck.ts` + `DeckPanel.tsx`; fates of your own with categories, filters, saved/shared decks; points or harmless-tasks-only scoring (no drinking fates); wheels (look, motion, sound). The classic wheel and fates are unchanged; tests `premium.test.ts`, `premium/deck.test.ts` |
| 16 | Princess / King Treatment | Card editor + categories; packs; category filters; custom verdicts; presets; voting visuals | Basic game, default verdicts | – | **done** (Phase 3 batch 6b): `princess-treatment/premium.ts`, `packs.ts` (Dating, Relationships, Luxury, Funny, Toxic Traits, Couples), shared deck; verdicts of your own (label, colour, icon), fixed at the start; card designs and tables. Voting visuals are the card designs and verdict colours (no new characters, see open issues); tests `premium.test.ts` |
| 17 | He's a 10/10, but… | Card editor + categories; packs; filters; custom modes/wording; presets; designs | Basic + classic modes | – | **done** (Phase 3 batch 6b): `ten-but/premium.ts`, `packs.ts` (Dating, Relationships, Red Flags, Green Flags, Funny, Toxic Traits, Couples), shared deck; up to 6 modes of your own (name and lead, e.g. “They’re a 10, but…”); card designs and tables; tests `premium.test.ts` |
| 18 | Party | Board packs (Beach bar, Ski hut, own worlds); board editor (create/save/edit/share); load friends' boards; pawn collection (Gold, Disco, figures); game settings (short game, one/two/small die, exact or reach finish, a 6 rolls again); worlds (Neon night, Sunset, Forest) + dice designs | 2 built-in boards (`FREE_BOARD_IDS`); legacy boards and drafts (grandfathered); 10 classic pawns; classic rules; deleting own boards and drafts | Tournament | **done** (Phase 3 batches 2–3): `party/premium.ts`, `boards.ts`, `Setup.tsx`, `Play.tsx`, cosmetics `party-world`; server checks in `20261202000000_party_premium.sql` (not applied); tests `premium.test.ts`, `legacy.test.ts` |
| 19 | Egyptian Rat Screw | Slap rules; Classic/Chaos/Survival; Tournament; presets | Classic | Custom Deck Settings | **done** (Phase 3 batch 6a): `rat-screw/premium.ts`, logic `rules`/`dir`/`lives`, `RulesPanel.tsx`; each slap rule on/off, up to 6 combinations of your own (a value, or two values on top of each other); Chaos (a 7 turns the direction), Survival (3 lives); tournament; the deck is unchanged (Custom Deck Settings stays absent); tests `premium.test.ts` |
| 20 | Color Clash | Chaos/Reverse modes; deck builder (existing types only); Tournament; presets; "Dazwischen Werfen" option | Full Classic | generic Custom Rules Editor | **done** (Phase 3 batch 6a): `color-clash/premium.ts`, logic `rules`/`deckFrom`/`jumpIn`, `RulesPanel.tsx`; Chaos (+2 and +4 answer each other), Reverse (starts the other way, the next number down fits); deck builder over the existing card types and colours only; Dazwischen werfen exactly as specified (identical card, out of turn, thrower takes over); tournament; no generic rules editor; tests `premium.test.ts` |
| 21 | Spellbound | Team Mode; rounds/distribution; Tournament; fantasy card themes | Classic | rule sets, Chaos/No-Trump, presets | todo |
| 22 | Number Flip | Team 2v2; advanced settings (6–12 box, rounds, time limit); Tournament (lowest total or most rounds won, team rankings); custom challenges (save/rename/edit/delete/share/load by code/report); box and dice designs; Survival; Daily; Time Attack | Classic, boxes 1–9 and 1–12, Normal/Hard | – | **done** (Phase 3 batch 1): `number-flip/premium.ts`, `ChallengeEditor.tsx`, `premium/PresetShelf.tsx`, `premium/Collection.tsx`; tests `premium.test.ts`, `PresetShelf.test.tsx`, `cosmetics.test.ts` |
| 23 | Mega Tic Tac Toe | Blitz; Best of 3/5; Ultimate Challenge; board settings; Tournament; custom start positions; designs | Classic | – | todo |
| 24 | Beat the Deck | Difficulty + stacks 5/9/12; Survival/Time Attack/Perfect Run; daily/weekly; custom challenges; designs; advanced stats | Classic | – | **done** (Phase 3 batch 6c): `beat-the-deck/premium.ts`, logic `rules`/`lives`/`failed`, shared `premium/solo.ts` + `SoloSheet.tsx`; 5/9/12 places, easy/normal/hard; Survival (3 lives), Time attack (3 min), Perfect run; daily and weekly cards (the same for everyone, classic rules); challenges of your own (card codes, saved/shared); personal records (win rate, best, streaks); card backs and tables; tests `premium.test.ts`, `premium/solo.test.ts` |
| 25 | Accordion | Same-rank/same-suit/larger-move sets; difficulty; undo + history; daily/weekly; custom challenges; designs | Classic | – | **done** (Phase 3 batch 6c): `accordion/premium.ts`, logic `rules`/`deckFor`; only rank / only suit / up to 5 back; 52/40/32-card decks, 1–4 cards at the start, easy/normal/hard reach; undo and the move history; daily and weekly cards; challenges of your own; card backs and tables; tests `premium.test.ts` |
| 26 | 4er / Vierer | Custom scoring; Classic/Hardcore/Strategic; round enable/order; round frequency/flow; Tournament; Team 2v2; designs; presets | Classic | – | todo |
| 27 | Pub Quiz | Question editor; quiz packs; advanced settings; presets; Sudden Death/Speed/Wager (points)/Survival; designs; all other categories and knowledge-based types | **Decided 2026-12-01:** General Knowledge, Geography, History, Sports, Music & Movies; basic difficulty levels; classic open-answer questions only (no multiple choice) | – | todo (Phase 3) |

## Hub and social (Phase 4)

| Area | Free | Premium | Status |
|---|---|---|---|
| Discover | games, achievements, Free Pass, previews | Premium modes/packs, events, Premium Pass claims | todo |
| My Profile | basic profile, stats, badges | styling, exclusive cosmetics, long-term stats, history | todo |
| Friends | add/invite, profiles, list, join sessions/groups | private leaderboards, head-to-head, rivalries, group stats | todo |
| Game Nights | normal sessions | planner, order/duration, presets, recurring, Host Mode, session rules; free guests join | todo |
| Collection & Studio | free designs, achievement rewards, standard presets | Premium designs, themes, icons, avatar/sound packs, loadouts, personal presets | todo |
| Activity Feed / Titles & Badges / Shared Groups | basic groups free | advanced analytics | todo |
| Cloud Sync | – | – | todo; extends the existing backup |

## Native (Phase 6)

| Item | Status |
|---|---|
| iOS WidgetKit (Today View, Home, Lock Screen) | todo; device verification by the owner |
| Android widgets + launcher shortcuts | todo; device verification by the owner |
| Deep links `prost://hub/...` | todo |
