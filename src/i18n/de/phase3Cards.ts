// German for the Phase 3 card games from batch 3.3 on: War (Krieg) and Pairs (Paare).
const phase3Cards: Record<string, string> = {
  // Picking the two players of a duel
  Plays: 'Spielt',

  // War
  War: 'Krieg',
  'Flip, compare, the higher card takes both.': 'Umdrehen, vergleichen, die höhere Karte nimmt beide.',
  'Two players. The deck is split: 26 cards each, face down.': 'Zwei Spieler. Das Deck wird geteilt: 26 Karten für jeden, verdeckt.',
  'Both flip their top card. The higher card takes both. Ace is high, 2 is low.': 'Beide drehen ihre oberste Karte um. Die höhere Karte nimmt beide. Das Ass ist hoch, die 2 niedrig.',
  'A tie is war: each puts three cards face down and one face up. The higher face-up card takes everything on the table. Another tie, another war.':
    'Gleichstand heißt Krieg: Jeder legt drei Karten verdeckt und eine offen. Die höhere offene Karte nimmt alles, was auf dem Tisch liegt. Wieder gleich, wieder Krieg.',
  'Won cards are shuffled and used once your pile runs out.': 'Gewonnene Karten werden gemischt und kommen dran, sobald dein Stapel leer ist.',
  'If you can’t put down a whole war, you lose. Whoever ends up with all 52 cards wins.': 'Wer einen Krieg nicht ganz legen kann, verliert. Wer am Ende alle 52 Karten hat, gewinnt.',
  'Flip for both turns a card over for each player, when you’d rather not tap so much.': 'Für beide umdrehen dreht für jeden Spieler eine Karte um, wenn ihr nicht so viel tippen wollt.',
  '{a} against {b}': '{a} gegen {b}',
  'Battles: {n}': 'Schlachten: {n}',
  'A draw': 'Unentschieden',
  '{name} couldn’t lay down a whole war.': '{name} konnte keinen ganzen Krieg mehr legen.',
  'Flip for both': 'Für beide umdrehen',
  'The cards are dealt again.': 'Die Karten werden neu verteilt.',
  '{name} takes the cards': '{name} nimmt die Karten',
  'War! Three cards face down, then one face up. Cards at stake: {n}': 'Krieg! Drei Karten verdeckt, dann eine offen. Karten im Spiel: {n}',
  'Tap your pile to flip your top card': 'Tippe auf deinen Stapel, um die oberste Karte umzudrehen',
  'Waiting for {name}': 'Warten auf {name}',
  'Cards: {n}': 'Karten: {n}',
  'Flip {name}’s card': 'Karte von {name} umdrehen',

  // Pairs
  Pairs: 'Paare',
  'Remember where they lie. Turn over two that match.': 'Merk dir, wo sie liegen. Dreh zwei passende um.',
  'All 52 cards lie face down in a grid.': 'Alle 52 Karten liegen verdeckt in einem Raster.',
  'On your turn turn over two cards. Same rank and same colour is a pair: 7 of hearts and 7 of diamonds, say.':
    'Wenn du dran bist, drehst du zwei Karten um. Gleicher Wert und gleiche Farbe ist ein Paar, zum Beispiel Herz 7 und Karo 7.',
  'A pair is yours and leaves the board, and you go again. No pair: they turn back and it’s the other player’s turn.':
    'Ein Paar gehört dir, verlässt das Feld, und du bist noch mal dran. Kein Paar: Sie werden wieder umgedreht, und der andere ist dran.',
  'When the board is empty, whoever has the most pairs wins.': 'Ist das Feld leer, gewinnt, wer die meisten Paare hat.',
  'Solo: clear the board alone in as few turns as you can. Turns and time are counted, and your best result is kept on this phone.':
    'Solo: Räum das Feld allein in so wenigen Zügen wie möglich ab. Züge und Zeit werden gezählt, dein bestes Ergebnis bleibt auf diesem Handy.',
  'Harder: play with two decks (104 cards), or look for four of a kind instead of pairs: four cards of the same rank, any suit.':
    'Schwerer: Spielt mit zwei Decks (104 Karten) oder sucht Viererpäckchen statt Paaren: vier Karten mit gleichem Wert, egal welche Farbe.',
  '{n} cards. A set is four cards of the same rank.': '{n} Karten. Ein Satz sind vier Karten mit gleichem Wert.',
  '{n} cards. A pair is two cards of the same rank and colour.': '{n} Karten. Ein Paar sind zwei Karten mit gleichem Wert und gleicher Farbe.',
  'A found set stays with you, and you go again. Most sets wins.': 'Was du findest, behältst du, und du bist noch mal dran. Wer am meisten findet, gewinnt.',
  Solo: 'Solo',
  'Clear the board in as few turns as you can. Your best result is kept on this phone.': 'Räum das Feld in so wenigen Zügen wie möglich ab. Dein bestes Ergebnis bleibt auf diesem Handy.',
  'Two players': 'Zwei Spieler',
  'Two players need two people in the crew.': 'Für zwei Spieler braucht die Runde zwei Leute.',
  'One deck': 'Ein Deck',
  'Two decks': 'Zwei Decks',
  'A match is': 'Gesucht wird',
  'A pair': 'Ein Paar',
  'Four of a kind': 'Viererpäckchen',
  'Turns: {n}': 'Züge: {n}',
  'Found: {n} of {total}': 'Gefunden: {n} von {total}',
  'Four of a kind!': 'Viererpäckchen!',
  'A pair!': 'Ein Paar!',
  'No match': 'Passt nicht',
  'Turn over {n} cards': 'Dreh {n} Karten um',
  'Card {n}': 'Karte {n}',
  'Board cleared in {n} turns': 'Feld in {n} Zügen abgeräumt',
  'New best!': 'Neuer Bestwert!',
  'Time: {time}': 'Zeit: {time}',
  'Best: {n} turns in {time}': 'Bestwert: {n} Züge in {time}',
  Sets: 'Sätze',
};

export default phase3Cards;
