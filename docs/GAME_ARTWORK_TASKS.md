# Game artwork tasks

Every game's icon is drawn in `src/components/GameArt.tsx` in one flat style: a white shape with parts cut out, so the tile colour shows through, on a soft shadow (the `Flat` helper). A game without a drawing shows its emoji instead. The emoji is a placeholder, not the final artwork.

## Drawn in Phase 3

| Game | Drawing |
| --- | --- |
| War | two crossed swords |
| Pairs | two cards with the same heart |
| Sevens Out | two dice showing 3 and 4 |
| Ready Steady Go | a die showing 6 |
| Double Trouble | the 6 × 6 board with three squares written on |
| Luck of the Irish | a coin with a three-leaf clover |
| 20 Words or Less | a speech bubble with three lines of words |
| Reverse Charades | a figure acting it out, arms up |
| Pizza Box | the lid with two rule circles and the coin |
| King's Corner | a crown with a gem in its band |
| Elevens | a card with an 11 |
| 21 | two fanned cards, a diamond on the front one |
| Gin | a cocktail glass with an olive |

These were checked by rendering them on their tile colours in Chromium. They have not been reviewed by a designer.

## Still on emoji

None: every game in the registry has a drawing (checked against `ART` in `GameArt.tsx`).

Games still to come in Phase 3 (Spoons, Kemp's, Six Stack) get their drawing in the batch that builds them, or are listed here as an open task.

Rules for a new drawing: one shape on a 64 × 64 sheet, parts cut out rather than a second colour, no text, no trademarked symbols or other games' artwork, readable at 40 px.
