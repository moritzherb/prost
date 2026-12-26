# Game artwork tasks

Every game's icon is drawn in `src/components/GameArt.tsx` in one flat style: a white shape with parts cut out, so the tile colour shows through, on a soft shadow (the `Flat` helper). Marks that have a colour in the game (hearts, pepperoni) are drawn over it in that colour. A game without a drawing shows its emoji instead. The emoji is a placeholder, not the final artwork.

## Drawn in Phase 3

| Game | Drawing |
| --- | --- |
| War | a shield with a short sword on it |
| Pairs | two cards with the same red heart |
| Sevens Out | two dice showing 3 and 4 |
| Ready Steady Go | a die showing 6 |
| Rows (`double-trouble`) | the 6 × 6 board with three squares written on, each in a colour of its own |
| Luck (`luck-of-the-irish`) | a four-leaf clover in one piece |
| 20 Words or Less | a speech bubble with three lines of words |
| Pantomime (`reverse-charades`) | three question marks |
| Pizza Box | one slice of pizza with red pepperoni, the crust set off from edge to edge |
| King's Corner | a crown with a gem in its band |
| Elevens | a card with an 11 in the icons' font in its middle |
| 21 | two fanned cards, a diamond on the front one |
| Gin | a cocktail glass with an olive |
| Six Stack | six small cards in two rows |
| Spoons | a spoon |
| Kemp's | two eyes, one open and one winking |

These were checked by rendering them on their tile colours in Chromium. They have not been reviewed by a designer.

## Still on emoji

None: every game in the registry has a drawing (checked against `ART` in `GameArt.tsx`).

Spit is a mode of Speed and uses Speed's drawing.

Rules for a new drawing: one shape on a 64 × 64 sheet, parts cut out rather than a second colour, no text, no trademarked symbols or other games' artwork, readable at 40 px.
