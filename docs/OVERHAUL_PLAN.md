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

## Phases

| Phase | Scope | Status |
| --- | --- | --- |
| 0 | Audit and plan | done |
| 1 | Keyboard and input foundation | done (device check open) |
| 2 | Game fixes | done (King's Cup, Beat the Deck, Pub Quiz, Number Flip, Mega TTT, Party, Bus Driver editor, icons) |
| 3 | Bus Driver multi-phone | done (two-browser run through a local MQTT broker; no device run) |
| 4 | App and social polish | |
| 5 | Content and removals | |
| 6 | Skeletons and consistency | |
| 7 | Regression and docs | |

## Rules for user data

Removed features never delete their storage keys. Saved data that the app can no longer show is left
where it is, and the loaders ignore fields they don't know. Each removal below says what happens to
the saved data.
