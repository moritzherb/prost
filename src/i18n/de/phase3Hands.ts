// German for the Phase 3 room card games from batch 3.5: King's Corner (Königsecke), Elevens (Elfer),
// 21 and Gin. Every player holds their own hand on their own phone.
const phase3Hands: Record<string, string> = {
  // Shared table
  'At least {n} players': 'Mindestens {n} Spieler',
  'Connecting to the host…': 'Verbinde mit dem Gastgeber…',

  // King's Corner
  'King’s Corner': 'Königsecke',
  'Build down in alternating colours. First empty hand wins.': 'Abwärts in wechselnden Farben anlegen. Wer zuerst keine Karten mehr hat, gewinnt.',
  '2 to 4 players, one deck': '2 bis 4 Spieler, ein Deck',
  'Each player on their own phone. Build down in alternating colours; first with an empty hand wins.':
    'Jeder auf dem eigenen Handy. Abwärts in wechselnden Farben anlegen; wer zuerst keine Karten mehr hat, gewinnt.',
  'Tap a pile for {card}': 'Tippe einen Stapel für {card} an',
  '{card} fits nowhere right now': '{card} passt gerade nirgends',
  'Tap the pile to move it onto': 'Tippe den Stapel an, auf den er soll',
  'Your turn: play cards, move piles, then end your turn': 'Du bist dran: Karten anlegen, Stapel verschieben, dann den Zug beenden',
  'The table': 'Der Tisch',
  '{top} on {bottom}': '{top} auf {bottom}',
  'Empty corner': 'Leere Ecke',
  'Empty space': 'Freier Platz',
  'End my turn': 'Zug beenden',
  'Everyone joins the same room on their own phone. One 52-card deck, 2 to 4 players, seven cards each.':
    'Alle treten mit dem eigenen Handy demselben Raum bei. Ein Deck mit 52 Karten, 2 bis 4 Spieler, je sieben Karten.',
  'Four cards are laid face up around the deck, one on each side. The corners start empty.':
    'Vier Karten liegen offen um das Deck, eine an jeder Seite. Die Ecken sind am Anfang leer.',
  'At the start of your turn you draw a card from the deck.': 'Zu Beginn deines Zugs ziehst du eine Karte vom Deck.',
  'Play as many cards as you like, building down in alternating colours: a red 6 goes on a black 7. Ace is lowest.':
    'Lege so viele Karten an, wie du willst, abwärts in wechselnden Farben: eine rote 6 auf eine schwarze 7. Das Ass ist die niedrigste Karte.',
  'You can move a whole pile onto another pile if its bottom card fits there.':
    'Du kannst einen ganzen Stapel auf einen anderen legen, wenn seine unterste Karte dort passt.',
  'Only a King can open a corner. Any card can fill an empty side.': 'Nur ein König eröffnet eine Ecke. Ein freier Platz an der Seite nimmt jede Karte.',
  'End your turn when you can’t or don’t want to play. The first player to empty their hand wins.':
    'Beende deinen Zug, wenn du nicht mehr kannst oder willst. Wer zuerst keine Karten mehr hat, gewinnt.',

  // Elevens
  'Elevens': 'Elfer',
  'Make 11 from the middle. Most cards wins.': 'Mach 11 aus der Mitte. Die meisten Karten gewinnen.',
  '2 to 5 players, one deck': '2 bis 5 Spieler, ein Deck',
  'Each player on their own phone. Take cards that add up to 11; most cards wins.':
    'Jeder auf dem eigenen Handy. Nimm Karten, die zusammen 11 ergeben; die meisten Karten gewinnen.',
  '{name} played {card} and took {n}.': '{name} hat {card} gespielt und {n} genommen.',
  '{name} laid down {card}.': '{name} hat {card} abgelegt.',
  'You played {card} and took {n}.': 'Du hast {card} gespielt und {n} genommen.',
  'You laid down {card}.': 'Du hast {card} abgelegt.',
  'Most cards wins': 'Die meisten Karten gewinnen',
  '{n} taken': '{n} genommen',
  'The middle': 'Die Mitte',
  'The middle is empty': 'Die Mitte ist leer',
  'Cards left in the deck: {n}': 'Karten im Deck: {n}',
  'Pick what it takes': 'Wähle, was sie nimmt',
  'Your turn: pick a card': 'Du bist dran: wähle eine Karte',
  'Sweep the middle': 'Mitte abräumen',
  'Lay it down': 'Ablegen',
  'Everyone joins the same room on their own phone. One 52-card deck, 2 to 5 players.':
    'Alle treten mit dem eigenen Handy demselben Raum bei. Ein Deck mit 52 Karten, 2 bis 5 Spieler.',
  'Everyone gets four cards and four cards go face up in the middle.': 'Alle bekommen vier Karten, vier weitere liegen offen in der Mitte.',
  'On your turn play one card. Take middle cards that add up to 11 with it. Ace counts 1.':
    'Spiel in deinem Zug eine Karte. Nimm damit Karten aus der Mitte, die zusammen mit ihr 11 ergeben. Das Ass zählt 1.',
  'A Queen takes one Queen, a King takes one King.': 'Eine Dame nimmt eine Dame, ein König nimmt einen König.',
  'A Jack takes every card in the middle.': 'Ein Bube nimmt alle Karten aus der Mitte.',
  'If you can’t or won’t take anything, your card stays in the middle.': 'Wenn du nichts nehmen kannst oder willst, bleibt deine Karte in der Mitte.',
  'When everyone’s hand is empty, deal four more each. Cards left in the middle at the end go to nobody.':
    'Wenn alle Hände leer sind, bekommt jeder vier neue Karten. Was am Ende in der Mitte liegt, bekommt niemand.',
  'Whoever took the most cards wins.': 'Wer die meisten Karten genommen hat, gewinnt.',

  // 21
  '21': '21',
  'Get close to 21. First to five rounds wins.': 'Komm nah an 21. Wer zuerst fünf Runden gewinnt, gewinnt.',
  '3 to 7 players, one deck': '3 bis 7 Spieler, ein Deck',
  'Each player on their own phone. Closest to 21 wins the round; five round wins win the game.':
    'Jeder auf dem eigenen Handy. Wer am nächsten an 21 ist, gewinnt die Runde; fünf Rundensiege gewinnen das Spiel.',
  'Stays': 'Bleibt',
  'Folded': 'Ausgestiegen',
  'Bust': 'Über 21',
  'Round wins': 'Rundensiege',
  'Your move': 'Dein Zug',
  'You deal this round': 'Du gibst diese Runde',
  'The dealer’s cards play by the rule: another card at 16 or less, none from 17.':
    'Die Karten des Gebers folgen der Regel: bei 16 oder weniger noch eine Karte, ab 17 keine mehr.',
  'Your total: {n}': 'Deine Summe: {n}',
  'Fold': 'Aussteigen',
  '{names} win the game': '{names} gewinnen das Spiel',
  'Nobody wins this round': 'Niemand gewinnt diese Runde',
  'First to {n} round wins': 'Wer zuerst {n} Runden gewinnt',
  'Everyone joins the same room on their own phone. One deck, 3 to 7 players. One of you is the dealer.':
    'Alle treten mit dem eigenen Handy demselben Raum bei. Ein Deck, 3 bis 7 Spieler. Einer von euch gibt.',
  'Everyone gets two cards. Only you see yours.': 'Alle bekommen zwei Karten. Deine siehst nur du.',
  'Number cards count their value, Jack, Queen and King count 10. An Ace counts 11, or 1 if 11 would take you over 21.':
    'Zahlenkarten zählen ihren Wert, Bube, Dame und König zählen 10. Ein Ass zählt 11, oder 1, wenn du mit 11 über 21 kämst.',
  'On your turn: take another card, stay, or fold.': 'In deinem Zug: noch eine Karte nehmen, bleiben oder aussteigen.',
  'Over 21 and you’re bust.': 'Über 21 und du bist raus.',
  'The dealer plays last: they take cards while they have 16 or less.': 'Der Geber spielt zuletzt: Er nimmt Karten, solange er 16 oder weniger hat.',
  'Closest to 21 without going over wins the round. Ties: everyone tied gets a win.':
    'Wer am nächsten an 21 ist, ohne drüber zu gehen, gewinnt die Runde. Bei Gleichstand bekommen alle Gleichplatzierten einen Sieg.',
  'If everyone else folds or goes bust, the dealer wins unless they bust too.':
    'Steigen alle anderen aus oder gehen über 21, gewinnt der Geber, außer er geht selbst über 21.',
  'You win the game': 'Du gewinnst das Spiel',
  'You win the round': 'Du gewinnst die Runde',
  'First to five round wins takes the game.': 'Wer zuerst fünf Runden gewinnt, gewinnt das Spiel.',

  // Gin
  'Gin': 'Gin',
  'Seven cards, all in melds. Call Gin first.': 'Sieben Karten, alle in Kombinationen. Ruf als Erster Gin.',
  '2 to 6 players, one deck': '2 bis 6 Spieler, ein Deck',
  'Each player on their own phone. Draw one, discard one; lay all seven down in melds to win.':
    'Jeder auf dem eigenen Handy. Eine ziehen, eine abwerfen; wer alle sieben in Kombinationen hat, gewinnt.',
  'Your turn: take a card from the stock or the discard pile': 'Du bist dran: nimm eine Karte vom Stapel oder vom Ablagestapel',
  'You can go out: discard {card}': 'Du kannst rausgehen: wirf {card} ab',
  'Pick a card to discard': 'Wähle eine Karte zum Abwerfen',
  'Gin!': 'Gin!',
  'Stock: {n} cards': 'Stapel: {n} Karten',
  'Discard pile: {card}': 'Ablagestapel: {card}',
  'Discard pile: empty': 'Ablagestapel: leer',
  'By suit': 'Nach Farbe',
  'By value': 'Nach Wert',
  'Discard': 'Abwerfen',
  'Everyone joins the same room on their own phone. One 52-card deck, 2 to 6 players, seven cards each.':
    'Alle treten mit dem eigenen Handy demselben Raum bei. Ein Deck mit 52 Karten, 2 bis 6 Spieler, je sieben Karten.',
  'On your turn draw one card, from the deck or the top of the discard pile, then discard one.':
    'Zieh in deinem Zug eine Karte, vom Stapel oder oben vom Ablagestapel, und wirf dann eine ab.',
  'A meld is 3 or 4 cards of the same value, or 3 or more cards in a row in one suit.':
    'Eine Kombination sind 3 oder 4 Karten mit demselben Wert oder 3 oder mehr Karten in Folge in einer Farbe.',
  'Ace can be high or low, but not both: K, A, 2 is not a run.': 'Das Ass ist hoch oder niedrig, aber nicht beides: K, A, 2 ist keine Folge.',
  'A card counts in only one meld. All seven in one run also counts.': 'Jede Karte zählt nur in einer Kombination. Alle sieben in einer Folge zählen auch.',
  'When all seven cards in your hand form melds after you discard, call Gin. You win.':
    'Wenn nach dem Abwerfen alle sieben Karten auf deiner Hand Kombinationen bilden, ruf Gin. Du gewinnst.',
  'When the deck runs out, the discard pile is shuffled into a new deck. Its top card stays.':
    'Ist der Stapel leer, wird der Ablagestapel zum neuen Stapel gemischt. Seine oberste Karte bleibt liegen.',
};

export default phase3Hands;
