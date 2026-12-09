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
