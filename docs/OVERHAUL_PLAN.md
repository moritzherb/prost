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
- Known limits: a driver who reloads mid-ride starts the ride again from the first question. A
  player who leaves keeps their seat and their cards, so they can still end up driving.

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
with an Arschloch". It passed in 48 runs of the file on its own and in the next three full runs, and a
throwaway script that played 20 000 random games with the same policy found no broken game. The test
uses `Math.random`, so this looks like a rare seed the test's own player policy handles badly; the
cause is not found. The test was left as it is.

Browser runs (Chromium, headless, Supabase requests blocked or faked):

- All 27 games: each opens, starts, takes taps and leaves through "Keep playing" or "Quit game"
  without page errors. Room-only games open the room screen.
- Bus Driver with two browsers through a local MQTT broker: the guest waits at setup, a guest reload
  and a host reload both come back to the pyramid, only the active player can lay or drag cards, and
  when the driver drops out the host ends the ride with Play again and Back to games while the guest
  sees "Waiting for the host…".
- The Phase 5 packs: only pack cards are dealt; old saved modes, verdicts and own cards stay in
  storage after the app saves again.

Known limits:

- No physical device or simulator was used. Keyboard behaviour, pinch zoom, safe areas and haptics
  still need a check on an iPhone and an Android phone.
- Bus Driver: after a reload the player is back at the pyramid, but a ride that was under way starts
  over. A player who leaves the room keeps their seat.
- Leaving a game still clears its saved setup (`forgetSetups`, existing behaviour: the next game
  starts classic).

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

## Rules for user data

Removed features never delete their storage keys. Saved data that the app can no longer show is left
where it is, and the loaders ignore fields they don't know. Each removal below says what happens to
the saved data.
