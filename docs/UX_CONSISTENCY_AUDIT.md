# UX consistency audit: buttons, end screens, loading states

Audit of December 2026 on branch `claude/busy-mccarthy-am20vd`. It covers how each of the 27 games ends, restarts and lets players leave, and how the Hub screens behave while loading, when empty and when a request fails. The design itself is unchanged: same typography, colours, spacing and navigation, with light and dark mode and German and English kept as they were.

## Shared rules

Every game runs inside `src/screens/Play.tsx`, so some things were already the same everywhere:

- **Leaving a game:** the X in the game bar opens "Leave the game?". "Quit game" is the red button and "Keep playing" closes the sheet.
- **Start over:** Beat the Deck and Mega Tic-Tac-Toe ask before starting over.
- **Premium locks:** they stay greyed out with the lock badge and open the paywall. No entitlement or pricing logic changed.

New in this audit: every finished game uses one action group, `src/components/EndActions.tsx`.

| Position | Button | Style |
|---|---|---|
| 1 | Play again (or a game-specific label such as "Next race", "Next game" or "New quiz") | `BigButton` xl, primary |
| 2 | Game-specific extras ("Change the rules", "Change the mode", "Pick other players") | `BigButton` glass |
| 3 | Back to games | `BigButton` glass |
| — | Room guests who can't restart see "Waiting for the host…" | text |

The group sits in `.sticky-action`, which already pads for the home indicator (safe area). Labels that meant the same thing were merged into "Play again": "New game", "Rematch" and "Race again". A test (`src/components/EndActions.test.tsx`) fails if any game brings them back.

## The 27 games

| Game | End screen | Change |
|---|---|---|
| Bus Driver | `RideFinish` | EndActions |
| Hose runter | round end, game end | EndActions at game end (host restarts); the round end keeps "Next round" |
| King's Cup | game over | EndActions |
| Klatschen | result | EndActions |
| Fuck the Dealer | two end screens | EndActions; only the host restarts |
| 5000 | podium | EndActions |
| Mäxchen | result | EndActions; "Change the rules" as an extra; Back to games added |
| Schweinerei | result | EndActions |
| Speed | match end | EndActions; "Rematch" became "Play again"; "Pick other players" as an extra |
| Palace | in-card result | label "New game" became "Play again", xl; layout kept inside the card |
| President | round screen | unchanged: Next round / New players; guests wait for the host to deal |
| Arschloch | game end | EndActions (host restarts) |
| Horse Race | race end | EndActions; "Race again" became "Play again", "Next race" during a cup |
| Trash | in-card result | Play again made xl; layout kept inside the card |
| Who Drinks? | none (open-ended) | — |
| Princess Treatment | `vote/CardGame` deck end | EndActions |
| 10 but | `vote/CardGame` deck end | EndActions |
| Party | result | EndActions |
| Rat Screw | game end | EndActions (host restarts) |
| Color Clash | game end | EndActions (host restarts) |
| Spellbound | game end; between rounds | EndActions at game end; host's "Next round" between rounds |
| Number Flip | final round; mid-round | EndActions with "Change the mode" at the end; mid-round unchanged; Back to games added |
| Mega Tic-Tac-Toe | inline restart on the board | unchanged (asks before starting over) |
| Beat the Deck | `SoloEnd` | EndActions |
| Accordion | `SoloEnd` | EndActions |
| Vierer | game end | EndActions (host restarts) |
| Pub Quiz | `End` (rooms), `SoloEnd` | EndActions; "New quiz" for the host, guests now see "Waiting for the host…" |

## Loading, empty and error states

Only three Hub screens wait on the network: Season Pass, Friends (including the leaderboard and group stats) and Achievements. The rest (Discover, Game nights, Collection, Store, Profile and stats) read what is on the phone.

Two bugs were fixed:

- **Season Pass:** a failed first load showed "No season is running right now" under the error. Now a failed load stays unloaded and offers "Try again". The button is disabled while the retry runs.
- **Friends:** a failed first load offered "Get my friend code", even to players who already had one. Now it shows the error and "Try again".

Achievements already shows the list worked out on the phone while the server check runs, so it has no skeleton.

## Skeletons

`src/components/Skeleton.tsx` provides these primitives:

- `Skeleton`
- `SkeletonText`
- `SkeletonAvatar`
- `SkeletonRow`
- `SkeletonCard`
- `SkeletonGroup`
- `SkeletonList`

The styles are `.skel*` in `src/styles/global.css`.

- **Only real waits:** skeletons stand in for a request in flight, never for a timer of their own.
- **No flash:** they fade in after 180ms through a CSS animation delay, so a fast answer never shows them.
- **Light and dark:** they use the `--surface-2` and `--line` tokens.
- **Reduced motion:** no shine and no fade. They still appear late.
- **Accessibility:** each placeholder is `aria-hidden`. The group is one `role="status"` with `aria-busy` and a "Loading…" label for screen readers.
- **Taps:** nothing in them can be tapped.
- **Background refresh:** a refresh after an action keeps the content on screen and shows no skeleton.

Where they are used:

- Season Pass (head card and levels)
- Friends (code card and rows)
- The friends' leaderboard
- Group stats
- Backup and board code sheets (a placeholder in the code card's shape)
- The paywall's products (two placeholder rows while the store answers)

## How it was checked

- Unit tests: `src/components/EndActions.test.tsx` and `src/components/Skeleton.test.tsx`.
- Browser journeys with Playwright and Chromium at 390×844, against the Vite dev server with an intercepted fake backend:
  - Season Pass: skeleton, failure, retry, empty state, exactly one retry request, dark mode.
  - A fast answer never makes a skeleton visible (opacity sampled every frame).
  - Friends: failure, retry, join card.
  - Reduced motion.
  - King's Cup played to the end in English and German: Leave the game and Keep playing, end-screen button order, xl height, Play again deals a fresh table, Back to games leaves.
- Not tested on a phone or simulator.

## Left as is

- **Friends lists after a failed load:** when the first load works but a later list request fails, the lists can read "No friends yet" under the error banner. The banner makes the failure clear, so this was left.
- **Mid-game buttons:** "Next: {name} →" and "Next round" are xl in every game except Schweinerei. There the button is the default lg and sits along the foot of the table on purpose, so it was left.
- **Room connection screens:** `Room`, `OnlinePlay` and the waiting states while connecting were not part of this audit.

## Buttons and async actions (app-wide pass)

A third pass in December 2026 went through every button that starts a request or opens something: Hub, Friends and groups, Season Pass, Premium and the paywall, Settings, backups, rooms, shared presets and boards, and the start, play and leave flow of all 27 games.

### Fixed

- **Dead "Add friend" button:** `BigButton` always rendered `type="button"`. In the Friends form that meant tapping "Add friend" did nothing; only the keyboard's Go key sent the code. `BigButton` now takes `type`, and that button is the form's submit.
- **Code lost after a failed join:** when joining a room failed, the start screen came back with an empty code field, because it remounted after the connecting screen. It now starts with the code the guest tried, next to the error.
- **Silent sharing:** four places had their own copy of "share, or copy where there's no share sheet" (invite friends in the Hub and in Settings, friend and group codes, the room link, backup and board codes). On a desktop browser the copy happened without any sign, a refused share sheet was treated like a cancel, and a failed copy said nothing. One helper (`src/lib/share.ts`) replaces them: a refused sheet falls back to the clipboard, and the button or row says "Copied" or "Couldn't copy" for two seconds.
- **Backup and board codes:** a failed request left the sheet with an error and no way forward except closing it. The sheets now offer "Try again". While the server answers, a placeholder holds the card's place. It is built from the card's own markup with an invisible code of the same length, so it has the card's height at every width: a backup code wraps to two lines on phones up to about 400px wide (154px card) and fits on one above that (119px). The first version used a fixed height that the generic `.skel` rule overrode to one text line (16px); the browser check below caught it. The sheet's first line doesn't depend on the code, so it now shows from the start.
- **Paywall:** while the store answered, the product area was empty and the prices then pushed the sheet down. Two placeholder rows the size of a product now hold their place. During a purchase or restore the only sign was disabled buttons; the sheet now says "One moment…". The purchase, restore and entitlement logic is unchanged.

### Standardized

- **Busy buttons:** `BigButton` has a `busy` prop. A busy button is disabled, marked `aria-busy`, and reads "One moment…" in place of its label. The buttons are full width, so the label change moves nothing. It is used by the Season Pass claim and retry, the Friends join and retry, and deleting server data. Smaller controls (code forms, chips, shared presets) keep their own short busy labels ("…", "Loading…", "Reporting…").
- **Duplicate taps:** every request a button starts was checked for a second tap while it runs. All of them are disabled or guarded during the request: Friends and groups (one shared `act`), Season Pass, presets, backups, the paywall, and the Party dice.
- **Inputs on failure:** the friend code, group name, group code, preset code and backup code are cleared only after success, so a failure keeps what was typed.

Background work that fails quietly on purpose (telemetry, sync, font loading, realtime) was left that way; nothing waits on it.

### Checked in the browser

Everything below ran in Chromium (Playwright) at 390×844 unless a width is given, against the Vite dev server. There is no real backend: the server-side journeys used a second dev server built with a fake Supabase address, and Playwright answered its requests. Not tested on a phone or simulator.

**Basic flow of all 27 games.** For each game: open its page, start it, tap the game's own buttons up to 12 times (inside an open sheet first, since a sheet blocks what is behind it), close any open sheet, open the leave sheet, check that "Keep playing" stays in the game, then check that "Quit game" goes home. Page errors and console errors were recorded. Result: no page errors, no console errors, and no blank screens in any game.

| Game | Start | Taps that changed the screen | Keep playing | Quit game |
|---|---|---|---|---|
| Accordion | game | 12 of 12 | stays | home |
| Beat the Deck | game | 12 of 12 | stays | home |
| Bus Driver | game | 12 of 12 | stays | home |
| 5000 | game | 12 of 12 | stays | home |
| Horse Race | game | 12 of 12 | stays | home |
| King's Cup | game | 2 of 5 (see note) | stays | home |
| Klatschen | game | 12 of 12 | stays | home |
| Mäxchen | game | 4 of 8 (see note) | stays | home |
| Mega Tic-Tac-Toe | game | 12 of 12 | stays | home |
| Number Flip | game | 12 of 12 | stays | home |
| Party | game | 2 of 5 (see note) | stays | home |
| Princess Treatment | game | 12 of 12 | stays | home |
| Pub Quiz | game | 3 of 6 (see note) | stays | home |
| Schweinerei | game | 12 of 12 | stays | home |
| 10 but | game | 12 of 12 | stays | home |
| Trash | game | 1 of 4 (see note) | stays | home |
| Who Drinks? | game | 1 of 1 | stays | home |
| Arschloch | room screen | not applicable | not applicable | not applicable |
| Color Clash | room screen | not applicable | not applicable | not applicable |
| Spellbound | room screen | not applicable | not applicable | not applicable |
| F*ck the Dealer | room screen | not applicable | not applicable | not applicable |
| Hose runter | room screen | not applicable | not applicable | not applicable |
| Palace | room screen | not applicable | not applicable | not applicable |
| President | room screen | not applicable | not applicable | not applicable |
| Rat Screw | room screen | not applicable | not applicable | not applicable |
| Speed | room screen | not applicable | not applicable | not applicable |
| Vierer | room screen | not applicable | not applicable | not applicable |

The ten room games start with "Play together", which opens the room screen. That is how they are built: every player uses their own phone. Playing them needs a second device in the room, so their game screens were not tested here.

Each tap that changed nothing was replayed and compared against the whole page:

- **King's Cup:** "Rules & deck" opened its sheet, and the locked "Your own rules" in it opened the paywall. The paywall's "Terms of use" opens the legal page in a new tab, so the game screen stays the same.
- **Mäxchen:** picking 31 in the Announce sheet selects it. Picking it again changes nothing.
- **Party:** "Whole board" and "Back to the pawn" switch the view (the page changes, its text does not).
- **Pub Quiz:** the tap landed while the "Wrong" feedback was on screen.
- **Trash:** a card slot does nothing until the player has drawn a card, as the game says ("Tap the stock"). The tap gives no feedback, which is a design point, not a broken button.

An earlier run timed out in Klatschen, Schweinerei and Mäxchen because the script tapped behind an open sheet. The sheet's backdrop blocked those taps, which is correct, and the rerun above taps inside the sheet.

**Premium locks.** Checked on the start screen of the 17 games that have one (a room game's play address leads to its game page), on all 27 game pages, and on the Hub, Discover, Profile, Friends, Game nights, Collection, Achievements, Season Pass, Store and Settings:

- Free: 63 locks on 14 screens. Discover has 29: its Premium cards, each named after its game. Pub Quiz 7, Number Flip 6, Party 4, Princess Treatment 3, 10 but 3, Trash 3, Horse Race 2, and one each in 5000, Klatschen, Mäxchen, Schweinerei, Profile (Long-term stats) and Game nights (Game Night Planner). No game page carries a lock.
- Every lock has the label "…. Premium feature, locked. Tap to learn more." and opens the paywall with the feature it explains. Escape closes it. Tapping a lock never changed the route and never unlocked anything: the lock count was the same afterwards.
- With Premium simulated (the paywall's dev-only switch), no lock was left on any of these screens. Each unlocked control is there and usable, for example Horse Race's Championship can be picked without the paywall, Number Flip's 2 v 2 teams is an On/Off switch, and Klatschen, Princess Treatment and 10 but show "New", "Add a card" and their own modes.
- After switching the simulation off, every screen had its locks back, with the same counts.
- Locks inside sheets (such as King's Cup's "Your own rules") were not part of this count. The game flow above reached that one and it opened the paywall correctly.

**The fixes, one by one** (38 checks, all passed):

- **Add friend:**
  - Tapping the button sends the form, and Enter (the keyboard's Go) does too.
  - The button is disabled while the request runs. A second tap or Enter during it sends nothing.
  - A failure shows a message and keeps the code; the retry sends the same code.
  - Success clears the field.
- **Sharing** (this Chromium has no share sheet, like most desktop browsers):
  - The friend code chip says "Copied", the clipboard holds the text, and the label comes back after 2 seconds.
  - The invite rows in Friends and in Settings say "Link copied ✓" and copy the link.
  - With a clipboard that refuses, the chip says "Couldn't copy" in English and "Kopieren ging nicht" in German, and comes back after 2 seconds.
  - A share sheet the person closes copies nothing and shows no message.
  - An available share sheet gets the title and text, and the label stays.
- **Backup code:**
  - A placeholder with one busy status shows while the server answers.
  - A failure says what happened and offers "Try again"; the retry shows the placeholder again, then the code, without reopening the sheet.
  - At 320px (German, light), 390px (dark) and 430px (light), the card replaces the placeholder at the same position and height.
  - "Send it" copies the code.
- **Deleting server data:**
  - The button reads "One moment…" ("Einen Moment…" in German), is disabled and `aria-busy`, and keeps its height.
  - A second tap sends nothing, and success is shown.
- **Room join:** without a reachable room server the join fails with "No connection to the room server. Check your internet and try again.", the code stays in the field, and Join can be tapped again. A successful join needs a host on another device and was not tested.
- **Paywall:** its products only show in the store app, so the browser check measured the placeholder row: 60px high with the same corner radius as a product row. The "One moment…" status and the disabled buttons while buying or restoring are covered by unit tests only.
- **Not checked in the browser:** the board code sheet (Party, Premium). It uses the same placeholder and retry as the backup sheet, and unit tests cover it.

### Test commands

All on the final commit, with every new test included:

| Command | Result |
|---|---|
| `npx vitest run` | 112 files, 855 tests passed |
| `npx tsc -b` | passed |
| `npm run build` | passed |
| `npm run build:app` | passed |
| `npm run test:mobile` | 4 files, 11 tests passed |
| `cd mobile && npx tsc --noEmit` | passed |
| `cd mobile && npm run check` | passed (web bundle, typecheck, iOS and Android export) |
| Fresh clone, root `npm ci`, `npm test`, `npm run build` (as CI does, without `mobile/`) | 112 files, 855 tests; build passed |

### Known limitations

- **Devices:** no phone or simulator was used. Haptics, the native share sheet, the store's product list and purchase flow, and keyboard behaviour need a check on an iPhone and an Android phone.
- **Game logic:** the browser flow covers opening, starting, the first taps and leaving each game. It does not play games to the end or check their rules.
- **Room games:** the ten room games and a successful room join need a second device and were not tested in the browser.
- **Trash:** tapping a card slot before drawing gives no feedback. This was left alone because it belongs to the game's design.

## Wording and native feel (Humanizer and Mobile Native pass)

A second pass in December 2026 used two skills from `.claude/skills`. `humanizer` checks writing for AI tells. `mobile-native` checks the platform layer of a web app on a phone: tap feedback, viewport, safe areas, keyboard, scrolling and the status bar.

### Wording

All 3,807 English strings and their German translations were scanned for the skill's tells. They include dashes as connectors, "not X but Y", stock AI words, chatbot phrases and stacked exclamation marks. German was also scanned for formal address, anglicisms and inconsistent spelling. Hub, Premium, Season Pass, errors, confirmations and all 27 game taglines were also read in full. The copy was already plain and specific, so most of the fixes are bugs:

- **The brand name:** an earlier pass that removed exclamation marks had turned "prost!" into "prost." in six share texts and in Settings. The name keeps its "!".
- **Formal address in German:** "Ihr Code", "Ihr Name" and "Ihr Freundescode" (meant as "their") read as the formal "your" in an app that says "du", so they seemed to ask for your own code. A leading "Sie" or "Ihre" after a colon had the same problem in five rules and the Season Pass Premium-track line. All are reworded, with their meaning unchanged.
- **Settings:** the language note had a wrong apostrophe and the wrong spelling of the name. The German version pointed at "the settings" from inside the app's own settings; it now says the phone's settings. "anti-alcoholic drink" is now "alcohol-free drink".
- **Smaller fixes:**
  - "Prüf" instead of "Check".
  - "Bitte den Host" instead of assuming the host is a he.
  - "nochmal" spelled one way throughout.
  - Two German taglines fixed: Mäxchen's grammar, and Number Flip's rule (the flaps add up to the roll; they don't fit together).
  - English dashes removed from Who Drinks and the Mystery Race rule.
- **Leave the game:** the sheet now says "This game won't be saved.", like the other confirmations that state their consequence.

Left alone on purpose:

- German dashes in game rules, which are ordinary German punctuation.
- The repeated "never anything about drinking", which the store guidelines call for.
- Playful lines such as "Oops, something spilled.", which carry the app's voice.

### Native feel

The platform layer was already in place before this pass:

- **Taps and selection:** no tap highlight, `touch-action: manipulation`, and long presses don't select text on controls.
- **Hover:** no hover-only styles.
- **Height and safe areas:** dvh units and `--app-h` for the iPhone home-screen app, and safe-area padding.
- **Overscroll:** controlled per platform.
- **Status bar:** `theme-color` follows the top of the screen (`lib/themeColor.ts`).
- **Native app:** haptics through `expo-haptics`, and Android Back routed to the page.

This pass added:

- **Code fields:** the friend and group code fields now work like the room and backup code fields. They use `type="search"`, so iPhones don't offer contact autofill, and autocorrect and spellcheck are off, so iOS can't rewrite a code. The return key says Go.
- **Labels:** the offline friends sheet's fields now have labels for screen readers; before, they had placeholders only.
- **Landscape text:** `text-size-adjust: 100%` stops iOS from enlarging text on its own when the phone turns sideways.

Checked at 320px, the smallest supported width, in German and English, light and dark: every Hub screen, Settings and all 27 game pages fit, with no clipped labels. This was tested in Chromium only, not on a phone.

### Still open

- **Larger text:** (Update: pinch zoom now works everywhere except on a game being played; see "Zoom" in `docs/OVERHAUL_PLAN.md`. The rest of this point still stands.) When this was written, the page turned off pinch zoom (on purpose: players tap fast during play), and the store app fixes Android's text zoom at 100%. iOS doesn't apply Dynamic Type to web fonts either. Together this means players who set larger text on their phone get no larger text in prost!. The skill counts turning off zoom as an accessibility failure. A fix would read the phone's font scale in `mobile/App.tsx` and pass it to the page. It needs testing on real phones, because the game tables are laid out tightly, so this pass didn't change it.
- **Real devices:** everything above was checked in code and in Chromium. Sticky hover, keyboard overlap, safe areas and haptics need a check on an iPhone and an Android phone.

## Multiplayer stability (Bus Driver follow-up)

The details, tables and test lists are in `docs/OVERHAUL_PLAN.md` under "Follow-up: multiplayer
stability and the Arschloch test". In short:

Fixed and checked in two to four Chromium browsers through a local broker:

- **Reload during the bus ride:** the room now keeps the driver's whole ride (deck, cards turned,
  attempt, sips). A reloaded phone, driver or host, carries on with the same cards instead of a new
  ride, and the host checks every answer against its own copy before taking it.
- **Leaving:** "Leave room", or the host's Remove, takes the player's seat, hand and turn out of the
  running game. A reload, a locked phone or lost signal keeps the seat, and the same phone gets it
  back. Someone who joins mid-game watches and is seated at the next deal.
- **Arschloch test:** it failed now and then because a few eight-player random games run longer than
  the test's 5000-move cap. It is now seeded and stops at 20 000 moves, and its assertions are
  unchanged.

Not changed, and why:

- **No automatic removal of offline players:** the room keeps a locked phone's place on purpose. The
  host removes a stale player by hand.
- **Saved setups are cleared on leaving a game:** this is intended ("the next game starts classic")
  and was already the case on `main`. Presets are kept.

Still open:

- **No device run:** the multiplayer checks ran in desktop Chromium only.
- **Reloads:** a reload during the tiebreaker (host only) starts the tiebreaker again. A verdict that
  was on screen during a reload is not shown again.
