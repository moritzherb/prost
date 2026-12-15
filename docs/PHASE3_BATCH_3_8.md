# Phase 3, batch 3.8: P3-PRIV hardening and verification

Branch `claude/phase3-games`, on top of batch 3.7b (3533f70). The approved instruction: close the remaining gaps in the room key exchange, check how older apps can join, run real gameplay in separate browsers for Spellbound, Trash, Fuck the Dealer, Speed and Spit, and check whether Pub Quiz, Quiz Board or Geo Bee expose answers early. The security model as a whole is in `docs/ROOM_SECURITY.md`.

## Batch 3.8a: the handshake

### What was wrong after 3.7

| Finding | Effect |
| --- | --- |
| The first hello carried the whole profile, member id included, in the clear, and the host answered with the member list in the clear. | Anyone on the rooms server learned every member id, name and photo, and could try to claim an id before its phone proved it. |
| A guest trusted the first key that answered as the host. | Anyone on the rooms server could answer first. The relay hands messages on by number and drops repeats, so an attacker could also use the host's numbers first and make the real answer disappear: a "two keys answered" check alone would not see it. |
| A guest that got no answer with a key went on in the clear. | Blocking the host's answers pushed new phones into the clear. |
| A hello could carry the host's own member id. | The host's entry in the member list was replaced by that phone. |
| Older apps could send game messages in the clear into any game, and got every game's messages in the clear. | No hidden cards were in them for the 3.7 games (those don't seat older apps), but 3.5/3.6 hand games, Palace, Pants Down, Bus Driver and the quiz games still seated older apps. |
| Profiles from guests were taken as sent. | Oversized names or odd fields reached every phone. |

### What changed

- **Keys first, profile sealed.** A guest's first message is `{t: 'hi', key}`; the host answers `{t: 'key', key}`; the profile goes in the first sealed message. Sealed messages are bound to the guest's public key instead of its member id (`sealContext`).
- **The host's fingerprint in the link and QR code.** `joinLink(code, fp)` adds `.FINGERPRINT` to the code (`fingerprint()` in `seal.ts`, 80 bits of SHA-256). The guest then takes only that key. Older apps read only the code.
- **The room's claim names the host's key.** `Peer.setClaimKey` puts the host's key in its claim (MQTT retained message, Supabase Presence); the host puts the claim back when anyone replaces it and warns ("Another phone claims this room"). A guest without a fingerprint takes only the key the claim names, waits 1.2 seconds, checks again, and stays out when two keys show (`hostKeyVerdict` in `seal.ts`). Realtime now passes on every claim on the channel, not only the newest, so a second claim is seen.
- **Safety code** on the host's and the guest's room screens (12 characters), with "Checked" when the guest came with the host's link.
- **No fallback to the clear** once a fingerprint, a key from before, an answer with a key or a claim with a key says the host seals.
- **Seats** (`seatVerdict` in `seal.ts`): never the host's own id; a seat stays with the key that proved it; an older app's seat moves to the first key that proves it; removing a member frees the seat.
- **Lock the room** switch for the host: no new member ids, members can come back (`bye` reason `locked`).
- **Strict shapes**: `cleanToHost` and `cleanProfile` in `protocol.ts` drop anything that isn't a known message with known fields.
- **Older apps and private games**: `sealedOnly(game)` (every room game except 5000 and Cross Out). The host sends an older app's link no message of such a game and takes none from it. The hand games (King's Corner, Elevens, 21, Gin, Six Stack, Spoons, Kemp's, through `hands/Table.tsx`), Palace, Pants Down, Bus Driver, Pub Quiz, Quiz Board and Geo Bee now seat only phones that seal and show the existing "need the newest prost" notice for the others, as the 3.7 games already did.

### Tests

Unit tests (`src/net/seal.test.ts`, `src/net/protocol.test.ts`): fingerprints and safety codes, link fingerprint parsing, every `hostKeyVerdict` case (link, key from before, claim with one key, two claims, a keyless claim next to a keyed one, no claim, a late key), every `seatVerdict` case (host id, taken seat, older app's seat, locked room), `admit` for older apps' seats, message and profile cleaning, `sealedOnly`.

Browser run (`hs38.cjs` in the session scratchpad; each Chromium context is one phone, over an in-memory MQTT broker; the attacker sits in the broker and can read and publish anything). This build on port 5190, a build of `main` (an app from before 3.7) on 5191. Result: 30 of 30 checks passed.

| Run | What happened |
| --- | --- |
| Host | Shows its safety code; its claim on the broker names its key. |
| A: join with the link | In the room, pinned the host's real key, screen says "Checked". |
| B: typed code | In the room, pinned the real key, screen asks to compare the safety code, and it matches the host's. No `hello` or member list crossed the broker in the clear. |
| C: typed code, fake host | The attacker answered every `hi` with its own key and used the host's first three message numbers so the host's answers were dropped. The guest ignored the fake key, did not fall back to the clear, and joined the real host when the host's next answer arrived. |
| D: link, fake host | Same attacker; joined the real host only. |
| E: fake claim | The attacker replaced the room's claim with one naming its key. The host warned and put its claim back. While the attacker kept replacing it every 250 ms, a typed-code guest stayed out with "Two phones answered…"; a guest with the link still joined the real host. |
| F: seat theft | A phone with Ben's member id but its own key was kept out; the host saw "Another phone tried to take Ben's seat"; Ben stayed in. |
| G: lock | A new phone got "The host locked the room…"; Ben reloaded and came back in. |
| H: host reload | All three guests back in; same host key on host and guests. |
| I: older app in this room | Joined the lobby. When the host opened King's Corner the host showed "Old need the newest prost…", the older app was not among the players to pick, and no game message went to its link after the game started. |
| J: this app, older host | Joined the older host's room the old way, in the clear, after the unanswered `hi` messages. |
| Page errors | None. |

Not tested here: real phones, Supabase Realtime (the browser runs use the MQTT path; the claim code for Realtime is covered only by reading and by the type checker).

### Status

P3-PRIV stays "Implemented, awaiting simulator/device verification". The handshake is stronger, not authenticated end to end: a typed-code join still depends on the rooms server, and the host still sees everything (`docs/ROOM_SECURITY.md`).
