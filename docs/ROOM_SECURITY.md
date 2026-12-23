# Room security model

How rooms keep private game information on the right phone, who has to be trusted for that, and where it stops. Code: `src/net/seal.ts`, `src/net/protocol.ts`, `src/net/RoomProvider.tsx`, `src/net/relay.ts`, `src/net/realtime.ts`. Introduced in batch 3.7, hardened in batch 3.8a (`docs/PHASE3_BATCH_3_8.md`).

Passing encryption tests does not make rooms fully secure. The limits below are real and stay until the design changes (for example a server that deals the cards).

## Who has to be trusted

The host phone is the dealer. In every room game it holds the whole game: every hand, the deck order, the quiz answers. Guests get only what they may see, but a host running a modified app can read and change everything. Nothing in the current design prevents that; it would need a dealer on a server.

The rooms server only carries messages. Production uses Supabase Realtime; without it the app uses public MQTT brokers. Both let anyone who has the app's public key or the broker address listen and publish, so this document treats "someone on the rooms server" as an attacker who can see every message, send anything, and make messages arrive late, twice or not at all.

After the handshake such an attacker cannot read or forge game messages. It can still see:

- the room code, which phones connect when, message sizes and timing;
- the host's member id and public key (in the room's claim), every guest's public key (in its first message);
- everything an older app sends or receives (see below).

## The handshake (capability `sealed-1`)

1. Guest to host, in the clear: `{t: 'hi', key}`, the guest's public key and nothing else.
2. Host to guest, in the clear: `{t: 'key', key}`, the host's public key.
3. Both derive an AES-GCM-256 key (ECDH P-256, then HKDF-SHA256). Every later message is sealed, bound to its direction, the room code and the guest's public key, so it can't be replayed the other way, into another room or to another guest.
4. Guest to host, sealed: `hello` with the profile (member id, name, avatar, colour, photo, capabilities). The host checks the seat: never the host's own id; an id that another key already proved is refused (the host sees "Another phone tried to take Ben's seat"); in a locked room no new id gets in. Then it binds the id to that key.
5. Host to guest, sealed: the member list and the game.

Nothing that names a member travels in the clear before step 4. The host drops any message that doesn't have a known shape (`cleanToHost`, `cleanProfile`: known fields only, sane sizes, a small `data:image/` photo or none).

## How a guest knows it reached the host

There are three cases, from strongest to weakest.

**Joined with the host's QR code or link.** The link carries the host key's fingerprint: `#/join/CODE.FINGERPRINT`, 16 characters, 80 bits of SHA-256 over the public key. The guest takes only a key with that fingerprint and ignores every other answer. This holds against everyone, the rooms server included, as long as the link really came from the host's screen (scanned at the table, or sent over a messenger the attacker doesn't control). The guest's room screen says "Checked: you joined with the host's QR code or link." An older app opening such a link reads the code alone and joins as before.

**Typed the room code.** There is nothing from the host's screen to compare with, so the guest relies on the room's claim on the rooms server. The host puts its public key in the claim (an MQTT retained message, or Supabase Presence), renews it every 20 seconds, and puts it back the moment anyone else replaces it. The guest:

- takes only the key the claim names: someone answering in the host's place gets nowhere, even if it also makes the host's own answer get lost (on a public broker it can, by using the relay's message numbers first; the browser run below does exactly that);
- waits 1.2 seconds, looks at the claim again, and stays out if two keys show up ("Two phones answered as the host of room ABCD, so this phone stayed out");
- never falls back to the older clear-text join once a claim names a key, so blocking the host's answers can't push it into the clear.

This is trust on first use backed by the rooms server. It is not authenticated identity: whoever controls what the rooms server delivers to this one phone (its operator, or someone in the middle of that phone's connection to it) can show it a fake claim and a fake key. The guest's room screen says "Compare it with the host's screen. If it is different, leave the room."

**The safety code.** Both room screens show the first 12 characters of the fingerprint, in groups of four. If the guest's code differs from the host's, the guest is talking to someone else. The host's screen also warns when another phone puts up a claim for its room.

Keys are kept for a reload: the guest keeps the host's key for this room, the host keeps which key each member proved and whether the room is locked (both in `sessionStorage`, cleared when leaving). Each phone's own key pair stays in `localStorage`, out of the account sync and out of backups.

## Who can join

The room code is the invitation. It has 4 characters from 32 (about a million codes), and public brokers let anyone list the rooms that exist, so anyone can join an open room as a new member. The host sees every member, can remove anyone, and can lock the room: then no new phone gets in, and the members who were in can still come back.

A seat that a key proved can't be taken by another key or by an older app pretending to have none. A phone that lost its own key (cleared storage, reinstall) can't take its old seat back either: the host removes the old seat, then the phone joins as a new member.

## Older apps

Apps from before `sealed-1` still join, the old way:

- They send their profile in the clear and get the member list in the clear (names, avatars, photos, member ids).
- Their seat is bound to no key. Anyone who knows that member id can take that seat in the clear. When the app is updated, the seat moves to the first key that proves it.
- In every room game except 5000 and Cross Out (the two that show every phone the same, open state), the host sends nothing of the game to an older app and takes no game message from it. Those games don't seat older apps; the host sees "Old need the newest prost to play this game."
- Room-wide extras with nothing private in them (the Shot-o-Clock state) still reach older apps in the lobby and in 5000 and Cross Out.
- This app joining an older host: after four unanswered `hi` messages (about 6 seconds) it joins the old way, in the clear, but only when nothing says the host seals (no fingerprint, no key from before, no answer with a key, no claim naming a key). The whole room then runs as before this release: an older host's card games send every hand to every phone. Nothing on this app's side can change what an older host sends.

## What each phone sees

| Phone | Sees |
| --- | --- |
| Host | Everything in every game (it deals). |
| Guest | Its own hand, the open table, how many cards the others hold, results. In Bus Driver not the deck, not the unturned pyramid cards, and on the ride not the face-down cards unless it is the driver. |
| Table phone (Fuck the Dealer's deck phone, Palace and Pants Down with a table phone) | The cards that lie open on the table for everyone; in Fuck the Dealer the deck phone and the table phone see the top card, nobody else does. |
| Pub Quiz buzzer | Sides, scores, who buzzed, the verdicts. No question and no answer at any time (only the quizmaster's phone, the host, reads them out). |
| Quiz Board player | The board's categories and values, scores, the open clue only as far as it has been read out, its answer only once the quizmaster shows it. Clues not open: nothing. |
| Geography Bee player | The question of the round being played. While pins go in: its own pin, and only that the others have pinned. The place itself, everyone's pins and the points at the reveal. Rounds still to come: nothing. |
| Someone on the rooms server | Nothing of a sealed game; the metadata listed above. |

## Room sessions

The phones tell each other the id of the room's session on the server and one random code per seat (`session-1`, `src/progress/roomSession.ts`). Both are useless outside that session. Account ids are never sent: knowing one would help to attack purchases (`docs/PREMIUM_BILLING_SETUP.md`). These messages are sealed like the game's own and go only to phones whose app knows them.

## When the host goes away

- **Host reloads** (phones do that in the background): the room reopens with the same code, game, member keys and lock, and the same key pair. Guests reconnect within seconds, check that it is the same key, and the game continues from the host's saved state. Tested in the browser (run H below).
- **Host app is closed or killed**: the room is gone (the tab's session storage goes with it). Guests keep trying for up to 10 minutes while their screen is on, then say the connection was lost. Nobody else holds the hidden cards, so nobody can carry on the game.
- **Host's key changes** (its storage was cleared): guests who had its old key won't take the new one; they leave and join again.
- **Guest reloads**: same key pair, same pinned host key, back in its seat. Tested (run G).

## Known limits

- The host is trusted with everything.
- Typed-code joins depend on the rooms server for the host's identity (see above). Joining with the QR code or link does not.
- Metadata is visible to the rooms server.
- Denial of service is possible for anyone on the rooms server: ending connections (also with a guest's recorded messages, which open again because the two keys stay the same), making messages get lost, or flooding the claim so that typed-code guests refuse to join. A recorded move is not played again: the host remembers each phone's last one, also over a reload (Cross Out, Pants Down and Palace only until the host reloads). Fixing that needs authenticated channels on the server side.
- Older apps play in the clear and their seats are unauthenticated.
- Quiz content ships inside the app. Pub Quiz's question list, Quiz Board's clues and Geography Bee's places are part of every install, so someone who reads the app's code knows every possible question and answer. What the room keeps back is which question is asked now and what comes next (Pub Quiz, Quiz Board), and the other players' pins (Geography Bee). A Geography Bee question names its place, and the app's map data has that place, so a player who looks it up outside the game can find it: the room can't stop that.
- The safety code shows 60 bits of the fingerprint, the link carries 80. Faking a key with the same fingerprint means a second preimage on SHA-256 for that many bits, which is not practical.
- All of this is tested in browsers and unit tests only. It still needs a run on real phones.
