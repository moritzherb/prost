# prost! Premium: release notes (user-facing changes)

These are notes for the store "What's new" text and the support FAQ. They list changes that **existing players will notice**: things that were free and are now Premium, and how their saved content is kept. Written as of Phase 3 batch 6d; it grows with each batch.

## Was free, now Premium (per the approved Premium specification)

| Game | What | What happens to existing players |
|---|---|---|
| Number Flip | Tournament, Survival, Daily challenge and Time attack | A saved Premium mode opens as Classic. Classic, the 1–9 and 1–12 boxes and Normal/Hard stay free. |
| Bus Driver | Diamond and Zigzag routes | The Classic route stays free. |
| Party | Making, editing and saving your own boards; sharing and loading boards by code | **Boards and drafts saved before the update stay free.** They can still be played, drafts can be finished (once each), and everything can be deleted. |
| Pub Quiz | Categories beyond General knowledge, Geography, History, Sports, Film & TV and Music & stars; the special question types (True or false, Estimate, Connections …); the Hard and Impossible levels | The free quiz keeps those six categories, classic open questions and Easy/Medium: a full quiz. A saved choice with Premium content plays its free part. |
| Party | The 12 special pawns (Golden King, Disco, Beer, Unicorn, Flamingo, Frog, Ghost, Dino, Cowboy, Pineapple, Pizza, Alien) | A saved special pawn is shown and played as a free classic pawn; the choice is kept and comes back with Premium. The classic pawns grow from 10 to 20 colours, so big groups still get a pawn each. |

## Changed for everyone

- Settings: the "Card backs" row is now "Cards". It also holds the card reveals; the classic flip stays free.

## Always free

- Every game's base game.
- Deleting your own Party boards and drafts, from the ⋯ menu on each one.
- Achievements (when they ship).

## Technical notes for the release

- Once `supabase/migrations/20261202000000_party_premium.sql` is applied, app builds from before it can't load shared Party boards: they see "That didn't work". Release the new app version together with that migration.
- Party grandfathering is kept on the phone (`prost:party-legacy`). It is a compatibility aid, not a security boundary (owner decision 2026-12-01).
- Premium rules in room games (Fuck the Dealer, Palace, President, Arschloch) need every phone in the room on this version. If one phone has an older app, the game is played with the classic rules and the lobby says who needs to update.
