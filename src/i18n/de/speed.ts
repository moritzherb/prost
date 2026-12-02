// German translations for this game. Keys are the exact English text.
const speed: Record<string, string> = {
  // Game info (index.ts)
  Speed: 'Speed',
  'A duel for two. Fastest hands win.': 'Ein Duell zu zweit. Die schnellsten Hände gewinnen.',
  'A phone for each player': 'Ein Handy pro Spieler',
  'Two players, each on their own phone in the same room. Everyone else can watch the table.':
    'Zwei Spieler, jeder mit seinem eigenen Handy im selben Raum. Alle anderen können am Tisch zuschauen.',
  'Each gets 20 cards as a face-down pile. The other 12 go into two side stacks of 6.':
    'Jeder bekommt 20 Karten als verdeckten Stapel. Die übrigen 12 kommen auf zwei Stapel mit je 6 an die Seite.',
  'You may hold at most 5 cards. Draw from your pile whenever you like. Draw too many and you have to put the extras back (last one first) before you can play on.':
    'Du darfst höchstens 5 Karten auf der Hand haben. Zieh von deinem Stapel, wann du willst. Ziehst du zu viele, musst du die überzähligen erst zurücklegen (die letzte zuerst), bevor du weiterspielen darfst.',
  'On 3-2-1 one card from each side stack is turned over into the middle: two piles to play on.':
    'Auf 3-2-1 wird von jedem Seitenstapel eine Karte in die Mitte umgedreht: zwei Stapel zum Ablegen.',
  'Both play at the same time: a card goes on a middle pile if it’s one higher or lower. Ace goes on King or 2, 2 on Ace or 3.':
    'Beide spielen gleichzeitig: Eine Karte darf auf einen Stapel in der Mitte, wenn sie eins höher oder tiefer ist. Ass auf König oder 2, 2 auf Ass oder 3.',
  'If neither of you can play, two new cards are turned over on 3-2-1. Once the side stacks run out, every card in the middle is shuffled into two new stacks and you play on.':
    'Kann keiner von euch legen, werden auf 3-2-1 zwei neue Karten umgedreht. Sind die Seitenstapel leer, werden alle Karten aus der Mitte zu zwei neuen Stapeln gemischt und es geht weiter.',
  'The first to get rid of all their cards wins.': 'Wer zuerst alle Karten los ist, gewinnt.',

  // Lobby
  'A duel for two': 'Ein Duell zu zweit',
  'Both play at the same time, each on their own phone. Get rid of all your cards first.':
    'Beide spielen gleichzeitig, jeder auf seinem eigenen Handy. Werd als Erster alle Karten los.',
  'Who plays?': 'Wer spielt?',
  'Everyone else watches the table.': 'Alle anderen schauen am Tisch zu.',
  'Pick two players': 'Wähl zwei Spieler',

  // Playing
  '{n} cards in hand': '{n} Karten auf der Hand',
  '1 card left': 'noch 1 Karte',
  '{n} cards left': 'noch {n} Karten',
  'Too many cards. Put 1 back.': 'Zu viele Karten. Leg 1 zurück.',
  'Too many cards. Put {n} back.': 'Zu viele Karten. Leg {n} zurück.',
  'Put this card back': 'Diese Karte zurücklegen',
  'Play this card': 'Diese Karte ablegen',
  'Draw from your pile': 'Zieh von deinem Stapel',
  'Draw a card': 'Karte ziehen',
  'Tap your pile to draw. Never more than 5 in your hand.': 'Tipp auf deinen Stapel zum Ziehen. Nie mehr als 5 auf der Hand.',
  'Tap a card to put it on a middle pile that’s one higher or lower. Ace goes on King or 2.':
    'Tipp eine Karte an, um sie auf einen Stapel in der Mitte zu legen, der eins höher oder tiefer ist. Ass passt auf König oder 2.',
  'Waiting for {name}…': 'Warte auf {name}…',

  'Nobody can play': 'Keiner kann legen',
  'Two new cards are coming…': 'Gleich kommen zwei neue Karten…',
  'New cards in': 'Neue Karten in',

  // Game over
  Rematch: 'Revanche',
  'Pick other players': 'Andere Spieler wählen',
  Sort: 'Sortieren',
  'Sort your cards from low to high': 'Karten von klein nach groß sortieren',
  '{h} in hand · {p} in the pile': '{h} auf der Hand · {p} im Stapel',
  'Too fast. Wait a moment': 'Zu schnell. Kurz warten',
  'Sudden Death: one short game with {n} cards each.': 'Sudden Death: ein kurzes Spiel mit je {n} Karten.',
  'Team Relay: two teams take turns, a duel each; the first team to win {n} duels wins.': 'Team-Staffel: Zwei Teams wechseln sich ab, je ein Duell; das erste Team mit {n} gewonnenen Duellen gewinnt.',
  'Best of {n}: the first to win {k} games wins.': 'Best of {n}: Wer zuerst {k} Spiele gewinnt, gewinnt.',
  'One duel, the classic rules.': 'Ein Duell, die klassischen Regeln.',
  'Duel': 'Duell',
  'Team Relay': 'Team-Staffel',
  'Best of': 'Best of',
  'Best of 3 or 5': 'Best of 3 oder 5',
  'Hand limit and starting cards, saved as matches': 'Handlimit und Startkarten, als Matches gespeichert',
  'Hand limit': 'Handlimit',
  'Cards each': 'Karten pro Person',
  'Sudden Death always deals {n} cards each.': 'Sudden Death teilt immer je {n} Karten aus.',
  'Team 1: {a} · Team 2: {b}': 'Team 1: {a} · Team 2: {b}',
  'Team {n}': 'Team {n}',
  'Game {n}': 'Spiel {n}',
  'Hand limit {n}.': 'Handlimit {n}.',
  'Score {a} : {b}.': 'Stand {a} : {b}.',
  'Tap your pile to draw. Never more than {n} in your hand.': 'Tipp auf deinen Stapel zum Ziehen. Nie mehr als {n} auf der Hand.',
  'A hand limit of 3 to 7 and 10 to 20 cards each to start with. Save and share the whole match.': 'Ein Handlimit von 3 bis 7 und 10 bis 20 Startkarten pro Person. Speichere und teile das ganze Match.',
  'Best of, Sudden Death, Team Relay': 'Best of, Sudden Death, Team-Staffel',
  'Best of 3 or 5; Sudden Death: one short game with 10 cards each; Team Relay: two teams take turns, a duel each.': 'Best of 3 oder 5; Sudden Death: ein kurzes Spiel mit je 10 Karten; Team-Staffel: Zwei Teams wechseln sich ab, je ein Duell.',
  'Premium: a hand limit of 3 to 7, 10 to 20 cards each, Best of 3 or 5, Sudden Death (one game, 10 cards each) and Team Relay (two teams take turns, a duel each). Every phone needs the newest prost!; otherwise the classic duel is played.': 'Premium: ein Handlimit von 3 bis 7, 10 bis 20 Karten pro Person, Best of 3 oder 5, Sudden Death (ein Spiel, je 10 Karten) und Team-Staffel (zwei Teams wechseln sich ab, je ein Duell). Jedes Handy braucht das neueste prost!, sonst wird das klassische Duell gespielt.',
};

export default speed;
