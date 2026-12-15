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

## Batch 3.8b: real games in the browser

Each run uses separate Chromium contexts as separate phones over the in-memory MQTT broker, this build on port 5190 (and a build of `main` on 5191 where an older app is needed). Every bot acts only through its own screen: it reads its cards from the page and taps what a player would tap. No game state is injected and no move is sent past the UI. Each phone records every sealed message it opens (the page's `crypto.subtle.decrypt` is wrapped), so the checks below look at exactly what each phone received. The scripts are `speed38.cjs`, `spitcompat38.cjs`, `spell38.cjs`, `trash38.cjs` and `ftd38.cjs` in the session scratchpad.

| Game | Phones | What was played | Reloads | What each phone received | Wire |
| --- | --- | --- | --- | --- | --- |
| Speed | host, guest | A whole game to "Ben wins": host 18 plays and 15 draws, guest 20 plays and 15 draws, both piles down from 20 to 3 and 1. Bots play only a card one above or below a middle card (Ace on King or 2). | guest after 6 plays, host after 14 | 101 game states opened by the guest, 100 with its own hand; the other hand, both draw piles and the side stacks blank in all of them | 185 sealed frames, 0 game messages in the clear |
| Spit | host, guest | A whole game to a winner: host 42 plays, guest 37, both 52-card piles down to 2 and 6 | both | 140 states, own hand in all 140, nothing else readable | 242 sealed, 0 in the clear |
| Spellbound | host, 2 guests | A whole quick match, 5 rounds to "Ana wins": 15 bids, 45 cards played, 15 tricks taken, 4 "Next round" taps. Trump came from the turned card every round, so choosing a trump by hand was not exercised. | Ben in round 3, host in round 4 | 230 states opened by the two guests; another player's hand only ever as placeholders (0 real cards) | 374 sealed, 0 in the clear |
| Trash | host, guest | 5 whole rounds (each "Next round" dealt the winner one card fewer), slots down to 8 and 7: 178 draws, 15 cards taken from the discard pile, 279 cards placed, 63 tossed, 7 Jacks swapped out. Stopped by the 6-minute limit before the game ended. | guest after 4 placements, host after 10 | 424 states; the stock and all 4,266 face-down cards blank, the owner's own included | 843 sealed, 0 in the clear |
| F*ck the Dealer | host (table), Ben (deck), Cy | A whole game until the deck ran out: 101 guesses entered on the deck phone, 38 "Next", 13 dealer changes with the deck taken over, final tally on the table (Cy 18, Ben 15, Ana 12 sips) | Ben after 8 guesses, host after 20 | Ben: 186 states, the card in play in 184 of them (the dealer peeks at it), never a card below it. Cy: 190 states, no card of the deck at all | 736 sealed, 0 in the clear |

Every run: no page errors.

### Spit's compatibility paths (15 of 15 checks)

- **A phone without Spit.** No released app seals messages but lacks Spit (both arrived before any release), so the run simulates one: Ben runs this build, but his outgoing hello has `rules-spit-1` removed before it is sealed. The host picked Spit. The host saw "Ben, Old need the newest prost for your own rules…", the deal fell back to classic Speed (no Spit flag, five-card hands, a Speed table on Ben's screen), and both phones then made real plays.
- **An older app in the room.** A build of `main` joined the same lobby. The host saw "Old need the newest prost to play this game…", the older app could not be picked, and after the deal no game message went to it. The older app itself sent two `sync` requests in the clear; the host drops them (the same path was checked with a forged move in 3.8a, run I).
- **This build under an older host.** A build of `main` hosted and dealt Speed; this build joined the old way (in the clear) and made a play. In such a room the older host's Speed sends both hands to both phones, as every release so far does. This build cannot change what an older host sends; the room is only private once the host has updated.

### What this does not cover

Real phones; the Supabase Realtime path (all runs use MQTT); slow or lossy networks; Trash to the end of a whole game.

## Batch 3.8c: the shared-answer games

### Findings

The three games share one state with every phone (`useShared`), and before this batch every phone got all of it:

| Game | What every phone got before | Exposed early |
| --- | --- | --- |
| Pub Quiz | `deck`, the numbers of the questions in the app's question list in the order they come, and `extra`, the group's own questions with their answers | Every question and answer of the quiz, before it was asked. No buzzer screen shows them, but they were in every buzzer's messages. |
| Quiz Board | All 25 clues with their answers | Every answer, and the whole text of the open clue while it was still being read out. On the player's screen the unread rest of the clue was in the page, invisible (it keeps the card's size), so a player could read ahead with the browser's tools. |
| Geography Bee | Every player's pin as soon as it was locked in, the coordinates of the city asked about, and the rounds still to come | Another player's pin before the reveal: a phone could copy the best pin. |

### Changes

Each game now gives `useShared` a per-phone view (`hide`), the same mechanism as Bus Driver. A guest's move is made on its view, and the host puts the hidden parts back from the real state (`restoreHidden`), so the game's own move checks run on the real state as before.

- Pub Quiz (`quizForBuzzer`): buzzers get the deck only as stand-ins of the same length and the group's own questions as nothing. The quizmaster's phone (the host) is the only one that knows the questions, as it was meant to be.
- Quiz Board (`boardForPlayer`): clues that are not open come masked; the open clue comes as far as it has been read out, the rest as stand-in letters of the same length, so the card keeps its size and the read-out works as before; its answer only while the quizmaster shows it (the player's screen shows it then and at no other time).
- Geography Bee (`geoFor`): while pins go in, a phone gets its own pin and only that the others have pinned (the count on screen stays right); the city asked about without its coordinates; rounds still to come as placeholders. At the reveal everything of the round shows, as on the screen.

Nothing a player sees on screen changed, and no rule changed.

### Tests

- `src/games/pub-quiz/private.test.ts`, `src/games/quiz-board/private.test.ts`, `src/games/geo-bee/private.test.ts`: what each phone gets (no question, answer, unread clue text, other pin or coming round in it), that the stored-state checks (`cleanBoard`, `cleanGeo`) still accept the views, and that a buzz or pin made on a view comes back on the host as the same move on the real state and passes the game's move check.
- Gate: web and mobile type checks, 187 test files with 1,360 tests, mobile 21 tests, both builds. Main bundle 679.45 kB (unchanged), store build 4,005.76 kB.
- Browser (`quiz38.cjs` in the session scratchpad, three phones, each game in its own room, 17 of 17 checks):

| Game | Played | Checked in what the guests opened |
| --- | --- | --- |
| Pub Quiz | 3 questions: Ben right on the first; on the second Cy wrong, then Ben right; Ben right on the third. Score 3 on Ben's phone | 26 quiz states: no deck number, none of the three questions or answers the host showed |
| Quiz Board | A clue opened while being read out; Ben buzzed, the quizmaster said Right, Ben's score 200; a second clue nobody knew, the quizmaster showed the answer | Ben's screen held only the read-out part of the clue; neither the whole clue nor its answer before the buzz; other clues masked; the second answer withheld until shown, then on Cy's screen |
| Geography Bee | One world round, three pins, reveal | Before Cy pinned: who had pinned, no place of their pins; later rounds unknown; at the reveal all three pins and points on Cy's phone and screen |

Not checked in the browser: a Geography Bee city round (the default is the world map); the hidden city coordinates are covered by the unit tests.

### Status

P3-PRIV for these three games: Implemented, awaiting simulator/device verification. The limit that remains is in `docs/ROOM_SECURITY.md`: the question lists ship with the app.
