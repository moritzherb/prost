# Phase 3, batch 3.7: private hands in room games

Branch `claude/phase3-games`, on top of batch 3.6 (3a1425b). Requirement P3-PRIV in `docs/REQUIREMENTS.md`, the finding in `docs/PHASE3_BATCH_3_5.md` and the Speed note in `docs/PHASE3_BATCH_3_6.md`. The approved instruction for this batch: move Speed, Spit, President, Arschloch, Color Clash, Vierer and Rat Screw to per-player views so that no phone is sent another player's private cards, check every room communication path, and prove it with tests.

## Summary

| Game | Before | After | Commit |
| --- | --- | --- | --- |
| President | every hand to every phone (`useShared`) | host holds the game, each phone gets its own hand and only counts of the others | 072711c |
| Arschloch (Fool) | every hand, the face-down circle and pile | own hand only; circle and pile cards blanked for everyone until revealed by the rules | b48799a |
| Color Clash | every hand and the deck | own hand only; deck and other hands as counts; a drawn card only to the player who drew it | b94063c |
| Vierer (4er) | every hand | own hand only | b54517b |
| Rat Screw (ERS) | every face-down pile | every pile blanked for every phone; slaps judged by the host against the middle the slapper saw | de36c88 |
| Speed and Spit | both hands and both piles in the match state | own hand only; both face-down piles and the stacks blanked | 16faaa7 |
| Spellbound | every hand (found in this batch) | own hand only | cf9974d |
| Trash | face-down slot cards and the stock (found in this batch) | face-down cards and the stock blanked for every phone, the owner's included | 287a846 |
| Fuck the Dealer | the whole deck order to every phone (found in this batch) | only the deck phone and the table phone get the card in play; the rest of the deck is a count for everyone | 6f65bf9 |
| All room messages | plain JSON on the relay (public MQTT brokers or Supabase Realtime) | sealed per phone with AES-GCM; seats bound to a device key | c3d8c08, 05f823e |

Status of P3-PRIV after this batch: Implemented, awaiting simulator/device verification. The ten games above and Bus Driver (3.7b, below) are done and tested in a browser and by unit tests.

No game rules, Premium gates, XP values or monetization changed. No database migration was written or applied. Nothing was deployed, built with EAS or submitted.

## Why the game change alone was not enough

A per-player view stops a phone from being sent other hands. It does not stop anyone else from reading the messages. Rooms run over a relay: in production Supabase Realtime, otherwise public MQTT brokers. Every message is published to a topic that anyone who knows the room code can subscribe to, and a phone's member id is visible in the lobby. So before this batch, even a correct per-player view was readable by any other device in the room (or outside it) that subscribed to the topic, and a device could claim another player's member id and be sent that player's view.

Two things were added for that:

1. Each phone's messages are encrypted for that phone alone (`src/net/seal.ts`).
2. A seat is bound to the device key that first proved it, so copying a member id gets nothing.

## The sealed channel

`src/net/seal.ts`, tested in `src/net/seal.test.ts`.

- Every device makes one ECDH P-256 key pair with WebCrypto and keeps it in localStorage (`prost:room-key`). The private key never leaves the device. The public key is sent as raw base64url (87 characters).
- Host and guest derive a shared secret (ECDH), then an AES-GCM-256 key with HKDF-SHA256 (`info = prost-room-seal-v1`).
- Every message after the handshake is `{ t: 'sealed', x }`, AES-GCM with a random 96-bit IV. The additional data binds it to its direction (`to-guest` or `to-host`), the room code and the guest's member id, so a message cannot be replayed to another phone, another room, or back the other way.
- Messages on one link are encrypted and decrypted in order (`inOrder`), so sealing never reorders game messages.
- The store app runs the web app in a WebView with an https base URL, which is a secure context, so WebCrypto is available there too. A device without WebCrypto (`myKeyPair` returns null) joins as an old app would (see below).

### Handshake (`src/net/RoomProvider.tsx`)

1. The guest connects and sends a plain `hello` with its profile and public key.
2. The host checks the key with `admit` against what this member id is bound to:
   - `prove`: a valid key that matches the binding, or no binding yet. The host derives the pair key, keeps it as a claim on this connection and answers with a plain `lobby` that carries the host's public key.
   - `legacy`: no key, and this id has never used one. An app from before this batch: plain messages as before, but its `sealed-1` capability is removed so no game seats it.
   - `reject`: the id is bound to another key, or was bound and now offers none, or the key is malformed. Nothing is sent back.
3. The guest pins the host key, derives the same pair key and sends its `hello` again, sealed. That proves it holds the private key.
4. The first valid sealed message on a claimed connection makes it a link: the host checks the binding again, binds the member id to this key and welcomes the phone. From then on everything on that link, both ways, is sealed, and plain messages on it are dropped.
5. The guest shows the room as open once it sees itself in the members of a sealed lobby.

Bindings are kept for the life of the room: the host keeps `{ code, guests, host }` in sessionStorage (`prost:room-keys`), the guest keeps the host key it pinned. Leaving the room clears both.

### Every path checked

| Path | What goes over it now |
| --- | --- |
| Initial snapshot (a phone joining a game in progress) | the host sends that phone's own view, sealed for it |
| Realtime updates | one sealed view per phone; each built by the game's `mask` for that phone |
| Guest moves | sealed `act` with a move for the guest's own seat; the host makes it with the game's own checks or drops it |
| Resend until acknowledged | the same sealed act, resent every 2.5 s until the host's ack; a duplicate is dropped by its move number |
| Sync requests and lobby resyncs | sealed; the answer is the asking phone's own view |
| Reconnect of a guest (new connection, same device) | new handshake; the same key matches the binding, so it gets its seat back |
| Guest reload | the device key is in localStorage, the pinned host key in sessionStorage: same as a reconnect; the host key must match the pinned one |
| Host reload | the game state comes back from localStorage (`<game>:hosted`, in `GAME_STORES`), the bindings from sessionStorage, so a copied member id still cannot take a seat after the host reloads |
| Fallback to an old app (no key) | plain messages, as before; such a phone is never seated in these games (`canSeal`), shows as offline in the picker, and the setup screen names it with the "need the newest prost" note (`OldApps`) |
| Guest before the host's key is known | nothing but the first hello is sent in the clear (05f823e; found in the browser run, see below) |
| MQTT brokers and Supabase Realtime | both carry the same envelopes; neither sees a game message in the clear |
| Saved state on the host | the host phone saves the full game for reload, as before; guests save nothing of the game |

### The game side (`src/net/table.ts`)

`TableGame { initial, move(s, m, from), mask(s, id) }` on top of the existing `useHosted` hook. The host holds the state. `move` is only ever made for the phone's own seat (`from` is the sealed link's member id, not a field the phone sends). `mask` blanks every card that phone may not see. A `{ k: 'host', f }` action is only taken on the host's own phone; from a guest it is dropped, so a guest cannot replace the state. Any move that throws or doesn't fit is dropped.

## Tests

Unit tests (all ran and passed):

- `src/net/seal.test.ts` (9): round trip; nothing of the content readable in the sealed bytes; a third key pair cannot open it; a message is bound to its direction, room and guest; a changed byte is refused; key shape; the `admit` rules; ordered sealing.
- `private.test.ts` in president (5), arschloch (3), color-clash (3), vierer (2), rat-screw (5), speed (5), fantasy (4), trash (3), fuck-the-dealer (2). Each checks, for every seat and for a watcher, that the view sent to that phone has its own cards and no other hidden card anywhere in the serialized view (by JSON search, not only by the visible fields), and that a phone can move only for its own seat, cannot play a card it doesn't hold, cannot send a host change, and that malformed moves are dropped.
- ERS also checks that a slap judged against an old middle is dropped when the verdict changed, and a wrong slap is never turned into a right one.

Browser run (Chromium, headless, 2 or 4 browser contexts per game on a production build, public MQTT broker), all seven requested games: each played with random taps for 30 rounds, every relay frame recorded. For every game:

| Game | Phones | Frames | Sealed | Plain game messages | Frames with readable cards | Spy got cards | Real player kept seat |
| --- | --- | --- | --- | --- | --- | --- | --- |
| President | 4 | 656 | 574 | 0 | 0 | 0 | yes |
| Arschloch | 4 | 117 | 90 | 0 | 0 | 0 | yes |
| Color Clash | 4 | 286 | 256 | 0 | 0 | 0 | yes |
| Vierer | 4 | 670 | 568 | 0 | 0 | 0 | yes |
| Rat Screw | 4 | 573 | 554 | 0 | 0 | 0 | yes |
| Speed | 2 | 103 | 86 | 0 | 0 | 0 | yes |
| Spit | 2 | 182 | 165 | 0 | 0 | 0 | yes |

"Spy": a fifth browser that copies a real player's member id (but not the key) and joins mid-game. It was shown no cards and stayed on the waiting screen, and the real player kept playing. The plain frames left are hellos and lobbies (member names, avatars, public keys). The host's saved state advanced in every game except Speed, where the random taps only drew cards (an allowed move, then over the hand limit) and never played one; Speed play is covered by the unit tests and the 3.6 run. The run's page errors were all `setPointerCapture` failures caused by the test's own synthetic `pointerdown` events, not by the app.

The first run found that a guest sent one `sync` in the clear while it was still waiting for the host's key. Fixed in 05f823e: before the host's key is known, a guest sends nothing but the first hello in the clear, unless the host has answered without a key (an old host app).

Spellbound, Trash and Fuck the Dealer were found in an audit during this batch and converted after the browser run; they are covered by unit tests only. A browser run for them is still to do.

Not tested: iOS simulator, Android emulator, physical devices.

## Gate

All ran on the final commit of this batch and passed:

| Check | Result |
| --- | --- |
| `npx tsc -b` | clean |
| `cd mobile && npx tsc --noEmit -p .` | clean |
| `npx vitest run` | 183 files, 1,328 tests passed (3.6: 173 files, 1,286) |
| `npm run test:mobile` | 7 files, 21 tests passed |
| `npm run build` | main chunk 673.67 kB (3.6: 669.08 kB; +4.6 kB for the sealed channel, which every room needs) |
| `npm run build:app` | `mobile/web/index.html` 3,995.16 kB (3.6: 3,984.29 kB) |

## Residual risks

- The host phone holds the whole game (it deals). A player who is the host could read everything on their own phone with developer tools. This is the same trust as a human dealer and is the design of `useHosted`.
- Key exchange is trust on first use over a channel anyone with the room code can write to. Someone subscribed to the room topic at the moment a brand-new player joins could answer first with their own key and take that player's seat before the game starts. They would only get what that seat would get (that player's own hand), and the real player would see they cannot join. An established seat cannot be taken.
- A plain lobby can be forged by anyone on the topic before a guest has the host's key: at most a wrong member list for a moment (the real host's keyed lobby replaces it).
- Old apps in the room still get plain messages. They are never dealt a hand in these games, so no hand goes to them, but lobby messages and forged `leave` messages on their links remain possible (denial of service only).
- A player can always photograph or read out their own hand. This is about what the app sends, not about the people at the table.

## Batch 3.7b: Bus Driver

Bus Driver (`src/games/bus-driver/BusDriverOnline.tsx`) keeps its shared-state design (`useShared 'bd'`), because part 1 and the pyramid's card turning run on the host and the ride runs on the driver's phone. What changed is what each phone is sent:

- `useShared` (`src/net/shared.ts`) takes an optional `hide(state, phoneId)`. The host sends each phone its hidden view. A guest's new state is made on that view, so before the host checks it, `restoreHidden` puts the hidden parts back from the real state the guest started from, but only the parts the guest sent back exactly as it was sent them. A guest that changes a hidden card keeps its change, and the game's own check (`guestMove`) then refuses the move. Games that pass no `hide` work as before.
- `hideBus` (`online-logic.ts`) blanks part 1's deck, every pyramid card not turned yet, and, for everyone but the driver, the ride's deck and the board cards still face down.
- The driver's phone still deals the driver's own ride and is sent it in full, as before (the host checks every answer against those cards, `rideMove`). That is the same trust as a player shuffling the deck for their own ride on one phone.

Tests: `src/games/bus-driver/private.test.ts` (6): nothing hidden in what a guest is sent; a card laid on the hidden view is taken on the real state with the hidden cards intact; a guest that rewrites a hidden pyramid card or part 1's deck gets nothing; the ride's deck goes only to the driver; a board ride shows watchers only the turned cards; `restoreHidden` puts back only what came back unchanged.

Browser run (3 browser contexts, production build, in-memory broker): the host played part 1 and turned all 15 pyramid cards; the two guests laid 3 cards each from their own phones (the host's saved state shows them); a guest became the driver in one run and the host in another, and the driver's answers reached the host's saved ride. 265 frames, 244 sealed, 0 game messages in the clear, no page errors.

Gate after 3.7b (all ran and passed): `npx tsc -b` and the mobile typecheck clean; `npx vitest run` 184 files, 1,334 tests; `npm run test:mobile` 21 tests; `npm run build` main chunk 674.18 kB; `npm run build:app` 3,996.20 kB.

## Other room games

- Palace and Hose Runter were checked: they already send per-phone views (`viewFor`), now sealed. Palace sends face-down cards as booleans only; Hose Runter sends only the viewer's hand and the open middle.
- Pub Quiz, Quiz Board and Geo Bee keep their answers in the shared state. That is not hidden card information, so it is outside P3-PRIV, but a guest could read the answers from the network. Noted for the product owner; not changed.
