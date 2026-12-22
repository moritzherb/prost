// German for the Phase 3 party games from batch 3.4: 20 Words or Less (20 Wörter oder weniger),
// Reverse Charades (Umgekehrte Scharade) and Pizza Box (Pizzakarton).
const phase3Party: Record<string, string> = {
  // Shared by the batch
  'Pass the phone to {name}': 'Gib das Handy an {name}',
  'Start the game': 'Spiel starten',

  // 20 Words or Less
  '20 Words or Less': '20 Wörter oder weniger',
  'Seven answers, twenty one-word hints, not one more.': 'Sieben Lösungen, zwanzig Hinweise aus je einem Wort, kein einziger mehr.',
  'Two players: one gives hints, the other guesses. Then you swap.': 'Zwei Spieler: einer gibt Hinweise, der andere rät. Dann wird getauscht.',
  'The hint giver types seven secret answers. They’re guessed in that order.':
    'Wer Hinweise gibt, tippt sieben geheime Lösungen ein. Sie werden in dieser Reihenfolge geraten.',
  'Each hint is one word, said out loud. A hint can’t be used twice in a round, and it can’t be the answer.':
    'Jeder Hinweis ist ein Wort und wird laut gesagt. Kein Hinweis zweimal in einer Runde, und er darf nicht die Lösung sein.',
  'After each hint the partner guesses. Right: on to the next answer. Wrong: another hint.':
    'Nach jedem Hinweis rät der Partner. Richtig: weiter zur nächsten Lösung. Falsch: noch ein Hinweis.',
  'You have 20 hints for all seven. Needing a 21st loses the round.': 'Ihr habt 20 Hinweise für alle sieben. Wer einen 21. braucht, verliert die Runde.',
  'After both rounds, whoever needed fewer hints as the hint giver wins. The same number is a draw.':
    'Nach beiden Runden gewinnt, wer als Hinweisgeber weniger Hinweise gebraucht hat. Gleich viele: unentschieden.',
  'Type a hint first.': 'Erst einen Hinweis eintippen.',
  'One word only.': 'Nur ein Wort.',
  'That hint was already given this round.': 'Diesen Hinweis gab es in dieser Runde schon.',
  'That’s the answer itself.': 'Das ist die Lösung selbst.',
  'Whoever starts gives the hints first. Then you swap.': 'Wer anfängt, gibt zuerst die Hinweise. Dann wird getauscht.',
  'Hints needed': 'Gebrauchte Hinweise',
  '{name} gave the hints': '{name} gab die Hinweise',
  'Over 20': 'Über 20',
  '{name}: your seven answers': '{name}: deine sieben Lösungen',
  '{name}, don’t look. They’re guessed in this order.': '{name}, nicht hinschauen. Sie werden in dieser Reihenfolge geraten.',
  'Answer {n}': 'Lösung {n}',
  'Start the round': 'Runde starten',
  'Answer {n} of {total}': 'Lösung {n} von {total}',
  'Hints: {n} of {total}': 'Hinweise: {n} von {total}',
  '{name} sees this, {other} guesses': '{name} sieht das, {other} rät',
  'Your hint (one word)': 'Dein Hinweis (ein Wort)',
  'Say it out loud, then tap Give hint.': 'Sag ihn laut, dann tippe auf Hinweis geben.',
  'Give hint': 'Hinweis geben',
  'Hint {n}: {hint}': 'Hinweis {n}: {hint}',
  'Both rounds start again.': 'Beide Runden beginnen von vorn.',
  'Round 1 of 2': 'Runde 1 von 2',
  'More than 20 hints: round lost': 'Mehr als 20 Hinweise: Runde verloren',
  'All seven in {n} hints': 'Alle sieben mit {n} Hinweisen',
  'Now {name} gives the hints and {other} guesses.': 'Jetzt gibt {name} die Hinweise und {other} rät.',

  // Reverse Charades
  'Reverse Charades': 'Umgekehrte Scharade',
  'One guesses, the whole team acts.': 'Einer rät, das ganze Team spielt vor.',
  'Two teams. Everyone types in words first, one after the other, without the others looking.':
    'Zwei Teams. Zuerst tippen alle Begriffe ein, einer nach dem anderen, ohne dass die anderen zusehen.',
  'On a turn one player of the team guesses, and the rest of the team acts the word out together. The guesser never sees the screen.':
    'In jedem Zug rät einer aus dem Team, und der Rest des Teams spielt den Begriff gemeinsam vor. Wer rät, sieht den Bildschirm nie.',
  '30 seconds a turn: get as many words as you can. Each word guessed is a point.':
    '30 Sekunden pro Zug: so viele Begriffe wie möglich. Jeder erratene Begriff ist ein Punkt.',
  'No skipping, no pointing, no spelling.': 'Kein Überspringen, kein Zeigen, kein Buchstabieren.',
  'The teams take turns, and the guesser changes every turn.': 'Die Teams wechseln sich ab, und in jedem Zug rät jemand anderes.',
  'The first team to 11 points wins.': 'Das erste Team mit 11 Punkten gewinnt.',
  '{a} to {b}': '{a} zu {b}',
  '{team} wins': '{team} gewinnt',
  'Tap a player to move them to the other team.': 'Tippe auf einen Spieler, um ihn ins andere Team zu schieben.',
  'Next everyone types in words, one after the other, without the others looking.':
    'Danach tippen alle Begriffe ein, einer nach dem anderen, ohne dass die anderen zusehen.',
  'On to the words': 'Weiter zu den Begriffen',
  'Each team needs two players': 'Jedes Team braucht zwei Spieler',
  'More words': 'Mehr Begriffe',
  '{name}, your words': '{name}, deine Begriffe',
  'Anyone can add some. Keep them hidden from the guessers.': 'Jeder kann welche dazugeben. Die Ratenden dürfen sie nicht sehen.',
  'Nobody else looks. Add as many as you like.': 'Niemand sonst schaut hin. Gib so viele ein, wie du willst.',
  'A word': 'Ein Begriff',
  'Words in the bowl: {n}': 'Begriffe im Topf: {n}',
  '{name} guesses': '{name} rät',
  'Give the phone to someone else in the team. {name} must not see the screen.':
    'Gib das Handy jemand anderem im Team. {name} darf den Bildschirm nicht sehen.',
  'Start {n} seconds': '{n} Sekunden starten',
  'This turn: +{n}': 'Dieser Zug: +{n}',
  'No words left': 'Keine Begriffe mehr',
  'Add more words to play on, or end the game here.': 'Gebt mehr Begriffe ein, um weiterzuspielen, oder beendet das Spiel hier.',
  'Add words': 'Begriffe eingeben',
  'Time’s up': 'Zeit ist um',
  '{team}: +{n} this turn': '{team}: +{n} in diesem Zug',
  'Next: {team}': 'Weiter: {team}',
  'The teams, the words and the score start again.': 'Teams, Begriffe und Punkte beginnen von vorn.',
  Guessed: 'Erraten',
  'Act it out, all together': 'Spielt es vor, alle zusammen',
  'No pointing, no spelling, no skipping.': 'Kein Zeigen, kein Buchstabieren, kein Überspringen.',

  // Pizza Box
  'Pizza Box': 'Pizzakarton',
  'Flick the coin, write the rules, live with them.': 'Münze schnipsen, Regeln schreiben, damit leben.',
  'Take turns flicking the coin onto the pizza box: swipe it up and let go.':
    'Schnipst abwechselnd die Münze auf den Pizzakarton: nach oben wischen und loslassen.',
  'Lands on an empty part of the box: a circle goes there and you write a rule in it.':
    'Landet sie auf einer freien Stelle: Dort kommt ein Kreis hin, und du schreibst eine Regel hinein.',
  'Lands inside a circle: do what that rule says.': 'Landet sie in einem Kreis: Tu, was die Regel sagt.',
  'Misses the box or slides off: you miss your next turn.': 'Verfehlt sie den Karton oder rutscht herunter: Du setzt deinen nächsten Zug aus.',
  'Too close to a circle for a new one: nothing happens, next player.': 'Zu nah an einem Kreis für einen neuen: Nichts passiert, der Nächste ist dran.',
  'The game ends when no new circle fits on the box.': 'Das Spiel endet, wenn kein neuer Kreis mehr auf den Karton passt.',
  'Flick the coin onto the box. Then it goes round to the left.': 'Schnipst die Münze auf den Karton. Danach geht es nach links weiter.',
  'Rules on the box: {n}': 'Regeln auf dem Karton: {n}',
  'The box is full': 'Der Karton ist voll',
  'Off the box: {name} misses the next turn.': 'Daneben: {name} setzt den nächsten Zug aus.',
  'Too close to a circle for a new one. Nothing happens.': 'Zu nah an einem Kreis für einen neuen. Nichts passiert.',
  'Swipe the coin up onto the box': 'Wisch die Münze nach oben auf den Karton',
  'An empty spot: write a rule for it': 'Eine freie Stelle: Schreib eine Regel dafür',
  'A rule: do what it says': 'Eine Regel: Tu, was sie sagt',
  '{names} misses this turn.': '{names} setzt diesen Zug aus.',
  'Rule {n}': 'Regel {n}',
  'Every rule on the box is wiped.': 'Alle Regeln auf dem Karton werden gelöscht.',
  'Coin: swipe it up': 'Münze: nach oben wischen',
};

export default phase3Party;
