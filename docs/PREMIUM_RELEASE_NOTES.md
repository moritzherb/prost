# prost! Premium: release notes (user-facing changes)

These are notes for the store "What's new" text and the support FAQ. They list changes that **existing players will notice**: things that were free and are now Premium, and how their saved content is kept. Written as of Phase 3 batch 7 (Phase 3 complete); it grows with each batch.

## Was free, now Premium (per the approved Premium specification)

| Game | What | What happens to existing players |
|---|---|---|
| Number Flip | Tournament, Survival, Daily challenge and Time attack | A saved Premium mode opens as Classic. Classic, the 1–9 and 1–12 boxes and Normal/Hard stay free. |
| Bus Driver | Diamond and Zigzag routes | The Classic route stays free. |
| Party | Making, editing and saving your own boards; sharing and loading boards by code | **Boards and drafts saved before the update stay free.** They can still be played, drafts can be finished (once each), and everything can be deleted. |
| Pub Quiz | Categories beyond General knowledge, Geography, History, Sports, Film & TV and Music & stars; the special question types (True or false, Estimate, Connections …); the Hard and Impossible levels | The free quiz keeps those six categories, classic open questions and Easy/Medium: a full quiz. A saved choice with Premium content plays its free part. |
| Party | The 12 special pawns (Golden King, Disco, Beer, Unicorn, Flamingo, Frog, Ghost, Dino, Cowboy, Pineapple, Pizza, Alien) | A saved special pawn is shown and played as a free classic pawn; the choice is kept and comes back with Premium. The classic pawns grow from 10 to 20 colours, so big groups still get a pawn each. |

## Pub Quiz: content that moves to Premium (read before release)

Existing players **will notice** this change: in today's app every category, question type and level of Pub Quiz is free.

| Stays free | Moves to Premium |
|---|---|
| Categories: General knowledge, Geography, History, Sports, Film & TV, Music & stars | Categories: Science, Food & drink, Gaming, Art & fashion, Mythology, Reality TV, Decades |
| Question type: classic open questions | Question types: True or false, Estimate, What came first, Two truths and a lie, Odd one out, Wordplay & logic, Badly explained, Connections |
| Levels: Easy, Medium | Levels: Hard, Impossible |
| Room quiz and one-phone quiz, 10/20/30 questions, the buzzers | New: questions of your own, quiz packs (Couples, Party & Pop Culture), advanced settings, Sudden Death/Speed/Wager/Survival, saved quizzes, quiz designs |

- **In the app:** the free quiz's setup says which categories, types and levels are free and that the rest is Premium; the locked ones show with a Premium badge. A saved pick that includes Premium content shows a notice and plays its free part (nothing is deleted; it comes back with Premium).
- **No grandfathering:** there is no per-player saved Pub Quiz content to keep (questions of your own are new and Premium), so nothing is grandfathered. Whether long-time players should keep the moved content for a while is a **product decision still open** (PREMIUM_OPEN_ISSUES.md #106); the code has no mechanism for it.
- **Suggested store text (EN):** "Pub Quiz: the free quiz keeps six categories with classic questions at Easy and Medium. All other categories, the special question types and the Hard and Impossible levels are now part of Premium, together with new quiz packs, your own questions and new modes."
- **Suggested store text (DE):** "Pub Quiz: Das kostenlose Quiz behält sechs Kategorien mit klassischen Fragen in Leicht und Mittel. Alle anderen Kategorien, die besonderen Fragetypen und die Stufen Schwer und Unmöglich gehören jetzt zu Premium, zusammen mit neuen Quiz-Paketen, eigenen Fragen und neuen Modi."

## Changed for everyone

- Settings: the "Card backs" row is now "Cards". It also holds the card reveals; the classic flip stays free.
- Horse Race: the bets screen now also shows the Premium race settings, modes and betting (locked for free players); the free track lengths (5 to 8 rows, a side card in every row) are unchanged.
- Speed: the host's lobby shows the Premium match settings (locked for free players); the classic duel and Rematch are unchanged.

## Always free

- Every game's base game.
- Deleting your own Party boards and drafts, from the ⋯ menu on each one.
- Achievements (when they ship).

## Technical notes for the release

- Once `supabase/migrations/20261202000000_party_premium.sql` is applied, app builds from before it can't load shared Party boards: they see "That didn't work". Release the new app version together with that migration.
- Party grandfathering is kept on the phone (`prost:party-legacy`). It is a compatibility aid, not a security boundary (owner decision 2026-12-01).
- Premium rules in room games (Fuck the Dealer, Palace, President, Arschloch, Trash, Egyptian Rat Screw, Color Clash, Spellbound, 4er, Pub Quiz, Speed) need every phone in the room on this version. If one phone has an older app, the game is played with the classic rules and the lobby says who needs to update.
