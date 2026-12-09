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

Plan: one mechanism. The layout height stays fixed while the keyboard is up (no body swap, no
`--kb-h` relayout); the keyboard overlays the page; only the focused field is scrolled into view
inside its own scroll container when the visual viewport covers it. Sheets get their bottom padding
from the keyboard inset so their action stays reachable. Android keeps native resizing in one place
only.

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
| Number Flip | "Custom box" is the Premium flap count (`number-flip.advanced`). Removal must clamp saved sizes to 9 or 12. Modes are a radio grid. |
| Accordion | History (Premium) lists the moves of the game; Undo is separate. Decision in Phase 2. |
| Who Drinks | "Wheels" is a `LooksButton` in the options sheet. Icon checked in Phase 2. |

## Phases

| Phase | Scope | Status |
| --- | --- | --- |
| 0 | Audit and plan | done |
| 1 | Keyboard and input foundation | |
| 2 | Game fixes | |
| 3 | Bus Driver multi-phone | |
| 4 | App and social polish | |
| 5 | Content and removals | |
| 6 | Skeletons and consistency | |
| 7 | Regression and docs | |

## Rules for user data

Removed features never delete their storage keys. Saved data that the app can no longer show is left
where it is, and the loaders ignore fields they don't know. Each removal below says what happens to
the saved data.
