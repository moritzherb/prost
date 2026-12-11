# Premium: open issues from Phases 1–2

Fix anything marked **before billing** before live purchases are switched on.

## Fixed

- `set_entitlements` with null input wiped a user's rows. It now refuses, and this is tested.
- Two RevenueCat ids mapping to one entitlement failed the whole sync. The longer one now wins, and this is tested.
- Two webhooks for one user at the same moment could interleave. There is now a per-user advisory lock.
- Reopening the paywall during a purchase re-enabled Buy. It now stays busy until the store answers (`Paywall.tsx`; no component test, because the repo has no DOM test setup).
- A `Purchases.configure` error would have crashed the store app shell. The app now falls back to selling nothing (`mobile/App.tsx`).

## Open

| # | Issue | Where | Severity |
|---|---|---|---|
| 1 | Check the RevenueCat webhook and REST fields, the entitlement id characters and the pricing against current docs (host blocked here) | `PREMIUM_BILLING_SETUP.md` | **before billing** |
| 2 | ~~The store app trusts any UUID the page sends as identity~~ **Reviewed (batch 9):** documented in PREMIUM_BILLING_SETUP.md "Identity lifecycle"; low risk, upgrade path kept. | `mobile/App.tsx` (`shortcut:` comment) | low while the page renders no untrusted HTML |
| 3 | ~~`sync-entitlements` has no per-user rate limit~~ **Fixed (batch 9):** `claim_entitlement_sync`, 6 per user per 10 minutes (migration 20261203000000, not applied). | `supabase/functions/sync-entitlements` | before billing (it costs RevenueCat API calls) |
| 4 | `has_entitlement` ignores `SOLD_SEPARATELY` (empty today) | migration and `src/premium/entitlements.ts` | change both together when the list is used |
| 5 | The RevenueCat customer-info listener is never removed. Harmless, because the app shell never remounts. | `mobile/src/revenuecat.ts` | low |
| 6 | ~~Restore failure shows the purchase-failure text~~ **Fixed (batch 9):** own messages for a failed restore and a restore that finds nothing. | `src/premium/Paywall.tsx` | low |
| 7 | ~~"Manage subscription" is shown while there is no management URL~~ **Fixed (batch 9):** shown only with a destination (`mobile/src/manage.ts`). | `src/premium/Paywall.tsx` | low |
| 9 | ~~Locked Number Flip modes and card backs sit inside radiogroups without the radio role, and there is no arrow-key navigation~~ **Fixed (batch 9):** locked choices are radios; arrow keys app-wide (`lib/radioKeys.ts`). | `NumberFlip.tsx`, `Collection.tsx` | accessibility |
| 10 | `get_content` and `get_board` have no rate limit against guessing codes | migration | low (887 million codes) |
| 11 | The 200-per-owner share cap is not serialized | migration | low |
| 12 | ~~`revenuecat-webhook` and `sync-entitlements` were never type-checked or run in Deno~~ **Partly (batch 9):** type-checked and run in Deno 2.9.6 against a local Supabase stand-in; the Edge Runtime and real RevenueCat are still unverified; not deployed. | `supabase/functions` | before deploy (`supabase functions serve` locally) |

## Phase 3 batch 1 (Number Flip) — deferred minor findings

| # | Issue | Where |
|---|---|---|
| 13 | ~~Report gives no confirmation, and the reported preset stays in the list~~ **Fixed (batch 9):** confirmation (or failure) message; the reported preset is deleted from the phone. | `PresetShelf.tsx` |
| 14 | ~~Share has no busy state, so a double tap creates two codes; Share also shows when the backend is off~~ **Fixed (batch 9):** one request and one code per content; Share disabled while sharing, hidden without a backend. | `PresetShelf.tsx` |
| 15 | ~~Accessibility: the preset `radiogroup` has no label and mixes in other buttons; the Custom box lock sits inside a radiogroup (the stepper buttons now name their setting: shared `components/Stepper.tsx`)~~ **Fixed (batch 9):** the preset list is a labelled list with pressed buttons; the Custom box lock is a radio. | `PresetShelf.tsx`, `NumberFlip.tsx` |
| 16 | The Time attack text still says 45 seconds when another limit is set | `NumberFlip.tsx` |
| 17 | Play again on a challenge saves the challenge's box and level as the user's own setup | `NumberFlip.tsx` `start` |
| 18 | The box built ahead uses the raw setup size, not a challenge's size, and isn't rebuilt after a new look is picked. The game is correct, just slower to start. | `NumberFlip.tsx` |
| 19 | When the picked challenge has been deleted, "Let's go" is disabled with no explanation | `NumberFlip.tsx` |
| 20 | During a "most rounds won" tournament, the in-game stat shows points | `NumberFlip.tsx` |
| 21 | Old best-score keys stay in storage after a challenge is edited or deleted (tiny) | `challengeKey` |
| 22 | No screen test for the results with teams and tournament together (the repo has no DOM test setup); the logic is tested | `NumberFlip.tsx` |

## Phase 3 batch 2 (Bus Driver, Party)

| # | Issue | Where | Severity |
|---|---|---|---|
| 23 | New migration `20261202000000_party_premium.sql`: `share_board` and `get_board` require Premium on the server. **Not applied.** Wait for the same backup confirmation as the first migration. Its rollback is `supabase/rollbacks/20261202000000_party_premium_down.sql`, tested. | `supabase/` | apply with 20261201 |
| 24 | Legacy Party boards and drafts are noted on the phone (`prost:party-legacy`, v2), the first time this version opens Party. **This is a compatibility aid, not a security boundary** (accepted by the owner, 2026-12-01). Someone who edits localStorage can free their own boards on their own phone. It never unlocks another Premium feature (tested), the server never reads it, and sharing and loading stay checked on the server. | `games/party/boards.ts` | accepted |
| 25 | A damaged legacy list (even one that isn't JSON) counts as none. A user with damaged storage would see their old boards locked, though not deleted. This is tested. | `boards.ts` | low |
| 26 | ~~Party Premium content~~ **Done:** board packs, pawn collection, game settings, worlds | Party | done |
| 27 | The custom ride editor doesn't say why Save is off when the questions are out of order (it is just disabled) | `RideEditor.tsx` | minor |
| 28 | The Diamond road's description still says "1-2-3-2-1" on short and long rides | `BusRide.tsx` | minor |
| 29 | `BOARD_ROWS` and `BOARD_QUESTIONS` repeat `boardLayout(…, 'classic')` and can drift. `BOARD_QUESTIONS` is now unused. | `bus-driver/board.ts` | minor |
| 30 | No test for the stay rule together with a deck reshuffle | `bus-driver/ride.ts` | minor |
| 31 | **Release note:** once `20261202000000_party_premium.sql` is applied, app builds from before it can't load shared boards. They get the generic "That didn't work" message. | release | note |
| 32 | ~~Free users can't delete their legacy boards~~ **Fixed:** a ⋯ menu on every board and draft of your own has Delete, free for everyone (owner decision 2026-12-01) | Party | done |
| 33 | ~~Legacy drafts locked~~ **Fixed:** drafts saved before Premium open for free, can be finished into a free board, then played and deleted. Each legacy draft is grandfathered once: finishing it uses its grandfathering up. Tested in `legacy.test.ts`. | Party | done |

## Phase 3 batch 3 (Party content)

| # | Issue | Where | Severity |
|---|---|---|---|
| 34 | The 12 special pawns (Gold, Disco, the figures) are Premium from the first release, per spec 6.18 ("free users have only the default pawns"). A saved special pawn shows as the next free classic one. | Party | note for release |
| 35 | Victory conditions are "land on the finish exactly" (today's rule) and "reach it". A podium mode, playing on after the first finisher, was not built: it would cut through seat swaps, leaders and the prison logic. | Party | owner may ask for more |
| 36 | Board packs use only field kinds the free boards already have (and so their store-safe wording). No new field types. | Party | note |
| 37 | ~~More than 10 players got repeated pawns~~ **Fixed:** 20 classic colours; past them, any unused pawn is given rather than a repeat | Party | done |
| 38 | "A 6 rolls again" followed by a Roll-again field gives one extra roll, not two; a 6 that lands on prison shows "A 6: roll again" (it works, but reads oddly) | `Play.tsx` | minor |
| 39 | A short game can start a pawn on a prison or mole field without triggering it (only bridges are skipped) | `party/premium.ts` `startField` | minor |
| 40 | A Premium user editing a legacy board (or finishing a non-legacy draft based on one) keeps its legacy id, so it stays free after Premium ends. A narrow gap under owner decision 2. | `Party.tsx` | minor |
| 41 | No screen test for the legacy `onSave` branch (the repo has no DOM test setup); `finishDraft` is tested directly | tests | minor |

## Phase 3 batch 4 (5000, Mäxchen, Schweinerei)

| # | Issue | Where | Severity |
|---|---|---|---|
| 42 | ~~One-phone only~~ **Fixed (batch 8):** online 5000 rooms carry the host's Premium rules and teams (`roomGame`, `checkedGame`, capability `rules-5000-1`); an older phone in the room plays the classic game. Part of the two-device test (#70). | 5000 | done |
| 43 | Schweinerei throw characters are painted versions of the same figure (cow spots, duck and frog colours), not new models. Shape, hit areas and odds are unchanged, as the spec requires. | Schweinerei | note |
| 44 | Tables apply to 5000, Mäxchen and Schweinerei (the games with a table surface); card games keep their own | cosmetics | note |
| 45 | On a table of the same colour (ruby dice on velvet, jade on felt, midnight on midnight), dice lose their outline. The pips still read. | cosmetics CSS | minor |
| 46 | The end-of-game sip cap in Schweinerei (`loserSips`, at most 10) is tested, but the screen doesn't show those sips yet | Schweinerei | minor |
| 47 | With equal values allowed, the Mäxchen hint still says "now beat {value}" | Mäxchen | minor |
| 48 | A shared 5000 rule set of `{}` loads as the classic rules; a shared Schweinerei bonus with only `side-dot` shows the Sider pill as off | presets | minor |

## Phase 3 batch 5a (Kings Cup, Klatschen, Fuck the Dealer)

| # | Issue | Where | Severity |
|---|---|---|---|
| 49 | Fuck the Dealer is played on two phones. The host's Premium sets the room's rules and mode; the deck phone only shows them, so a free deck phone plays a Premium host's rules. | `FuckTheDealer.tsx` | note (as intended: one Premium phone runs the game) |
| 50 | A Fuck the Dealer game saved on the host phone and continued after the app restarts keeps the rules it started with, even if Premium has ended since. New games and Play again check Premium again. Checking a continued game would need the entitlements, which arrive after the page starts. | `FuckTheDealer.tsx` | note |
| 51 | Kings Cup: a deck closed while invalid (under 8 or over 52 cards) plays the classic deck. The sheet says so in red, but doesn't stop you closing it. | `HouseRules.tsx` | minor |
| 52 | Kings Cup rule sets and decks are changed in place in the sheet and saved as a new preset with New; changing a picked preset doesn't update it (Mäxchen's pattern). Klatschen decks are edited and saved in the editor (Number Flip's pattern). | Kings Cup | minor |
| 53 | The card reveal applies to Kings Cup only. Klatschen's card has its own comic animation (it shoots off the stack); Fuck the Dealer shows its card on two phones. | cosmetics | note |
| 54 | Fuck the Dealer: a custom value order changes higher/lower and the pad's order; the piles on the table stay 2 to Ace. | `FuckTheDealer.tsx` | note |
| 55 | No screen test for the rules sheets (the repo has no DOM test setup); the logic is tested and the screens were checked in a browser | tests | minor |
| 56 | ~~Older apps in a room play Premium rules by the classic ones~~ **Fixed:** each phone now says what it can do when it joins (`caps` in the room hello, `RULES_CAP`). If any phone in the room has an older app, the host's game starts (and goes on) with the classic rules, and the lobby says who needs to update. An app from before this version never sends `caps`, so it always counts as older. | `net/protocol.ts`, room lobbies | done |
| 57 | Fixed after review: preset text from a friend's code is made store-safe on loading (so editors never show it raw); the dealer's pot is capped at 10 under any custom rules; saved and received games have their rules re-checked (`cleanFtd`); a deleted or locked Klatschen deck no longer plays; duplicate card ids from a code are dropped; the order editor no longer swaps the ends; Kings Cup no longer re-deals the ring on opening; Survival shows "Finish game" when one player is left; the points tally lists the fewest first. | batch 5a | done |

## Phase 3 batch 5b (Palace, President, Arschloch)

| # | Issue | Where | Severity |
|---|---|---|---|
| 58 | The host's Premium sets the room's rules, modes and tournament (as in Fuck the Dealer, #49). Every phone receives the rules with the game and re-checks them (`clean…`), so a damaged or older state can't break a game; phones with an app from before this version ignore them (#56). | rooms | note |
| 59 | A tournament's next game (Palace, Arschloch) and President's next round check Premium again: without it, the next game is classic and a Palace or Arschloch tournament ends (President plays on without points). | rooms | note |
| 60 | Tournament points are added when the host deals the next game; the end screen shows them already counted. If the host leaves on the end screen, that game isn't counted. | Palace, Arschloch | minor |
| 61 | Palace Chaos: an 8 or Jack that clears the pile or gives another go doesn't skip or turn round. With 2 players a Jack changes nothing and an 8 gives another go. | `palace/logic.ts` | note |
| 62 | Arschloch: the classic game still costs a sip per card in a taken pile, without a cap (unchanged free game); the cap of 10 applies with custom rules. | `arschloch/logic.ts` | note |
| 63 | No screen test for the lobbies and end screens (no DOM test setup); the rules panels were checked in a browser, the rooms themselves need two phones | tests | minor |
| 64 | Fixed after review: the house rules show during play (Palace: mode, special cards and direction; Arschloch: what makes the Asshole and the mode); saved and received state is re-checked beyond the rules (Palace `dir` and tournament, President points, Arschloch tournament); damaged numbers in rules fall back to the classic value, not 0; four Aces in President Chaos close the trick; picking a President rule set keeps the tournament setting; Palace's next game goes through the same ref as moves; help texts corrected. | batch 5b | done |
| 65 | The games' own help (the rules sheet on the game page) describes the classic game, e.g. President's "2 best cards"; the lobby and the screens in play say what the custom rules change. | help | minor |

## Room protocol: checks before release (owner decision 2026-12-02)

The compatibility approach is approved: every phone reports its capabilities (`caps`, `RULES_CAP`); with any incompatible phone the room plays the classic rules, and the lobby names who needs to update.

| # | Check | Status |
|---|---|---|
| 66 | Host and phones agree on the effective rules: the host alone picks them (lobby, next game, next round) and they travel inside the shared game state; phones never compute their own. In shared-state rooms (President, Arschloch) the host refuses a guest state that changes or drops the rules (`acceptsGuest`, `net/shared.test.ts`). Palace and Fuck the Dealer send moves, not states, so only the host's logic runs. | done in code, tested |
| 67 | Missing, malformed or unknown capability reports fail safe: `cleanCaps` keeps only short known-looking strings; no list, or a list without the game's own capability (`rules-1`, or `ROOM_CAPS` for batch 6 games), counts as an older app (`protocol.test.ts`, `shared.test.ts`). | done in code, tested |
| 68 | Custom rules can't start while an incompatible phone is in the room (all four lobbies), and a next game or round falls back to the classic rules (President drops the rules from the state). An older phone that joins a running custom game can't move in a shared-state room: the host sends it its own state back. | done in code; the older phone then can't take its turn in that game (fail safe, not graceful) |
| 69 | The fallback keeps scoring consistent: a classic game carries no `rules`; President stops adding tournament points once the rules are gone; Palace and Arschloch tournaments go on counting games won/lost, which mean the same under classic rules. | done in code; needs the two-device test |
| 70 | **Required before production release:** a full end-to-end room test on real devices for every room game: free and Premium phones in one room, custom rules and modes, an older app and the classic fallback, leave and rejoin, the host leaving, reconnects, turn order, scores and completion. The checklist is `PREMIUM_ROOM_TEST_PLAN.md`. Browser-only testing is not sufficient. **Not run yet.** | **open (owner), release blocker** |

## Phase 3 batch 6a (Trash, Egyptian Rat Screw, Color Clash)

| # | Issue | Where | Severity |
|---|---|---|---|
| 71 | All three rooms use the room protocol: custom rules only with every phone on this version (`OldPhones`, `outdated`), rules refused from guests (`rulesInPlay`). Part of the two-device test (#70). | rooms | note |
| 72 | Trash tournament on one phone lives in memory: leaving the game ends it. In a room it lives in the shared state. | `Trash.tsx` | minor |
| 73 | Color Clash: a deck of your own too small for the table (7 each plus 20 to draw) plays the classic 108 cards; the lobby says so but doesn't block. Universal cards then offer only the deck's colours. | Color Clash | note |
| 74 | Dazwischen werfen: two phones throwing in at the same moment are settled by the shared state's version check (the second is refused and gets the new state). Needs the two-device test. | Color Clash | note |
| 75 | Rat Screw Survival: the lives show in the rules line on each phone; the table doesn't show everyone's lives yet. | `RatScrew.tsx` | minor |

## Phase 3 batch 6b (Who Drinks?, Princess/King Treatment, He's a 10/10, but…)

| # | Issue | Where | Severity |
|---|---|---|---|
| 76 | Each Premium pack holds 8 cards (English and German). More cards per pack is content work, not code. | `*/packs.ts` | content |
| 77 | Princess/King Treatment's "alternative voting designs, animations, characters" are covered by the card designs, the verdicts' colours and icons, and a press animation; no new drawn characters besides the classic heads. | Princess/King | owner may ask for more |
| 78 | Who Drinks? points: the wheel picks a player and a task; "Done" adds 1–3 points. The scores live in memory for the session. | `WhoDrinks.tsx` | minor |
| 79 | With many modes of your own, the "Mixed" tile in 10/10 shows all their icons and gets crowded. | `vote/CardGame.tsx` | gone (modes of your own removed in the overhaul) |
| 80 | Cards of your own were removed in the overhaul. Ones saved earlier stay in the deck in storage (cleaned, at most 200 per game) and are never dealt or shown. | `premium/deck.ts` | note |
| 81 | Fixed after review: a mode that's gone (deleted, or Premium ended) falls back to the default at the deal; categories of your own are filtered apart from the packs (`cat:`); "Back to the classic cards" keeps your cards but leaves them out; the free pack can't be switched off without Premium; harmless/points fall back only to packs not turned off; Princess/King presets save the verdicts with the cards; a blank verdict label keeps the last complete pair in play; categories are trimmed; no drinking wording in the non-alcohol modes. | batch 6b | done |
| 82 | Presets of Who Drinks? and 10/10 save the deck (cards, packs, filters); the scoring and the modes of your own are not part of a preset. Princess/King's presets also save the verdicts (spec: "cards and modes"). | presets | owner may ask for more |

## Phase 3 batch 6c, part 1 (Beat the Deck, Accordion)

| # | Issue | Where | Severity |
|---|---|---|---|
| 83 | Daily and weekly challenges use the phone's own date and the classic rules, so everyone that day gets the same cards. There is no shared leaderboard yet (Phase 4 Hub). | `premium/solo.ts` | note |
| 84 | Personal records are kept on the phone (`prost:<game>:records`), part of backups. Beat the Deck shows them (spec 6.24); Accordion records them but only shows its best, as before. | solitaires | note |
| 85 | Challenges of your own are card codes (AS, 10H, QD …) in dealing order; the cards not listed follow in a fixed order, so everyone with the code gets the same deck. There is no drag-and-drop card picker. | `SoloSheet.tsx` | minor |
| 86 | Time attack runs on the screen's clock: leaving the screen and coming back starts a new game anyway. | Beat the Deck | note |
| 87 | Fixed after review (6a): Rat Screw Survival can't get stuck any more (the last player in wins and takes every card); a player who is out in Survival can't play, claim or take the pile. Each room game now has its own capability (`ROOM_CAPS`: Trash, Rat Screw, Color Clash; `rules-1` for the batch-5 games), so a phone from an earlier batch never counts as able to play a newer game's rules. A Color Clash deck too small for the table is dropped from the rules (all colours in play). Trash rooms re-check received rules. President: an older phone joining mid-tournament ends the tournament with its standings instead of dropping them. Trash shows its rules in play; Rat Screw's lost-life flash replays. | batch 6a | done |
| 88 | Color Clash's deck presets save the whole rule set (mode, Dazwischen werfen and the deck), as "rule/deck configurations" in the spec. | Color Clash | note |

## Phase 3 batch 6c, part 2 (Mega Tic Tac Toe)

| # | Issue | Where | Severity |
|---|---|---|---|
| 89 | "Supported board sizes": only the 3×3 of 3×3 board is offered. The sending rule (the cell you play picks the next board) needs as many cells as boards; a 4×4 version would be a different game with its own fairness questions. Board settings are the win condition and the Blitz clock. | Mega TTT | owner may ask for more |
| 90 | Blitz: time up plays a random legal move for the player (no forfeit). The clock runs from the first move's screen. | `MegaTicTacToe.tsx` | note |
| 91 | Best of / tournament scores live in memory for the match: leaving the game ends the match. | Mega TTT | minor |

## Phase 3 batch 6c, part 3 (Spellbound)

| # | Issue | Where | Severity |
|---|---|---|---|
| 92 | Spellbound's card designs recolour the existing faction cards and the table (filters, frames, table colours); they don't redraw the artwork. | cosmetics CSS | owner may ask for more |
| 93 | Team mode: both partners show the team's points; the classic "last bid can't make them add up" rule stays per player. | Spellbound | note |
| 94 | Spellbound is a room game: custom match settings and teams need every phone on this version (`rules-spell-1`); part of the two-device test (#70). | rooms | note |

## Phase 3 batch 6d, part 1 (4er)

| # | Issue | Where | Severity |
|---|---|---|---|
| 95 | Hardcore and Strategic have no definition in the spec beyond their names; they are the smallest playable variants (Hardcore: no early end, last trick +20; Strategic: sitting out in the Jacks round +5). Owner may want other rules. | `vierer/logic.ts` | owner decision |
| 96 | With a round sequence of your own the rounds are set, not called; the player left of the dealer still leads. The Jacks round ends the game only when it is last. | 4er | note |
| 97 | Fixed after review (6c): Beat the Deck Hard can't freeze (one place left may be picked again); the Time attack clock runs once per game; a place saved by a Survival life no longer turns over. Rat Screw Survival: after someone goes out the turn is with someone who can play, and when nobody still in holds a card the pile goes to the challenger (or the next one in). Mega TTT Ultimate: a real line counts even after three drawn boards, and a drawn board can complete the other side's line; the Blitz clock pauses while a sheet or question is open; best-of and tournament name the match winner. Room capabilities: up to 64 of up to 32 characters. Spellbound: Quick match hides when match settings are in use; stored rounds are clamped. Solitaires say "free game" when a daily or challenge start falls back without Premium; Accordion's settings button only before the first move; the challenge editor's shuffle keeps the challenge's settings. | batch 6c | done |
| 98 | Open from the 6c review (minor): Mega TTT start positions are checked against the classic win only; personal records mix variants (places, deck sizes, modes) and daily/weekly decks can be replayed; the Minimal board marks update on the next move after a design change; a Spellbound team tie names the first team. | 6c | minor |

## Phase 3 batch 6d, part 2 (Pub Quiz)

| # | Issue | Where | Severity |
|---|---|---|---|
| 99 | **Release note:** the categories outside the free subset (Science, Food & drink, Gaming, Art & fashion, Mythology, Reality TV, Decades), the special question types (True or false, Estimate, What came first, Two truths and a lie, Odd one out, Wordplay & logic, Badly explained, Connections) and the Hard and Impossible levels are Premium from the first release (owner decision 2026-12-01; the app has not been released, so nobody loses anything). A saved pick that includes them plays the free part once Premium ends. | Pub Quiz | note for release |
| 100 | Quiz packs: two new packs (Couples, Party & Pop Culture, 8 questions each, German and English). The spec's other themes (Movies & Series, Sports, Music, Geography & History) are free categories by the owner's decision; Gaming is an existing Premium category. More pack content is content work. | `pub-quiz/packs.ts` | content |
| 101 | Questions of your own are in one language (as typed) and travel inside the quiz to the buzzer phones; they go through the store-safe check when shown and when loaded from a code. | Pub Quiz | note |
| 102 | Wager: the stake is chosen with the buzz (three buzz buttons: 1, 2, 3), not before the question; points only. The solo quiz stakes 1. Survival lives show on the buzzer phones, not in the solo quiz. | Pub Quiz | minor |
| 103 | Speed: the clock runs on the quizmaster's phone (room) or the phone (solo); time up moves to the next question. | Pub Quiz | note |
| 104 | Fixed after review (6d): a classic room quiz takes buzzes from older apps (rules travel only when set, or with questions of your own); only the questions of your own that are dealt travel; questions of your own are dealt whatever their level; sides that are out rank last and are skipped in the one-phone crew quiz; the older-app fallback uses the host's free picks, and Premium picks count as custom; the solo end shows points when the rules aren't classic. 4er: the call buttons, the trick bubble and the round look-back use the rules' points (minus points without a plus; Out first / Out second for the Jacks round; Hardcore and Strategic sums show only points); a tournament with teams shows team totals. | batch 6d | done |
| 105 | Open from the 6d review (minor): 4er presets keep the rules, not the tournament length (as in the other games); the trick bubble doesn't add Hardcore's last-trick 20 (the score does). Tournament scores stay allowed below zero for all games: Spellbound's missed bids go negative too. | 6d | minor |

## Phase 3 batch 7 (Speed, Horse Race, gaps)

| # | Issue | Where | Status |
|---|---|---|---|
| 106 | Pub Quiz: whether players keep content that is Premium in this release. **Closed:** Not applicable — the app has not been released yet; no existing users require grandfathering. | Pub Quiz | closed |
| 107 | #95 closed: Hardcore (all 13 tricks, last trick +20) and Strategic (each pass in the Jacks round +5) approved by the owner (2026-12-02); explained before the start, in play and in the game's rules; the trick bubble shows the +20. | 4er | done |
| 108 | #105 closed: rules presets save the tournament length beside the rules (4er, Trash, Color Clash, Rat Screw, Palace, Arschloch); a preset from before keeps the length picked now; an older app ignores the extra key. President's preset brings its rounds, Trash's its starting slots. Audited: Mega TTT (presets are start positions), Number Flip and Schweinerei (challenges), Mäxchen (house rules) have presets of one part by design (matrix), not the match setup. | presets | done |
| 109 | #89 closed: the approved matrix row says "board settings"; implemented are the win condition (row / most boards / row else most) and the Blitz clock (5/10/20 s). The game supports one board size (3×3 of 3×3): the sending rule needs as many cells as boards. No new board size was added (no approved variant). | Mega TTT | done |
| 110 | Speed: Team Relay teams are the picked players in pick order (1st, 3rd… against 2nd, 4th…); each duel the next player of each team; a relay is best of 3 or 5. Sudden Death is one game with 10 cards each (the spec's "shorter match, adjusted starting conditions"). Rematch keeps the same players and re-checks Premium. | Speed | note |
| 111 | Horse Race: "points/virtual chips" is one currency (points), never drinks. A Championship, and a track past the free 8 rows (a side card gives out its row number), is always played for points (Premium never means more drinking); the highest stake can only be lowered from the classic 10. Mystery effects are this app's definition (boost two rows, back one row, stop), about 60% of side cards carry one. Race looks change the lanes, the track, the movement, the finish line text and (since batch 8) the figure on the finish screen. | Horse Race | note |
| 112 | Speed and Horse Race are part of the two-device room test (#70) where they are room games (Speed: two phones, `rules-speed-1`). Horse Race is one phone. | rooms | note |
| 113 | Fixed after review (batch 7): a track past 8 rows plays for points; a Championship stops when Premium ends (checked before each race); President's next round after Premium ended carries no rules key; older President/Trash presets keep the tournament rounds / starting slots picked now (only presets saved with a length bring theirs); Speed ends a relay or best-of when a player of the next duel left the room, and Rematch deals the host's current setup. | batch 7 | done |
| 114 | **Closed in batch 8:** Horse Race's finish screen shows the picked figure (horse, car or dog; `Racer.tsx`, `Racer.test.tsx`); 5000's Premium rules and teams work in rooms (`rules-5000-1`, see #42); Speed Team Relay teams follow the pick order (owner decision for v1, 2026-12-03). | batch 7 | closed |

## Batch 8 (release readiness)

The app has not been released: there are no existing users, and the Premium boundaries apply from the first release (owner, 2026-12-03). The release audit is `PREMIUM_RELEASE_READINESS.md`; the room test checklist is `PREMIUM_ROOM_TEST_PLAN.md`.

| # | Issue | Where | Status |
|---|---|---|---|
| 115 | Horse Race: the mode names are "Championship" and "Mystery Race" (owner, 2026-12-03), one choice per row on a phone (`ModeSeg stack`); the Mystery Race line says the effects never add drinking. Horse Race bets points only, never chips; a Championship and a track over 8 rows always use points (owner, 2026-12-03). | Horse Race | done |
| 116 | 5000 rooms: Premium is checked when the host deals (`roomGame` with `getEntitlements()`); every phone re-checks the shared game (`checkedGame`: rules cleaned; the teams must be the ones `teamSeats` deals for that many seats and teams; the game must fit the room's seat list and the turn must be a real seat; team target 5,000). A broken state sends the phone back to the lobby. A winner's teammates get the win sound and confetti on their own phones. Known: an app from before 5000 rooms (internal builds only) crashes on its own screen in a team game it joins late; the room is unaffected. The lobby's controls show locked without Premium, so Premium never shows as active while the classic game is played. | 5000 | done; part of #70 |
| 117 | Pub Quiz: the free categories are General knowledge, Geography, History, Sports and Music & Movies (in the app: Film & TV and Music & stars), classic open questions, Easy and Medium. The other categories, the special question types and Hard/Impossible are Premium from the first release. The setup says so; no grandfathering code. | Pub Quiz | done |

## Batch 9 (pre-release hardening)

| # | Issue | Where | Status |
|---|---|---|---|
| 118 | Edge Functions hardened: the webhook caps the body (64 KB) and the users per event (10) and needs its configuration; `sync-entitlements` needs a JWT-shaped bearer, takes the user only from the verified token, is limited per user in Postgres (429), and refuses when the limiter can't be asked (503); `syncUser` never stores a malformed RevenueCat answer. Handlers in `_shared/handlers.ts` with tests. | `supabase/functions` | done; not deployed |
| 119 | New migration `20261203000000_sync_rate_limit.sql`, **not applied**. It must be applied before `sync-entitlements` is deployed (without it, every call gets 503). Rollback tested. | `supabase/` | apply with 20261201 |
| 120 | Mystery Race drinking safety: the classic race always turns every side card (side sips = the sum of those rows); a Mystery Race turns each at most once, so it never gives out more for the same deal; stakes are settled the same way. Tested over random deals and every effect; no code change needed. | Horse Race | done |
| 121 | Older apps: only unreleased builds from before this branch (e.g. `main` at `b148c7d`) lack capabilities; a late join into a 5000 team game crashes on such a phone's own screen. Outside the supported range; the boundary and the rule for future shared-state changes (a new capability) are in `PREMIUM_ROOM_TEST_PLAN.md`. | rooms | documented |
| 122 | Privacy: `public/privacy.html` covers purchases (RevenueCat) and shared presets and reports; `PREMIUM_STORE_PRIVACY.md` prepares the App Store labels and Play Data safety. Placeholders and facts marked † need the owner; nothing submitted. | docs | owner |
| 123 | Screen-reader behaviour (VoiceOver, TalkBack) of the radiogroups is unverified on devices; added to the room test plan (A19). | a11y | part of #70 |
| 124 | Review fixes: opening the paywall no longer syncs (only purchases, restores and a session's first link for an owner do), so it can't use up the 6-per-10-minutes limit; a failed entitlement read after a restore no longer says "nothing found"; a purchase answer that arrives after the paywall closed still clears "busy"; Share asks the server each time (a remembered code could be dead after "Delete my data"); a failed report can be retried; the webhook reads transfer ids first, so the user cap never drops them; privacy text no longer promises deleting a single shared preset. | Premium, backend, docs | fixed |
| 125 | Arrow keys in radiogroups move focus only, also on unlocked choices (Space or Enter picks). The WAI-ARIA pattern also moves the selection. Deliberate, so a locked choice is never picked by arrows; revisit after A19. | a11y | minor |
| 126 | A shared preset can only be removed from the server with "Delete my data on the server"; deleting it on the phone keeps the shared copy (the privacy text says so). | Premium | minor |
| 127 | Failed syncs still count toward the rate limit, and `Retry-After` is always 600 s, even late in the window. | backend | minor |
