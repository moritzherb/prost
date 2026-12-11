# Jeopardy, Geography Bee, Spin the Bottle and Shot-o-Clock: audit and plan

Written before the work started (Phase 0). What was built is described in `NEW_GAMES.md`; two things changed on the way. "Jeopardy" shipped as Quiz Board, because the name is a trademark. Guests don't send intents: they propose the next state, and the host accepts it only if it is built on the current version and is the one move that guest may make (`guestMove`), which gives the same first-move-wins result with the existing room code.

## What the code has today (audit)

- **Games** live in `src/games/<id>/`, each exporting a `GameDefinition` (`src/games/types.ts`) that `src/games/registry.ts` lists. A game has a one-phone screen (`component`, rendered by `src/screens/Play.tsx`), a room screen (`online`, rendered on every phone by `src/screens/OnlinePlay.tsx`), or both.
- **Rooms** (`src/net/RoomProvider.tsx`): one host phone holds the truth, guests talk only to the host. Transport is Supabase Realtime or public MQTT (`relay.ts`). Messages carry a game key (`g`) so several listeners share one channel.
- **Shared game state** (`src/net/shared.ts`, `useShared`): the host keeps `{ s, v }`, saves it per room code (a reloaded host carries on), and sends it to every guest whenever it changes. Guests resync on reconnect, on becoming visible, and every 5 s (`sync.ts`). A guest may propose a whole new state built on version `v`; the host takes it only if nothing happened in between and, optionally, a `guestMove` check passes.
- **Game Night** (`src/hub/GameNightsView.tsx`, `gameNights.ts`) is a plan kept on one phone: games in an order, and the night being played (`game-night-active`). It is not a shared session: the room is what several phones share.
- **Timers** are per game, mostly `setInterval` ticks in effects (Beat the Deck, Mega Tic-Tac-Toe, Pub Quiz Speed mode, Speed's 3-2-1, Horse Race's auto mode, Bus Driver's auto-next) or a `Date.now()` deadline (Number Flip time attack). There is no shared timer service and no pause concept.
- **Sound** (`src/lib/fx.ts`) is synthesised with Web Audio (no files), respects the Sounds setting, and is woken by the first tap (`wakeAudio`).
- **Overlays**: `Sheet`, `Alert`, portals on `document.body` (Pub Quiz's verdict flash).
- **Lifecycle**: `visibilitychange` resyncs; the room saves itself in `sessionStorage` so a reloaded tab rejoins; the store app is a WebView (`mobile/`).
- **Maps and geography**: no map library, no geographic data.
- **Localisation**: `t()`/`tx()` with English source strings and a German table; a test fails for any string without German.

## Decisions

### Shot-o-Clock: one state machine, run on one phone per scope

- A pure state machine (`src/shot/logic.ts`, tested) with states *off*, *waiting* (a due time is set), *event active* (an event id and a colour), and transitions `enable`, `disable`, `tick`, `close(again | stop)`, `rescope`. Every transition is idempotent: a tick with nothing due changes nothing; a close for an event that isn't the current one changes nothing.
- **Scope.** Locally, the scope is either the app setting (`app`) or the Game Night being played (`night:<id>:<start time>`). When the scope changes, the schedule starts over and any event from the old scope is dropped, so a timer from an earlier night can't fire in a new one.
- **Rooms.** The host phone runs the machine (its own setting or night decides whether it's on) and shares the state with the room through `useShared` under its own key. Guests take no moves (`guestMove` refuses everything); they only show what the host's state says. A guest's own local Shot-o-Clock is suspended while it is in a room, so local and shared timers never both run.
- **Deadline, not a running timer.** The state holds an absolute due time. Each phone checks it on a short interval, when it comes back to the foreground, and on load, so an event that came due while the phone was locked shows as soon as it's back. In a room only the host checks (guests follow the host's state), so a host phone that's locked holds the event until it's back: documented, not hidden.
- **Pause.** `src/lib/hold.ts` is a tiny app-wide store: held while an event shows (or a guest waits for the host to carry on). The overlay covers the screen and the screen underneath is made `inert`, so no move can be made. Games whose clocks or auto-steps run on their own read `useHeld()` and stop while held. Nothing is reset or replayed: the game's state is simply not touched.
- **Ring.** Synthesised with Web Audio (an original bell, no asset licence), played once per event id per phone (the last rung id is stored, so a reload or a repeated message doesn't ring again). Respects the Sounds setting.
- **Sideways presentation.** On a phone held upright the event is drawn rotated 90°, so the word runs along the long side; the X sits at the top left of that sideways frame. Nothing locks the app's orientation. On a screen that is already landscape it isn't rotated.

### Games

- **Host-authoritative moves.** In Jeopardy, Spin the Bottle and Geography Bee guests never write the shared state. They send intents (`buzz`, `pick`, `spin`, `guess`) as game messages; the host applies them to its current state with the same pure functions the tests cover. The first intent to reach the host wins, and a repeated or late intent is a no-op because the functions check the phase and who already acted.
- **Jeopardy** reveals a clue in chunks on the host (characters shown is part of the state), and every phone animates the newest chunk letter by letter, so the reveal stays in step and survives a reload.
- **Geography Bee** draws its own maps from Natural Earth data (public domain, no API key, works offline) with an equirectangular projection that is inverted exactly to get the guess's latitude and longitude. Distances are great-circle (haversine). A country guess inside the country counts as 0 km.
- **Spin the Bottle** picks the player first (`crypto.getRandomValues`) and then animates the bottle to them.

## Order of work

1. Shot-o-Clock core: logic + tests, hold store, overlay, local controller, room controller, Settings, game clocks.
2. Spin the Bottle (one phone and room).
3. Jeopardy (one phone and room).
4. Geography Bee (data script, maps, one phone and room).
5. Game Night: the Shot-o-Clock switch on a plan, ending a night ends its Shot-o-Clock; the new games in the planner.
6. Browser runs (two independent browser contexts for rooms), gate, docs.
