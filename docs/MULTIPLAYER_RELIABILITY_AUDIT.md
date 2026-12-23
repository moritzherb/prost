# Multiplayer and lobby reliability audit

Scope: the four reported problems (buttons disappearing, layouts differing between phones, missing animations, players wrongly shown offline), the room transport, the shared-state hook and all 17 online games.

All testing so far ran in desktop Chromium (Playwright). Viewports were 390×844 with touch, 320×568 and 430×932; each multi-phone test opened two browser contexts on an in-memory MQTT broker. No iPhone, Android phone or simulator has been used yet. The iOS-specific fixes below follow from the user's screen recordings and known WebKit behaviour, and still need a real device to confirm them.

## Findings and root causes

### 1. Moves arrived out of order (all room games)

On Supabase Realtime a pair of phones talks over two channels: the first messages go by REST to the inbox channel, later ones over a per-pair websocket channel, and the transport switches back to REST whenever presence flaps. The two channels give no ordering guarantee between them, so a newer game state could arrive before an older one. A guest then rendered the older state last. This explains the ERS deck count going 24 → 25 → 24 in the recording, and cards that seemed to jump back.

### 2. Simultaneous moves were dropped (Geo Bee, Quiz Board, ERS, Bus Driver)

`useShared` is host-authoritative: a guest sends its new state together with the version it was based on, and the host takes it only if that version is still current. When two guests moved within the same round trip, the second one was based on an old version and got rejected. Its phone was then reset to the host's state. In Geo Bee this lost a pin and left the host on "Pin set. Waiting for the others (1 of 2)…", matching the user's screenshot. Two browser contexts reproduced it in 3 of 3 rounds with the old code.

### 3. Hello lost → player never listed (lobby)

A guest sent `hello` once when the connection opened. If that one message was lost, which happens during the REST→websocket switch, the host never added the guest, and the guest's phone stayed in a room that didn't list them. With one hello dropped in the test, the old code never listed the guest (checked for 12 s).

### 4. Lobby list could go stale (presence)

Guests only received a lobby list when something changed. One missed `lobby` message left a phone showing an old member list, e.g. a player marked offline who had already come back, until the next change.

### 5. Middle pile moved and differed between phones (ERS)

The ERS middle box sized itself to its content: pile thickness and the card fan width changed with every card, so the area moved on each play. Each phone also had a different number of cards in each pile, so the same card sat at different heights on the two phones (up to 15 px apart in the reproduction). The top card's x position moved from 115 to 185 px as the fan grew.

### 6. Top bar and buttons blank for single frames (iOS, recordings)

In both recordings the top bar (X, ?) is missing in every frame while its space stays reserved. The Slap button, own pile, opponent pile and the F*ck the Dealer rank buttons each vanish for single frames. The Slap button vanished while its label still read "24 cards", which a React render cannot produce, so this is WebKit painting, not app state. Chromium did not reproduce it; the removal observer logged no remounts of these elements.

Likely causes, both known WebKit behaviours:

- **Sticky elements on screens that don't scroll.** iOS places a `position: sticky` layer through the scrolling tree. When the page height changes without a scroll, the layer can stay undrawn. The play screen's top bar and bottom action bar were sticky on every screen, including screens that never scroll.
- **Opacity transitions on the FTD rank buttons.** An element that starts an opacity transition can paint blank for a frame. The rank buttons animated opacity on every guess.

The single-frame blanks of the Slap button and the piles have no confirmed cause yet (see Remaining problems).

## Fixes

| # | Fix | Files |
|---|---|---|
| 1 | Every message on a connection carries a sequence number. The receiver delivers in order, holds a gap for up to 1 s, then skips ahead; duplicates and older messages are dropped. Messages without a number (older app versions) pass straight through. | `src/net/relay.ts` |
| 1 | The host stamps each state with a run id. A guest drops any state older than the newest it has seen from the same run, before the ack guard. | `src/net/shared.ts` (`freshState`) |
| 2 | The host keeps the last 64 states. A guest move based on an older version is re-applied on top of the current state by the game's own `rebase` function, and it is checked again with the game's rules. If the re-applied move changes nothing or breaks a rule, it is rejected as before. | `src/net/shared.ts` (`hostTakes`), plus `rebaseGuess` (Geo Bee), `rebaseBuzz` (Quiz Board), `rebaseMove` (ERS), `rebaseLay` (Bus Driver) |
| 2 | ERS: a slap that lost the race is dropped, not punished as a wrong slap. | `src/games/rat-screw/logic.ts` |
| 3 | A guest repeats `hello` every 2 s until the host answers with the lobby. | `src/net/RoomProvider.tsx` |
| 4 | New `sync` message: a guest asks for the member list every 15 s while the page is visible, and again when the page becomes visible. The guest says which list it has (a short hash), and the host answers only that guest, and only if it has another one: the list carries every photo. | `src/net/protocol.ts`, `src/net/RoomProvider.tsx` |
| 5 | The ERS middle box has a fixed height. Piles reserve their full 54-card height, with the per-card step scaled to the viewport height so a 320×568 screen still fits without scrolling. The fan is anchored so the top card always sits in the same place. The status line is one line with an ellipsis. | `src/styles/global.css`, `src/games/rat-screw/RatScrew.tsx` |
| 6 | The play screen's top bar and bottom action bar are sticky only while the page actually scrolls (`usePageScrolls` adds a `scrolls` class). On screens that fit, they are plain positioned elements. | `src/lib/usePlayingScreen.ts`, `src/screens/Play.tsx`, `src/screens/OnlinePlay.tsx`, `src/styles/global.css` |
| 6 | FTD rank buttons animate transform only, not opacity. | `src/styles/global.css` |

No backend or database change was needed.

## Presence model

| State | What it means | Where it shows |
|---|---|---|
| Online | The host hears from the player (heartbeat every 4 s). | Green dot in the lobby and crew sheet |
| Reconnecting | Your own connection dropped and the app is reconnecting. For others, a player stays Online for up to 13 s of silence, so a short drop does not flash Offline. | "Connection lost. Reconnecting…" notice on your own phone |
| Offline | The host heard nothing for 13 s. The seat is kept and the player can come back. | Grey dot and "Offline" tag |
| Left room | The player tapped leave. The seat is released. | Player removed from the list |

The false "Offline" reports come from findings 3 and 4. A phone the host never listed, or a stale list, shows a player as missing or offline while they are connected. After the fixes, a lost hello is recovered in about 2 s and a stale list within 15 s, or immediately when the page becomes visible.

Other players see no separate "Reconnecting" label for a peer: a peer is Online until 13 s of silence, then Offline. Adding a peer label would need the host to broadcast a new member field; it is listed under Remaining problems.

## Game matrix

Sync model: **shared** = `useShared` state with version check; **actions** = guests send moves, the host applies them in order against its own state and validates them (`useFreshMoves` drops duplicates). The ordered transport (fix 1) and stale-state guard apply to every game.

| Game | Sync | Can moves collide? | Collision handling | 2-phone smoke |
|---|---|---|---|---|
| Bus Driver | shared | Yes, several riders lay on one row | `rebaseLay` re-applies the lay | ok |
| Pants Down | actions | Turn-based | Host applies in order | ok |
| F*ck the Dealer | actions | Turn-based (one guesser) | Host applies in order; stale moves rejected by step | ok |
| KA5000 | shared | Turn-based | Version check | ok |
| Speed | actions | Yes, both play at once | Host applies in order and validates each | ok |
| Palace | actions | Turn-based | Host applies in order | ok |
| President | shared | Turn-based | Version check | ok |
| Asshole | shared | Turn-based | Version check | ok |
| Trash | shared | Turn-based | Version check | ok |
| Egyptian Rat Screw | shared | Yes, slaps race; plays during a slap | `rebaseMove`; a slap that lost the race is dropped | ok, plus layout and consistency runs |
| Color Clash | shared | Turn-based | Version check | ok |
| Spellbound | shared | Turn-based | Version check | ok |
| 4er | shared | Turn-based | Version check | ok |
| Pub Quiz | shared | Buzz race | First buzz wins; a later buzz is rightly rejected | ok |
| Quiz Board | shared | Buzz race | `rebaseBuzz` (only while nobody has buzzed) | ok |
| Geography Bee | shared | Yes, everyone pins at once | `rebaseGuess` keeps every pin | ok, plus race run |
| Cross Out | actions | Yes, everyone crosses at once | Host applies in order and validates each | ok |

"2-phone smoke" means: host starts the game from the lobby; both phones reach the same route; on both, the top bar with X sits at y 0, visible and fully opaque; the game renders; End game returns both phones to the lobby; no page or console errors.

## Tests

### Unit tests (each fails on the old code)

- `src/net/relay.test.ts`: reordering, an old message after a newer one is dropped, a lost message holds others back for no more than 1 s, unnumbered messages pass through.
- `src/net/shared.test.ts`: `freshState` (3 cases), `hostTakes` with and without a rebase (3 cases).
- `rebase*` tests in Geo Bee (2), Quiz Board (2), ERS (3) and Bus Driver (2).

### Browser runs (Playwright, two contexts unless noted)

| Run | Result after fixes | Result before |
|---|---|---|
| Geo Bee, both players pin at the same moment, 3 rounds | 3 of 3 rounds keep both pins | Pin lost, host stuck on "Waiting for the others (1 of 2)" |
| Lobby, first hello dropped | Guest listed after 2.06 s | Never listed (12 s) |
| Lobby, guest messages cut for 15 s | Offline shown after 13.6 s; both phones Online again 3.0 s after the cut ends | — |
| ERS layout, 80 steps, 390×844 | Middle box fixed at the same rect on both phones; top card differs only by its tilt | Top card y differed by up to 15 px between phones; box resized every move |
| ERS layout at 320×568 and 430×932 | Fits without scrolling; box fixed | 320×568 scrolled by 23 px |
| ERS consistency, 2×80 steps with 11 simultaneous slaps | 0 pile-count mismatches between phones | — |
| ERS in German, dark mode, 30 steps | Bar at y 0, box and Slap button fixed, no scroll | — |
| Sticky check on non-scrolling and scrolling screens | Bar and action bar plain on screens that fit, sticky on screens that scroll | — |
| All 17 online games, 2-phone smoke | 17 ok, 0 issues | — |
| All local games, 1 phone: start, tap through, leave sheet, quit | All ok, no page or console errors | — |

### Gate

`npx tsc -b` clean · `npx vitest run` 122 files, 984 tests passed · `npm run build` ok · `npm run test:mobile` 11 passed.

## Remaining problems

- **iOS single-frame blanks of the Slap button and piles.** No cause is confirmed. The sticky and opacity fixes may cover them; this needs Safari Web Inspector on a phone (see below).
- **No peer "Reconnecting" label.** Others see a player as Online for up to 13 s of silence, then Offline.
- **Mixed app versions.** An older app in the same room sends unnumbered messages, which are delivered unordered as before. Old hosts ignore `sync`, and old guests don't send it.
- **Supabase transport not exercised end to end.** The browser runs used the MQTT relay. Ordering is handled in the shared connection layer used by both transports, but the REST/websocket switch itself was not reproduced against a live Supabase project.

## Real-device test plan

Two phones, ideally one iPhone (iOS 17 or later) and one Android phone, both running the store app build from this branch, on different networks (one on Wi-Fi, one on mobile data).

1. **ERS layout.** Host a room, join with the other phone, start Egyptian Rat Screw. Play 30+ cards. Check that the middle pile never moves, that the top card sits in the same place on both phones, and that the X, ? and Slap button never flicker. Screen-record both phones.
2. **ERS slap race.** On a slap card, both players slap together 10 times. Card counts must match on both phones after each slap. The loser of a race must not get a penalty.
3. **Geo Bee pins.** Three rounds, both players drop the pin at the same moment. Both pins must stay; the round must reveal without waiting.
4. **Quiz Board buzz.** Both buzz together 5 times. Exactly one buzz wins; no phone stays stuck.
5. **Bus Driver.** In the pyramid, both players lay a card on the same row together. Both cards stay.
6. **F*ck the Dealer.** Guess 20 cards; the 10–A rank buttons must not blank out.
7. **Lobby presence.** Turn on airplane mode for 5 s on the guest: the guest shows "Reconnecting…", the host keeps them Online. Repeat for 20 s: the host shows Offline after about 13 s, Online again within a few seconds after airplane mode goes off. Lock the guest phone for a minute and unlock it: the member list is current right away.
8. **Leave.** The guest taps leave: the host removes them immediately (Left room, not Offline).
9. **Top bar on iPhone.** With Safari Web Inspector attached (Develop → device → the WebView), open Kings Cup and ERS. In the Elements panel, `main.play-screen` must not have the `scrolls` class, and `.top-bar` must compute `position: relative`. On Party setup (a scrolling screen), `scrolls` must be present and the bar sticky. In the Layers panel, watch the top bar while playing: it must stay drawn.
10. **Small and large phones.** Repeat step 1 on an iPhone SE-sized screen and a Pro Max-sized screen. Nothing may scroll on the ERS game screen.
11. **Light and dark, German and English.** Repeat step 1 once with the phone in dark mode and German.
