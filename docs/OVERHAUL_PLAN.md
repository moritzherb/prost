# App-wide overhaul: audit and plan

Branch `claude/busy-mccarthy-am20vd`. This file holds the audit findings (root causes where known),
the order of work, and what is still open. It is updated at the end of every phase.

## Skills used

| Skill | Status | Used for |
| --- | --- | --- |
| humanizer (`.claude/skills/humanizer`) | available, read | all new EN/DE copy, German "du" |
| mobile-native (`.claude/skills/mobile-native`) | available, read | keyboard, viewport, safe areas, touch targets |
| ponytail | available (plugin) | smallest complete change per item |
| ui-ux-pro-max | available (plugin) | touch targets, motion, hierarchy checks |
| others | not needed so far | |

No skill was unavailable.

## Audit findings

### Keyboard (Part 1)

- `src/lib/keyboard.ts` adds `html.kb-open` on focus. The CSS then turns `body` into a fixed box with
  `height: var(--kb-h)` (the visual viewport height) and scrolls it. Every focus therefore re-lays
  out the whole page, and every visual viewport resize during the keyboard animation does it again.
  That is the jump the user sees.
- The same code calls `window.scrollTo(0, 0)` while iOS pans the page, so the two fight.
- `.screen` gets `min-height: var(--kb-h)`, so sticky actions move with each frame.
- `mobile/App.tsx` wraps the WebView in `KeyboardAvoidingView behavior="height"` on Android, so the
  WebView itself shrinks too: the page is resized twice.
- `index.html` disables zoom (`maximum-scale=1, user-scalable=no`). Left as is in this pass; it is a
  known open item and not a keyboard cause.

Fix (Phase 1): one mechanism.

- Every full-height screen takes its height from `--app-h` (`lib/appHeight.ts`). While a text field
  has the focus, or for 1.5 s after it lost it, a smaller window at the same width is the keyboard and
  is ignored, so the page keeps its height. Turning the phone still counts.
- `lib/keyboard.ts` no longer swaps the body for a fixed box and never scrolls the window itself.
  `html.kb-open` only sets `scroll-padding-bottom`, so a button row stuck to the bottom doesn't
  cover the field when the browser scrolls to it.
- Sheets still stand in the part of the screen the keyboard leaves (`components/Sheet.tsx`), now
  placed once per frame, and keep the focused field in sight inside the sheet.
- `mobile/App.tsx` is unchanged: on Android the `KeyboardAvoidingView` is the only thing that
  resizes (edge-to-edge means the window itself doesn't); the page under it no longer follows.

Checked in Chromium (Android-style: the viewport shrinks by 336 px while a field has the focus):
Players and Room join kept the screen at 844 px with nothing above the field moving; before the fix
the screen shrank to 508 and 663 px. In the Pub Quiz question sheet the field and Save stayed in
sight. Not checked on an iPhone or an Android phone: no device here. On iOS the page is no longer
locked while typing, so the phone's own panning shows again; that needs a check on a device.

### Bus Driver (Parts 2 and 3)

- Rooms are host-authoritative (`src/net/RoomProvider.tsx`). `useShared` (`src/net/shared.ts`) is
  the shared state hook: guests send a whole new state plus the version it was made from; the host
  takes it only when nothing changed in between. That already rejects duplicate and late moves.
- Five Thousand, Pub Quiz and Trash have both a one-phone and a room mode; Bus Driver will follow
  their pattern, with no second multiplayer system.
- `RideEditor.tsx` shows question editing only for the classic road; Diamond and 1-2-1-2-1 have
  fixed row questions in `boardLayout()`. Fix: per-row question choice for board roads, stored in
  the ride and validated in `cleanRide()`. Old rides without it keep today's layout.
- "A miss" in the editor is a pills row where label and options wrap onto separate lines.

### Bus Driver on several phones: what was built

- Game detail shows both buttons, one phone and Play together, because `bus-driver/index.ts` now has
  `online: BusDriverOnline` next to `component`.
- One shared state, `useShared('bd', …)`: part 1 as on one phone (`main`), the pyramid (`pyr`) and
  the ride (`ride`). `net/shared.ts` gained an optional `guestMove` check. `online-logic.ts` holds
  it: a guest may only lay one of their own matching cards on the card turned last, or, as the
  driver, report their own ride until it ends. Everything else from a guest is refused and the
  host's state goes back to that phone.
- Part 1 and the tiebreaker: the host's phone has the answer buttons, the next button and the
  setup. The other phones show the same cards and who answers.
- Pyramid: the host picks size and sips and turns the cards (tap the next card or the button;
  `revealNext` takes the flip number, so a double tap turns one card). Every phone lays its own
  cards: tap the card, then the turned card, or drag it there. A card laid at the same moment as
  someone else's comes back from the host and is laid again, up to three times. The host shows who
  drives.
- Bus: the host picks the road (their Premium counts). The driver drives on their own phone and the
  others see the progress, the cards of this go and the misses. If the driver's phone goes offline,
  the host gets "End the ride". Only the host has Play again and Back to games at the end.
- Checked in two browsers on one room (`VITE_RELAY_SERVERS` pointed at a local broker): a whole
  game to the end, the guest seeing no buttons in part 1, a drag and tap lays, the guest and the
  host reloading during the pyramid, and the driver going offline. A reload with the member list
  still empty crashed `freshState` (a random dealer from no players); fixed.
- Known limits at the time: a driver who reloads mid-ride starts the ride again from the first
  question, and a player who leaves keeps their seat and their cards. Both are fixed in "Follow-up:
  multiplayer stability" below.

### Phase 4: settings, Hub, Play together, lobby, zoom

- Settings sheets (Part 6). One rule for every sheet that changes how a game plays: the sheet's
  main button keeps the changes, Cancel (and closing the sheet) puts back what was there when it
  opened.
  - Accordion and Beat the Deck ("Modes & challenges", `premium/SoloSheet.tsx`): the changes are a
    draft. "Play with these settings" saves them and deals a new game (the sheet only opens before the
    first move), and starting today's, this week's or an own challenge from the sheet does the same.
    A line at the top says so. The two "Play with these settings" buttons that sat in the middle of
    the sheet are gone; the Played cards switch of Beat the Deck is part of the draft too.
  - Mega TTT "Board & rules", Who Drinks "Wheel & fates", King's Cup "Rules & deck": Save and
    Cancel instead of Done. Cancel restores the setup from when the sheet opened. Saved rule sets,
    decks, positions and challenges are still saved or deleted by their own buttons right away.
  - Sheets that only show or pick something (language, app icon, crew, played cards, categories,
    question types) keep Done.
  - New challenge (Accordion, Beat the Deck): the cards are now real cards in dealing order; tap one,
    then another, and they swap. The code field stays for typing or pasting a whole order.
  - Accordion's "Piles match by" and "Moves" are dropdowns (`components/Select.tsx`), like Number
    Flip and Mega TTT. Short rows of two or three numbers stay buttons.
- Hub (Part 17). The page was already in the middle of the screen (measured at 320, 390, 768 and
  1280 px). What looked off was the second row of tiles hanging off the left, the tiles spreading over
  the whole column on wide screens, and the title and line sitting left above a centred grid. Now
  the rows are centred and at most 420 px wide, and the title and line are centred above them.
- Play together (Part 17). The column was centred; the "Add a photo" link was indented. It is now
  centred under the name card.
- Host lobby (Part 18). The loose "Waiting for the others to join…" line under the player list is now
  a dashed row in the list itself, as tall as a player's row (70 px, measured), with three dots and
  the room code. The first guest takes its place, so the list doesn't jump. The dots stop with
  reduced motion.
- Zoom (Part 21). `index.html` no longer sets `maximum-scale=1, user-scalable=no`, and `main.tsx`
  only blocks pinching on a game being played (`.play-screen`), where two players touch the screen at
  once. Every input, textarea and select is at least 16 px, so iOS doesn't zoom into a field.
- Buttons (Part 19). The earlier audits (end screens, async actions, 27-game flow) still hold; this
  pass changed the settings sheets above. Not re-checked on a device.

### King's Cup (Part 4)

- Clean Table icon gone: `usePlayingScreen` treats a screen with `.sticky-action` as a setup
  screen. King's Cup now always renders its sticky button (so the circle does not jump), so the bar
  thinks the game is not being played and hides the switch. Fix: King's Cup says it is playing
  (`usePlaying`).
- Crown before the card turns: `s.kings` counts up at the tap, and `crowning` is true right away.
  Fix: the crown counts the current King only once the card has landed.
- Pen and delete icons, the end screen scroll and the pressed-card animation: checked in Phase 2.

### Other games

| Game | Finding |
| --- | --- |
| Pub Quiz | A "What came first" question shows the type twice: the card's top line and the question's own lead-in ("What came first: …"). `REPEATS` in `PubQuiz.tsx` lacks it. |
| Number Flip | Done: modes are a dropdown (`components/Select.tsx`, the phone's own picker; a locked mode opens the paywall and keeps the choice). Classic with 2 or more is a tournament of 1–10 rounds (`logic.ts`: `placePoints`, `roundPoints`, `standings`, tested for 2, 3, 4 and 6 players and ties). Custom box removed: `allowedSetup` plays any saved size other than 9 or 12 on 1–9; `number-flip.advanced` now covers only the Time attack limit. Challenges keep their 6–12 boxes. |
| Accordion | Kept. "Moves so far" belongs to the Premium undo (`accordion.undo`): it shows only while undo is on and lists the moves that undo steps back through, so a player can see how far back to go before tapping Undo. It changes nothing on the table, and removing it would take away part of a paid feature. |
| Who Drinks | Done: the Wheels icon keeps its aspect ratio. |
| Icons, whole app | Done: a browser sweep (light and dark, home, profile and every game's setup) checked for stretched SVGs (`preserveAspectRatio="none"`), stretched or broken images, icon-only buttons without a label, empty icon slots and round icon containers that render oval. The only hits were two pills that are meant to be wide (the pager dots and the Premium badge). |

### Phase 5: card packs and removed features (Parts 12, 13, 16, 22)

Pack size. Every Premium pack had 8 cards; the free Classic decks have about 300 (He's a 10: 314,
Princess/King: 305). Eight cards are gone in one round at a table of six, so a pack repeated itself
the first evening. The target is 30 per pack: enough for a couple of evenings with one pack on its
own, small enough to keep every card distinct. Each new card was checked against the Classic deck
and every other pack, exact and near matches (a script with `difflib`); near repeats and one-word
variations of an existing card were rewritten.

| Game | Packs | Cards per pack before | After | Premium cards before | After |
| --- | --- | --- | --- | --- | --- |
| He's a 10, but… | 7 | 8 | 30 | 56 | 210 |
| Princess/King Treatment | 6 | 8 | 30 | 48 | 180 |
| Who Drinks? | 5 | 8 | 30 | 40 | 150 |

396 new cards, each with a German version in `i18n/de/voteGames.ts` or `i18n/de/whoDrinks.ts`
(German uses "du" and avoids gendered pronouns where the card can be about a He or a She). The Who
Drinks? pack cards contain no drinking, because the alcohol-free modes deal only pack cards.

Removed, with their UI, catalog entries, German strings and CSS:

- He's a 10: "Your own modes" (`ten-but.modes`) and "Cards of your own" (`ten-but.cards`).
- Princess/King Treatment: "Your own verdicts" (`princess-treatment.verdicts`) and "Cards of your
  own" (`princess-treatment.cards`).
- Who Drinks?: "Cards of your own" (`who-drinks.cards`).

Saved data: `cleanTen` keeps a saved `modes` list and `cleanPrincess` a saved `verdicts` pair as they
were, and `cleanDeck` still keeps `custom` cards, so saving the setup again never drops them. None of
it is dealt or shown. Deck presets made earlier still load; their own cards ride along unused, and a
preset's saved verdicts are ignored. Category filters now list only the packs (Who Drinks?).
These fields live in the game's setup key (`ten-but:setup`, `princess-treatment:setup`,
`who-drinks:setup`), which `forgetSetups` removes when the game is left, as it did on `main` before
this work. So they last until the player next leaves that game. Presets are stored apart and are
never removed this way. See "Saved game setups" below.

### Phase 6: skeletons, responsive layout and one Pub Quiz bug (Parts 20 and 21)

Skeletons. The skeleton system from the earlier async work (`components/Skeleton.tsx`, the `.skel`
styles) already meets Part 20: each screen draws its own layout, colors come from the theme tokens,
the shimmer stops under reduced motion, and a skeleton fades in only after 180 ms, so a fast answer
shows nothing and nothing flickers. A run against a fake cloud that answers after 1.5 s and then
fails: nothing at 0 ms, the Friends skeleton (7 blocks) at 0.7 s, and by 6.7 s the error text "That
didn't work. Try again in a moment." with a Try again button in its place. Same in light and dark, no
page errors. No skeleton stayed on screen after a failure, so nothing was changed.

Responsive. A Chromium sweep over 944 screens: home, Hub, friends, profile, room, and every game's
detail and play screen, in English and German, at 320, 360, 390, 430, 768 and 1280 px wide in light
and at 320 and 390 px in dark. The script flagged page side-scroll, elements that end up off screen
with no clipping parent, and text drawn outside its box. Side-scroll and off-screen elements: none.
The text hits were all checked on screenshots and were intended: ellipsized hint lines, card corner
indices and small chips. Zoom stays enabled (the viewport tag has no `maximum-scale` or
`user-scalable`).

Bug fixed: Pub Quiz showed "Your saved pick includes Premium…" to every new free player, because the
default setup holds every category and question type. `QuizSetup.tsx` now shows the notice only when
the saved pick contains some, not all, of the Premium categories or types, or a Premium level. Checked
in the browser: fresh setup no notice, a science pick or a hard level shows it, the untouched default
does not.

### Phase 7: regression

Commands (all run in this container on the final tree):

| Check | Result |
| --- | --- |
| `npx vitest run` | 874 of 874 passed, three runs in a row |
| `npx tsc -b` | passed |
| `npm run build` | passed |
| `npm run build:app` | passed |
| `npm run test:mobile` | 4 files, 11 tests passed |
| `cd mobile && npx tsc --noEmit` | passed |
| `cd mobile && npm run check` | passed (Expo export) |

One earlier full run failed once on the Arschloch test "random games keep every card and always end
with an Arschloch". The cause was found later; see "Follow-up: multiplayer stability".

Browser runs (Chromium, headless, Supabase requests blocked or faked):

- All 27 games: each opens, starts, takes taps and leaves through "Keep playing" or "Quit game"
  without page errors. Room-only games open the room screen.
- Bus Driver with two browsers through a local MQTT broker: the guest waits at setup, a guest reload
  and a host reload both come back to the pyramid, only the active player can lay or drag cards, and
  when the driver drops out the host ends the ride with Play again and Back to games while the guest
  sees "Waiting for the host…".
- The Phase 5 packs: only pack cards are dealt; old saved modes, verdicts and own cards stay in
  storage after the app saves again.

Known limits (updated in the follow-up below):

- No physical device or simulator was used. Keyboard behaviour, pinch zoom, safe areas and haptics
  still need a check on an iPhone and an Android phone.
- Leaving a game still clears its saved setup (`forgetSetups`, existing behaviour: the next game
  starts classic).

### Follow-up: multiplayer stability and the Arschloch test

Bus Driver ride after a reload (fixed). The room's shared state (`useShared('bd')`, kept by the host
and saved on the host's phone) already held part 1, the pyramid and the road picked. The ride itself
did not: `ClassicRide` and `BoardRide` kept the deck, the cards turned and the counts in their own
React state on the driver's phone, and the room only got a summary for the others to watch
(`progress`). A reload of the driver's phone mounted a new ride on a freshly shuffled deck, after the
bus animation again. Now:

- `RideOnline.run` holds the driver's whole ride (`RideState` or `BoardState`, deck included, plus
  the daily ride's deck count). The driver's phone writes it with every answer, in the same message
  as `progress`.
- A phone that opens mid-ride (`resumeOf`) carries on from `run`: same cards, same attempt, same
  sips, no bus animation. If it reloaded after the last right answer but before "Finish the ride",
  the ride ends with its own numbers.
- The host only takes a ride that is one answer on from the one it holds (`rideMove`): it replays
  every possible answer for the current question on its copy and compares. A rewritten deck, a miss
  sent as a hit, sips taken back, two answers in one message or an older state are refused, and the
  driver gets the host's state back. "Finish" is only taken from a ride that is done, with that
  ride's numbers. Two cases can't be replayed and are only checked by their counts (one card more,
  sips and attempts never down): the first answer, if the ride's starting state never reached the
  host, and an answer that needed a fresh deck. A driver on an older app version, which sends no
  `run`, is treated as before.
- Unchanged: a resent message is taken once (`useShared` numbers each move and checks the base
  version), and a host reload restores the room from the host's saved copy, ride included.

Players who leave (fixed). The room already tells the cases apart (`net/RoomProvider.tsx`):

| What happens | Room | Bus Driver now |
| --- | --- | --- |
| "Leave room" (guest) | member removed from the list | seat, hand and turn removed (`dropSeat`) |
| Host taps Remove | member removed, phone told | same as leaving |
| Reload, locked phone, lost signal | member kept, shown offline; the same phone (`clientId`) gets its member back on reconnect | seat and cards kept |
| "Leave the game" (guest, game screen) | still in the room | seat kept; can come back |
| Joins mid-game | new member | watches; seated at the next deal |

The host's game screen compares the member list with the one before (`leftRoom`). Only a player who
was listed and is gone counts as having left. After the host's own reload the list starts with the
host alone and the others come back one by one, so nobody is dropped then. `dropSeat` takes the seat
out of part 1 (whoever sat next takes the turn; the last player of a round starts the next round or
ends part 1), out of the pyramid (hand, cards laid, sips given) and out of a tiebreaker (one player
left drives). A driver who left keeps the ride, and the host can end it as before.

Stale players: there is no automatic expiry, on purpose. The room keeps an offline phone's place so a
phone locked in a pocket is still in the room when it comes back; guests stop trying to reconnect
only after ten minutes with the app open (`GUEST_GIVE_UP_MS`). The host removes a stale player with
Remove (lobby or crew sheet), and closing the room ends every place. A timer on the host would remove
phones the design means to keep.

The Arschloch test (fixed). The flaky test plays 200 random games with `Math.random` and stops a game
after 5000 moves as a guard against one that never ends, then asserts it is over. It failed twice in
earlier sessions (857 and 874 tests), not once as reported before; the failure text was not kept. A
seeded search over the same policy (20 000 games, the same mix of 2 to 8 players) found the cause:

| Players | Median moves | 99.9th percentile | Longest | Over 5000 |
| --- | --- | --- | --- | --- |
| 2 | 266 | 873 | 1081 | 0 |
| 5 | 347 | 1169 | 1609 | 0 |
| 7 | 604 | 2861 | 3243 | 0 |
| 8 | 787 | 4212 | 5584 | 2 of 2800 |

Every game ended; no game logic is wrong. With eight players and random lies and calls a game now
and then needs more than 5000 moves. Each run plays 28 eight-player games, so about one run in fifty
failed with `expected 'play' to be 'over'`. The test is now seeded (the same 200 games every run, so
a failure can be replayed) and stops a game at 20 000 moves. Its assertions are unchanged, and run
146 of the seeded set is one of the long eight-player games (5584 moves). With the old cap the seeded
test fails every time with that same message; with the new one it passes. Nothing else was found:
the test has no shared state, no timers and no async work, and it was not near its 30 s timeout
(about 1 to 6 s).

Saved game setups (unchanged, documented). `lib/storage.ts` `forgetSetups` runs when the Play or
OnlinePlay screen closes (quitting, going home, switching game; not on a reload, which runs no
cleanup). It removes every `prost:*:setup` and `prost:*:lives` key and the keys in `SETUP_KEYS`
(5000 rules and teams, Mäxchen house rules and scoring, Number Flip, Schweinerei rules and challenge,
King's Cup, Klatschen deck, Fuck the Dealer rules, Party settings). Those are the rules, modes and
options picked for one game, so the next game starts classic, which is what the comment on
`SETUP_KEYS` says it is for. Kept: presets and saved rides (`PresetShelf`), Pub Quiz's own questions
(`pub-quiz:own-questions`, moved out of the setup key earlier for this reason), Beat the Deck's
history switch, Accordion's best, Party's board, the Bus Driver daily best and the room games' saved
copies (`*:shared`, cleared when the host ends the game). It is intended, but it can surprise a
player who sets up Premium rules, goes home and comes back to find them reset; presets are the way to
keep them. It was not changed.

New tests: `bus-driver/online.test.ts` (the ride kept and resumed after a reload, each answer taken
once, an older state refused, cheating refused, arriving only when done, board rides, players leaving
in part 1, the pyramid and a tiebreaker, a driver who left, leaving told apart from offline and from
the host's reload, coming back) and the seeded `arschloch/logic.test.ts`.

Checked in the browser (Chromium, a local MQTT broker, `VITE_RELAY_SERVERS`):

- Ride reload, host driving: two answers in, the driver's phone reloads: same cards, same attempt
  and sips, same cards left, no bus animation. Then the watching phone reloads and sees the ride
  again; the driver's screen does not change. The ride runs to the end; Play again and Back to games
  on the host.
- Ride reload, guest driving: after a miss (attempt 2, 1 sip) the driver reloads: the same. Then the
  host reloads: the guest's ride is unchanged, the host watches again, and the ride ends on both.
- Seats, three phones and then a fourth: Ben reloads in the pyramid and keeps his seat and his 4
  cards; Cem taps Leave room and his row goes from the host's and Ben's screens; Dan joins mid-game
  and watches without a hand; the pyramid still plays to its end; the next deal lists Ana, Ben and
  Dan.

Gate on the final tree (all in this container):

| Check | Result |
| --- | --- |
| `npx vitest run` | 114 files, 889 tests passed; three more full runs before that all passed |
| Arschloch test alone | 20 of 20 runs passed |
| `npx tsc -b` | passed |
| `npm run build` | passed (the usual chunk size warning) |
| `npm run build:app` | passed |
| `npm run test:mobile` | 4 files, 11 tests passed |
| `cd mobile && npx tsc --noEmit` | passed |
| `cd mobile && npm run check` | passed (Expo export; the network blocked `cdp.expo.dev`, which the export does not need) |

The 27-game browser flow was not run again: these changes touch only Bus Driver's files and one
test, not the shared room, sync or navigation code (`net/`, `screens/`, `lib/router.ts`).

Still open: no device or simulator run. The tiebreaker is played on the host's phone and not kept in
the room, so a host reload during a tiebreaker starts it again (no cards are lost; it is a short
draw). A verdict on screen when the driver reloads ("Wrong. Drink 3") is not shown again; the next
question is.

## Phases

| Phase | Scope | Status |
| --- | --- | --- |
| 0 | Audit and plan | done |
| 1 | Keyboard and input foundation | done (device check open) |
| 2 | Game fixes | done (King's Cup, Beat the Deck, Pub Quiz, Number Flip, Mega TTT, Party, Bus Driver editor, icons) |
| 3 | Bus Driver multi-phone | done (two-browser run through a local MQTT broker; no device run) |
| 4 | App and social polish | done (see below; checked in Chromium only) |
| 5 | Content and removals | done (see below) |
| 6 | Skeletons and consistency | done (no change needed; one Pub Quiz bug fixed) |
| 7 | Regression and docs | done (Chromium and unit tests only; no device run) |
| 8 | Multiplayer stability follow-up | done (ride reload, seats, Arschloch test; no device run) |

## Rules for user data

Removed features never delete their storage keys. Saved data that the app can no longer show is left
where it is, and the loaders ignore fields they don't know. Each removal below says what happens to
the saved data.
