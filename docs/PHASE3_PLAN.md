# Phase 3 plan: game expansion and game-specific Premium

Status: 3.0 (code splitting) and 3.1 (Premium audit) approved on 2026-12-15, with the rule decisions Q1 to Q20 in section 8. 3.0 is done, see `docs/CODE_SPLITTING.md`. 3.1 is done, see `docs/PREMIUM_AUDIT_PHASE3.md`. 3.2 (Pigs dice mode, Double Trouble, Sevens Out, Ready Steady Go, Luck of the Irish) is done, see `docs/PHASE3_BATCH_3_2.md`; its server catalog migration is written and unapplied. 3.3 (War, Pairs) is done, see `docs/PHASE3_BATCH_3_3.md`. 3.4 (20 Words or Less, Reverse Charades, Pizza Box) is done, see `docs/PHASE3_BATCH_3_4.md`. 3.5 (King's Corner, Elevens, 21, Gin, all room games with private hands) is done, see `docs/PHASE3_BATCH_3_5.md`; it also found that five older room games send every hand to every phone (planned fix after 3.6). 3.6 (Spit as a Speed mode, Six Stack, Spoons, Kemp's) is done, see `docs/PHASE3_BATCH_3_6.md`; Speed and Spit join the privacy fix list. 3.7 (private hands in room games: sealed room messages, per-phone views for President, Arschloch, Color Clash, Vierer, Rat Screw, Speed, Spit, Spellbound, Trash, Fuck the Dealer) is done, see `docs/PHASE3_BATCH_3_7.md`, which also covers 3.7b (Bus Driver). The game batches start only after 3.0 and 3.1 are reported. Crepet and Summit stay blocked.
Branch: `claude/phase3-games`, based on the Phase 2 head `claude/phase2-game-fixes` @ 81f8e55.
Measured on 2026-12-15 from that commit.

## 1. Assessment of the current code

### 1.1 Game registry

`src/games/registry.ts` lists exactly 33 games. Every one is imported statically at the top of the file.

| Way it is played | Count | Games |
| --- | --- | --- |
| One phone only | 16 | accordion, beat-the-deck, dice-roulette, horse-race, kings-cup, klatschen, maexchen, mega-ttt, number-flip, party, princess-treatment, schweinerei, spin-bottle, ten-but, titanic, who-drinks |
| One phone or a room | 6 | bus-driver, five-thousand, geo-bee, pub-quiz, quiz-board, trash |
| Room only (each player on their own phone) | 11 | arschloch, color-clash, cross-out, fuck-the-dealer, hose-runter, palace, president, rat-screw, speed, spellbound (folder `fantasy`), vierer |

The folders `solo` and `vote` hold shared pieces and are not games.

### 1.2 How games are registered, loaded and rendered

- Each game folder exports a `GameDefinition` (`src/games/types.ts`) from `index.ts`: id, name, emoji, tagline, colour, categories, player counts, rules, and the screens `component` (one phone) and `online` (room).
- `index.ts` imports the screen components statically, so importing the registry pulls in every game.
- `src/App.tsx` routes `/game/:id` to `GameDetail`, `/play/:id` to `screens/Play.tsx` and the room route to `screens/OnlinePlay.tsx`. Play renders `game.component` inside the shared shell (GameBar, quit sheet, rules sheet, crew sheet, wake lock, session start and leave).
- Home (`home/PopHome.tsx`), the Library, the Hub and the game cards read only the metadata, but because of the static imports they still load every game.
- Three dynamic imports already exist: the Number Flip 3D box (with three.js), the Party 3D figures, and the Geo Bee map data.

### 1.3 Bundle size (web build, `vite build`)

| File | Minified | Gzip |
| --- | --- | --- |
| Main script `index-*.js` | 2,029 kB | 649 kB |
| Styles `index-*.css` | 422 kB | 90 kB |
| three.js (already lazy) | 569 kB | 143 kB |
| Geo Bee data (already lazy) | 207 kB | 81 kB |
| Store app page `mobile/web/index.html` (one file, everything inlined) | 3,790 kB | 1,376 kB |

What the main script is made of, from its source map:

| Source | kB |
| --- | --- |
| All 33 game folders together | 1,023 |
| `src/i18n` (the German dictionary, all games included) | 346 |
| react-dom | 203 |
| Pub Quiz alone (question banks) | 217 |
| Party alone | 120 |
| Bus Driver | 64 |
| `src/components` | 65 |
| `src/lib` | 59 |
| `src/premium` | 52 |
| `src/screens` | 44 |
| `src/home` | 37 |
| everything else (net, hub, lucide, qrcode, supabase, ...) | about 160 |

So yes, every game is in the main bundle, and games are about half of it.

### 1.4 Shared pieces new games can reuse

| Need | Existing piece |
| --- | --- |
| Shell, quit, rules, crew | `screens/Play.tsx`, `GameBar`, `Sheet`, `CrewSheet` |
| Turn bubble, bar buttons, restart | `lib/turn.ts`: `useTurnBubble`, `useBarButton`, `useResetButton`, `usePlaying`, `useEnded` |
| Who starts | `components/WhoStarts.tsx` |
| End screen | `components/Finished.tsx`, `EndActions`, `games/solo/SoloEnd.tsx` |
| Buttons and inputs | `BigButton`, `Stepper`, `Select`, `ModeSeg` (`premium/RulesBits.tsx`), shared grey Random button, timed Next |
| Cards | `lib/cards.ts` (deck, suits, colours, rank labels), `PlayingCard`, `CardFace`, `HandFan`, `DeckCount`, `PileUnder`, `lib/cardFly.ts`, `lib/useCardDrag.ts`, `lib/handSort.ts` |
| Dice | `components/AppDie.tsx`, the Mäxchen and Number Flip dice |
| Randomness | `lib/random.ts`: `shuffle`, `pick`, `randomInt`, `fairIndex` |
| Saved setup | `usePersistentState`, `useStored`; `forgetSetups` on quit |
| Premium | `premium/catalog.ts` (93 gates at the assessment, 94 after 3.1; frozen by `catalog.test.ts`), `useMay`, `mayNow`, `Locked`, `LockBadge`, paywall |
| Room games | `src/net` (host runs the game, `stateFor` per member), as used by President, Arschloch, Palace and Speed |
| Table sizing | `lib/boxes.ts` |
| "We know the games" | `explains: true` plus `useApp().knows(id)` |

### 1.5 Game state, players, scoring, rounds and end screen

There is no shared game engine. Each game keeps its own state in React (usually one `useState` or reducer) and puts the rules in a pure `logic.ts` with its own tests. Players come from the crew (`useApp().players`). Setups are kept per game with `useStored`. Server sessions open when a game leaves its setup (`progress/sessions.ts`) and close on leave. A game in progress is not saved across a reload, except the Bus Driver ride, which has its own resume. New games will follow this same pattern: `logic.ts` plus tests, one screen, the shared shell and end screen.

### 1.6 Premium entitlement checks

All gates live in `premium/catalog.ts` (93 entries). A game reads them with `useMay(id)` or `mayNow(id)` and shows locked options with `Locked`/`LockBadge`. Games with their own gates have a `premium.ts` and a `premium.test.ts`. Hose Runter, Quiz Board, Geo Bee, Dice Roulette, Titanic and Cross Out have no gates.

### 1.7 Localization

English text is the key. `t()` and `tx()` look it up in one German dictionary (`src/i18n/de/*.ts`, merged in `de/index.ts`), loaded with the main script. `i18n.test.ts` fails when an English literal has no German entry. Store wording swaps come from `i18n/store.ts`.

### 1.8 Tests

- Vitest, node environment, no DOM. 145 test files under `src`; the last full run had 151 files and 1,114 tests passing, plus 21 tests in `mobile/`.
- Components are tested with `renderToStaticMarkup` inside `AppProvider`; `setupScreens.test.tsx` renders every setup screen through the registry.
- Browser checks (Chromium at 390 × 780, all 33 games, EN and DE, Free and Premium) run from scripts outside the repo, as in Phase 2.

### 1.9 Risks found

1. Offline web: the service worker (`public/sw.js`) deletes cached scripts that the current page HTML does not name. Lazy game files are not named in the HTML, so after each deploy they would be deleted, and a game never opened online would not be available offline.
2. Store app: `build:app` makes one HTML file with code splitting turned off. Lazy imports get inlined there, so the store app keeps working offline but gains nothing in download size; only module evaluation can be deferred.
3. A deploy while someone has the app open: the old page asks for a game file that no longer exists. That needs a clear "couldn't load, try again" state, not a blank screen.
4. Tests render game screens synchronously through the registry. `React.lazy` suspends there, so the registry change needs a loader that tests can await.
5. `screens/Profile.tsx` imports `RANK_ICON` and `RANK_NAME` from the President screen file, and `premium/Collection.tsx` imports the horse and pig figures. These keep those modules in the main script. The President constants should move to a small module; the two figures are small and can stay.
6. Styles: all game CSS is global (422 kB). Splitting it risks changing the cascade order. New games should get their own CSS file imported by the game screen, so they add nothing to the main styles.
7. Hidden hands on one phone: no current one-phone game hides a hand from the other players. Gin, King's Corner, Elevens, 21, Kemp's, Spoons, Spit and James Bond all need hidden hands or simultaneous play, which today only the room games do.
8. Overlap with existing games: Spit is very close to Speed (two players, play one higher or lower on two middle piles, Ace on King or 2). The prompt says not to duplicate games.

## 2. Code splitting design (first implementation step)

Goal: Home, the Library and the game info pages load no game screen code. A game's code loads when its info page opens, and is usually ready before Play is tapped.

1. Keep every `GameDefinition` eager (names, rules, player counts, ids stay as they are), so Home, search, deep links and the registry order do not change.
2. Add one helper, `lazyGame(() => import('./KingsCup'))`, used in each `index.ts` for `component` and `online`. It returns a component plus `load()`. When the module has already loaded, it renders it directly, without a Suspense pass, so there is no fallback flash. Tests call `await game.load()` first.
3. `GameDetail` calls `load()` when it mounts. Play and OnlinePlay wrap the game in `Suspense` with a fallback built from the existing `Skeleton` pieces inside the normal play shell, so the bar and background do not jump.
4. A failed load (offline, or a deploy in between) shows the existing error style with "Try again" and, on a new build, the existing update reload.
5. Offline web: the build writes the list of game files into the page, and the service worker keeps those files and fetches them once the app is idle after start. Then every game still works offline after one visit, as today.
6. The store app keeps its single file. In that build the game imports are turned back into plain imports (`eagerGames` in `vite.config.ts`), because inlined lazy imports only added 260 kB of wrappers there. Offline behaviour does not change.
7. Move the President rank constants to a small module so Profile does not pull in the President screen.
8. No new dependencies. Measure before and after with the same build and source-map script, and record main script size, gzip size, and the time to Home on a throttled Chromium run.

Expected effect: the main script drops by roughly the 1 MB of game code, minus what Home itself uses. The German dictionary (346 kB) stays in the main script in this step; splitting it per game is possible later but touches `i18n.test.ts` and every lookup, so I would only do it if you want it.

## 3. Rules every new game follows

One folder per game with `index.ts`, `logic.ts` (pure rules), `logic.test.ts`, one screen, and its own CSS file. The game uses the shared shell, setup conventions (crew, WhoStarts, Stepper, ModeSeg), fixed primary buttons, the shared end screen with restart and quit, full English and German, and `explains: true` with in-game explanations. Player counts are enforced through `minPlayers` and `maxPlayers`. All new games are Free. No new Premium gates unless you approve one. Animations use transform and opacity only.

## 4. Backlog status

All 20 games: Not implemented. P3-U (existing Premium features): Partially implemented.

| ID | Game | Players | Plays on | Reuses | Status after this plan |
| --- | --- | --- | --- | --- | --- |
| P3-A | Pigs dice mode (a new mode in Schweinerei) | 2+ | one phone | dice, Schweinerei setup | Ready once Q1 is answered |
| P3-B | Ready Steady Go | 3 | one phone | dice, WhoStarts | Ready once Q2 is answered |
| P3-C | Pizza Box | 2 to 10 | one phone | text input, turn bubble | Ready once Q3 is answered |
| P3-D | 20 Words or Less | 2 | one phone | text input | Ready once Q4 is answered |
| P3-E | Memory | 2, plus Solo | one phone | cards | Ready once Q5 is answered |
| P3-F | Gin | 2 to 6 | needs Q10 | cards, hands | Blocked pending approval (Q6, Q10) |
| P3-G | Reverse Charades | 6 to 10, teams | one phone | timer, teams | Ready once Q7 is answered |
| P3-H | Phase 10-style game | see proposal | needs Q10 | cards, hands | Blocked pending approval (proposal in section 7) |
| P3-I | Crepet | 2 to 5 | needs Q10 | cards | Blocked pending approval (Q8) |
| P3-J | Luck of the Irish | 2+ | one phone | coin | Ready once Q9 is answered |
| P3-K | Spoons | 5 to 10 | rooms | cards, room sync | Blocked pending approval (Q10, Q11) |
| P3-L | War | 2 | one phone | cards | Ready once Q12 is answered |
| P3-M | King's Corner | 2 to 4 | needs Q10 | cards | Blocked pending approval (Q10) |
| P3-N | Sevens Out | 2 to 5 | one phone | dice | Ready once Q13 is answered |
| P3-O | Elevens | 2 to 5 | needs Q10 | cards | Blocked pending approval (Q10, Q14) |
| P3-P | 21 | 3 to 7 | needs Q10 | cards | Blocked pending approval (Q10, Q15) |
| P3-Q | Spit | 2 | rooms | Speed | Blocked pending approval (Q16) |
| P3-R | Kemp's | 4, two teams | rooms | cards, room sync | Blocked pending approval (Q10, Q17) |
| P3-S | Double Trouble | 2 to 10 | one phone | dice, text input | Ready to build |
| P3-T | James Bond | 2 | rooms | Speed's room play | Blocked pending approval (Q10, Q18) |
| P3-U | Existing Premium features | | | | Partially implemented, see section 6 |

## 5. Implementation order

Each batch is one or more commits on `claude/phase3-games`, with tests, the full gate and a browser check before the next batch.

| Batch | Content | Why this order |
| --- | --- | --- |
| 3.0 | Code splitting (section 2), with before and after numbers | Asked for first; every new game then lands as its own file |
| 3.1 | P3-U Premium audit and fixes that need no decision | Read-only audit plus small fixes, low risk |
| 3.2 | Dice and coin games: Pigs dice mode, Double Trouble, Sevens Out, Ready Steady Go, Luck of the Irish | Simple turn games on one phone, high reuse |
| 3.3 | Open-card games on one phone: War, Memory (with Solo) | Cards without hidden hands |
| 3.4 | Word and party games: 20 Words or Less, Reverse Charades, Pizza Box | Text input, timer and the coin flick; Pizza Box is the hardest of these |
| 3.5 | Hidden-hand card games: King's Corner, Elevens, 21, Gin | Depends on Q10 |
| 3.6 | Real-time games: Spit (or the Speed mode), James Bond, Spoons, Kemp's | Highest risk: room sync and simultaneous play |
| Last | Phase 10-style game and Crepet | Only after you approve their designs |

## 6. P3-U: existing game-specific Premium features (current state)

| Item from the spec | What the code does now | Gap |
| --- | --- | --- |
| Bus Driver: Classic Road free; Diamond and Zigzag Premium; lengths Premium | Gates `bus-driver.roads`, `bus-driver.length`, `bus-driver.custom-ride` | Verify in the audit |
| Kings Cup: custom rules, deck and reveal | `kings-cup.rules`, `kings-cup.deck` | Verify the reveal feature in the audit |
| Rulebreaker (Klatschen): custom deck Premium | `klatschen.deck` | None found yet |
| Party: custom boards Premium, free users can't load friends' boards, deletion free, 20 classic pawn colours free | `party.boards`, `party.share`, `party.pawns`; `premium.test.ts` checks the 20 free colours; delete is in Setup | Verify "deletion free" and the friends' board block in the audit |
| Number Flip: keep modes and gates, no Custom Scoring | Six gates | None |
| Pigs: keep mode gates | `schweinerei.risk`, `schweinerei.challenges` | None |
| Hose Runter: lives 1 to 10 free, default 5, no presets, long-term stats Premium | Lives 1 to 10, default 5, free, no presets | Long-term stats added in 3.1 (`hose-runter.stats`) |

## 7. Phase 10-style game: proposal for review

Superseded: you asked for a more original design (2026-12-15). The new one is in `docs/SUMMIT_PROPOSAL.md`. The version below stays for the record and will not be built. Crepet's starting layout is drawn in `docs/CREPET_LAYOUT.md`.

Name: "Summit" in English, "Gipfelsturm" in German.

- Two standard 52-card decks plus 4 jokers (108 cards). Jokers are wild. There are no skip cards.
- 2 to 6 players, 9 cards each. On your turn, draw from the deck or take the top of the discard pile, then discard one.
- Eight stages, played in order. You lay down your current stage when your hand holds it. Once someone has laid down, every other player gets one more turn to lay down theirs. Everyone who laid down moves up a stage; the next round is dealt.
- Stages: 1. three pairs. 2. a run of four and a pair. 3. five cards of one suit. 4. three of a kind and a run of three in one suit. 5. a run of six. 6. four of a kind and a pair. 7. a run of four in one suit. 8. a run of seven.
- Runs ignore suit unless the stage says "in one suit". Ace is low or high, but a run cannot wrap from King to 2.
- Scoring: when a round ends, players who did not lay down add up the cards left in their hand: 2 to 9 are 5 points, 10 to King 10, Ace 15, joker 25. The first player to complete stage 8 wins; on a tie, the lower total wins.
- It needs hidden hands, so it follows the answer to Q10.

## 8. Rule questions and the decisions

The decisions approved on 2026-12-15, in short (the approval text is the reference):

- Q1 Pigs dice mode: one or two dice; roll on or bank; with two dice, a 1 on either die loses only the unbanked turn points; otherwise add the dice; first to 50 banked wins. Changed by the owner on 2026-12-25 to rounds: see `docs/PHASE3_BATCH_3_2.md`.
- Q2 Ready Steady Go: three or more players; a player may hold several roles; roles reset after the third 6; no overall winner.
- Q3 Pizza Box: fixed-size circles and a virtual coin flick; a hit means the coin's centre ends inside a circle; a miss or bounce off skips the next turn; full when no new circle fits. Changed by the owner on 2026-12-23: see `docs/PHASE3_BATCH_3_4.md`.
- Q4 20 Words or Less: players enter their own seven answers; 20 hints still wins; two rounds per match with roles swapped; fewer hints wins, equal is a draw.
- Q5 Memory is renamed Pairs / Paare; four-card variant: four of the same rank, suits don't matter; Solo tracks turns and time on the phone; two decks scroll.
- Q6 Gin: one 52-card deck, no jokers; reshuffle the discard pile except its top card when the stock runs out.
- Q7 Reverse Charades: always two teams; the guesser rotates; as many words as possible in 30 seconds; the guesser never sees the word.
- Q8 Crepet: original layout kept; starting-card placement to be confirmed visually; blocked until then.
- Q9 Luck of the Irish: as asked, including the all-or-nothing second attempt.
- Q10 Hidden hands and simultaneous play: room games only, no pass-the-phone mode.
- Q11 Spoons: tap the spoon row; the host phone decides the order; eliminated players are out.
- Q12 War: running out of cards during a war loses; a Flip for Both button flips once for each player.
- Q13 Sevens Out: a seven banks only the points before it; players may bank earlier; doubles count double; first to 500.
- Q14 Elevens: no shorter hands; Queens and Kings take one matching card each; Jacks sweep; middle cards left at the end are unclaimed.
- Q15 21: the dealer plays and can win; Ace is 11 unless that busts; if all others bust or fold the dealer wins unless bust; first to five round wins; ties give both a win.
- Q16 Spit is a mode inside Speed.
- Q17 Kemp's: physical signal; partner taps Kemp's, opponents tap Steal; free for all by default; no invented penalties.
- Q18 James Bond is renamed Six Stack / Sechserstapel; one pile visible at a time.
- Q19 Hose Runter long-term stats: approved as a new Premium gate, stored on the phone; cloud sync noted for Phase 4.
- Q20 Names as above; Summit / Gipfelsturm is a working title, and a more original design is to be proposed.

The questions as asked:

Q1 Pigs dice mode. Is it one roll per turn? With two dice, does a 1 on either die reset the score, and is the score the sum of both dice? "Score resets to zero" means the whole score, not only the current turn: correct?

Q2 Ready Steady Go. Exactly three players, or three or more? Can a player who already holds a role still take another one, or are they skipped? What happens after Go: a new round with roles cleared, and does the game ever end?

Q3 Pizza Box. Proposal: a swipe flicks the coin across a fixed cardboard area; circles have one fixed size; a coin whose centre lands inside a circle hits that rule; the board counts as full when no new circle fits anywhere. Each rule is typed in. A miss skips the player's next turn. OK?

Q4 20 Words or Less. Proposal: the hinter holds the phone, types seven words (or takes seven from a built-in list), types each hint (checked: one word, not used before this round, not the answer), and taps Right or Wrong after the guess. 20 hints is still a win. Should a game have a fixed number of rounds, and do pairs compete on fewest hints?

Q5 Memory. For the four-card variant, must all four flipped cards have the same value? Solo proposal: one player clears the board; the score is the number of turns and the time, and the best result is kept on the phone (no XP change). With two decks (104 cards) the board needs to scroll or zoom: which do you prefer? Also: "Memory" is a registered trademark in Germany; should the game show a different name, for example "Pairs" / "Paare"?

Q6 Gin. When the deck runs out, is the discard pile shuffled into a new deck? With 6 players is one deck enough (43 cards dealt or turned)?

Q7 Reverse Charades. Always two teams? Is it one word per 30-second turn, or as many words as the team gets through in 30 seconds? Words are typed in on the phone, passed round with each entry hidden: OK?

Q8 Crepet. The text deals five cards into the Up Zone, but the Up Zone only accepts Aces and Jokers in empty slots. It also names a "Bound Zone" and a "Down Zone". Please describe the layout: where the five cards are dealt, whether Jokers are in the deck, and where each player's face-up pile sits.

Q9 Luck of the Irish. When several players end up in the middle, do they flip again with the same number of flips as the round, until exactly one fails? If all of them succeed, do they repeat? When can the all-or-nothing attempt be chosen: only after a player has used up their flips?

Q10 Hidden hands. Gin, King's Corner, Elevens, 21, Kemp's, Spoons, Spit, James Bond and the Phase 10-style game all have private hands or simultaneous play. Proposal: build them as room games (each player on their own phone, like President and Speed). A pass-the-phone mode with a hide screen would be a second step only if you want it. Which do you want?

Q11 Spoons. In the app, grabbing a spoon is a tap on the spoon row; the host phone decides the order. OK? Does a player out in elimination mode stop playing?

Q12 War. If a player runs out of cards during a War, do they lose? A game of War can take hundreds of flips: may I add a "Flip for both" auto-play button (a control, not a rule change)?

Q13 Sevens Out. Does the roll of seven itself add to the banked total, or only the rolls before it? May a player stop and bank before rolling a seven?

Q14 Elevens. With 3 or 5 players the deck does not divide evenly into four-card hands: should the last hand be shorter? Who gets the cards left in the middle at the end? Does a Queen take one Queen from the middle (and a King one King)? Is a Jack played onto an empty middle just placed there?

Q15 21. Does the dealer also compete to win rounds? If every player busts or folds, does anyone win the round? For the Ace: is the "total" the total including that Ace counted as 11?

Q16 Spit. It is almost the same as the existing Speed. Should Spit be a "Spit rules" mode inside Speed (52 cards each, four face-up cards, "Spit" when stuck), or a separate game?

Q17 Kemp's. In the app the secret signal can stay physical (a real wink), and the partner taps "Kemp's" and the opponents tap "Steal" on their phones. OK? Which mode is the default: free for all or turn-based?

Q18 James Bond. In the usual game you hold only one of your piles of four at a time, and you can switch piles. The text does not say this. Can a player see all six piles at once, or only one?

Q19 Hose Runter long-term stats (Premium). These don't exist yet. What should they show (games, wins, lives lost, per player), and are they kept on the phone only? This needs one new Premium gate in the catalog under the existing subscription: approve?

Q20 Names. German names I would use: Würfelmodus (Pigs dice mode), Auf die Plätze, fertig, los (Ready Steady Go), Pizzakarton, 20 Wörter oder weniger, Gin, Umgekehrte Scharade, Irisches Glück, Löffel, Krieg, Königsecke, Sieben raus, Elfer, 21, Spit, Kemp's, Double Trouble, James Bond. "James Bond" is a trademarked name; do you want to keep it in the store app?

## 9. Not in Phase 3

No merges, deploys, EAS builds or store submissions. No production database or Supabase changes, no RevenueCat or price changes, no new billing products. No Dice Coins, shop, rewarded ads or wheels. Nothing from Phases 4, 5 or 6.
