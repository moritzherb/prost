// President
const president: Record<string, string> = {
  // The game's name (Fool) stays Arschloch; the rank in President is Bettler.
  Fool: 'Arschloch',
  'Fool@rank': 'Bettler',
  'Get rid of your cards. Don’t be the last one.': 'Werd deine Karten los. Sei nicht der Letzte.',
  'Everyone joins the same room on their own phone. 32 cards (7 to Ace, Ace highest), 3 to 6 players, all dealt out.':
    'Alle treten mit dem eigenen Handy demselben Raum bei. 32 Karten (7 bis Ass, Ass am höchsten), 3 bis 6 Spieler, alle Karten werden ausgeteilt.',
  'The first round, whoever holds the 7 of clubs starts. After that the Fool starts.':
    'In der ersten Runde fängt an, wer die Kreuz 7 hat. Danach fängt der Bettler an.',
  'Lead one card or several of the same value. Then, in turn, play as many cards of a higher value, or pass.':
    'Leg eine Karte oder mehrere gleiche aus. Reihum legt man dann gleich viele Karten mit höherem Wert, oder passt.',
  'Out of cards: you’re out, the earlier the better. The last one with cards is the Fool.':
    'Keine Karten mehr: Du bist raus, je früher desto besser. Wer als Letzter noch Karten hat, ist der Bettler.',
  'Ranks: President, Vice President, citizens, Vice Fool, Fool. With 3 players there are no vices.':
    'Ränge: Präsident, Vizepräsident, Bürger, Vize-Bettler, Bettler. Zu dritt gibt es keine Vizes.',
  'Next round: the Fool gives their 2 best cards to the President, the Vice Fool their best one to the Vice President. They give any cards of their choice back.':
    'Nächste Runde: Der Bettler gibt seine 2 besten Karten dem Präsidenten, der Vize-Bettler seine beste dem Vizepräsidenten. Die geben beliebige Karten ihrer Wahl zurück.',
  President: 'Präsident',
  'Vice President': 'Vizepräsident',
  Citizen: 'Bürger',
  'Vice Fool': 'Vize-Bettler',
  '3 to 6 players, 32 cards': '3 bis 6 Spieler, 32 Karten',
  'Each player on their own phone. Get rid of your cards first: the last one is the Fool.':
    'Jeder am eigenen Handy. Werd deine Karten als Erster los: Der Letzte ist der Bettler.',
  'At least 3 players': 'Mindestens 3 Spieler',
  '{from} gives {to} {n} cards.': '{from} gibt {to} {n} Karten.',
  'Out of cards': 'Keine Karten mehr',
  'Drink {n}!': 'Trink {n}!',
  'Hand out {n}!': 'Verteil {n}!',
  'Drink 1!': 'Trink 1!',
  'Hand out 1!': 'Verteil 1!',
  'Round over': 'Runde vorbei',
  'Give {n} back to {name}': 'Gib {name} {n} zurück',
  'Waiting for {names}…': 'Warte auf {names} …',
  'Beat it, or pass': 'Stechen oder passen',
  'Your lead': 'Du kommst raus',
  passed: 'gepasst',
  'Swapping cards': 'Karten tauschen',
  '{name} leads': '{name} kommt raus',
  'You lead': 'Du kommst raus',
  'You got: {cards}': 'Du hast bekommen: {cards}',
  'Out of cards. Watch the others fight it out.': 'Keine Karten mehr. Schau zu, wie die anderen es ausmachen.',
  'Give {cards}': '{cards} abgeben',
  'Pick {n} cards': 'Wähl {n} Karten',
  'Pass, drink 1': 'Passen, 1 trinken',
  'drinks {n}': 'trinkt {n}',
  'hands out {n}': 'verteilt {n}',
  'New players': 'Neue Spieler',
  'The host deals the next round.': 'Der Host teilt die nächste Runde aus.',
  '{name} passes.': '{name} passt.',
  'Nobody beats {name}: they lead.': 'Niemand schlägt {name}: neuer Stich.',
  'Once everyone else has passed, the trick is closed: whoever played last leads. An Ace closes the trick right away.': 'Haben alle anderen gepasst, ist der Stich zu: Wer zuletzt gespielt hat, spielt aus. Ein Ass schließt den Stich sofort.',
  Pass: 'Passen',
  Passed: 'Gepasst',
  'End of the round: everyone keeps their rank into the next one.': 'Ende der Runde: Jeder nimmt seinen Rang mit in die nächste.',
  'Once you pass, you sit out the rest of the trick.': 'Wer passt, setzt für den Rest des Stichs aus.',
  'Revolution: low beats high': 'Revolution: Niedrig schlägt hoch',
  'Reverse: low beats high': 'Reverse: Niedrig schlägt hoch',
  'Four of a kind start a revolution: low beats high until the round ends (another four of a kind turns it back).': 'Vier Gleiche starten eine Revolution: Niedrig schlägt hoch bis zum Rundenende (weitere vier Gleiche drehen es zurück).',
  'Low beats high: the 7 is the best card, the Ace the worst.': 'Niedrig schlägt hoch: Die 7 ist die beste Karte, das Ass die schlechteste.',
  'Card exchange': 'Kartentausch',
  'Cards handed over': 'Abgegebene Karten',
  'No exchange': 'Kein Tausch',
  'The worst-placed player hands over this many best cards, the second-worst one fewer; the best-placed give the same number back.': 'Der Letzte gibt so viele beste Karten ab, der Vorletzte eine weniger; die Besten geben genauso viele zurück.',
  'How many cards change hands': 'Wie viele Karten den Besitzer wechseln',
};

export default president;
