// German translations for this game. Keys are the exact English text.
// In Rulebreaker nobody says "trinken": "klatschen" means drinking.
const klatschen: Record<string, string> = {
  // Game info (index.ts)
  Rulebreaker: 'Rulebreaker',
  'Never say drink. Clap.': 'Sag nie trinken. Klatsch.',
  '60 task cards lie face down in a stack, an empty glass next to it. Round the table, everyone slaps the stack in turn: the top card flies off, do what it says.':
    '60 Aufgabenkarten liegen verdeckt auf einem Stapel, daneben ein leeres Glas. Reihum haut jeder auf den Stapel: Die oberste Karte fliegt raus, und man macht, was draufsteht.',
  'Three rules hold all game long: never say “drink” (say “clap” instead), only hold your glass in your left hand, no swearing. Whoever breaks one claps 1.':
    'Drei Regeln gelten das ganze Spiel: Sag nie „trinken“ (sondern „klatschen“), halt dein Glas nur mit links, nicht fluchen. Wer eine bricht, klatscht 1.',
  '“Clap” means drink: “clap 2” is two sips.': '„Klatschen“ heißt trinken: „Klatsch 2“ sind zwei Schlucke.',
  'There are 4 clap glass cards. Each one: pour a splash from your glass into the one in the middle.':
    'Es gibt 4 Klatschglas-Karten. Bei jeder kippst du einen Schluck aus deinem Glas in das in der Mitte.',
  'Whoever draws the 4th clap glass claps the whole glass in the middle, and the game is over.':
    'Wer das 4. Klatschglas zieht, klatscht das ganze Glas in der Mitte, und das Spiel ist vorbei.',

  // Before the game
  'The three rules': 'Die drei Regeln',
  'They hold all game long. Whoever breaks one claps 1.': 'Sie gelten das ganze Spiel. Wer eine bricht, klatscht 1.',
  'Never say “drink”. Say “clap” instead.': 'Sag nie „trinken“. Sag stattdessen „klatschen“.',
  'Only hold your glass in your left hand.': 'Halt dein Glas nur mit der linken Hand.',
  'No swearing.': 'Nicht fluchen.',
  'Draw a card each round the table and do what it says. Whoever draws the 4th clap glass claps the glass in the middle, and the game is over.':
    'Reihum zieht jeder eine Karte und macht, was draufsteht. Wer das 4. Klatschglas zieht, klatscht das Glas in der Mitte, und das Spiel ist vorbei.',

  // The table
  '{n} of 4 clap glasses drawn': '{n} von 4 Klatschgläsern gezogen',
  '3 rules': '3 Regeln',
  'Slap the stack': 'Auf den Stapel hauen',
  '{n} left': 'noch {n}',
  'Slap it': 'Hau drauf',
  '{name} is Thumb Master': '{name} ist Daumenmeister',
  'The 4th clap glass': 'Das 4. Klatschglas',
  'You clap the whole glass in the middle. Down in one': 'Du klatschst das ganze Glas in der Mitte. Ex',
  '{name} claps the glass': '{name} klatscht das Glas',
  'All the way down. Cheers': 'Bis zum letzten Tropfen. Prost',

  // The cards
  'Clap glass': 'Klatschglas',
  'Pour a splash from your glass into the one in the middle. Whoever draws the 4th one claps the whole glass.':
    'Kipp einen Schluck aus deinem Glas in das in der Mitte. Wer das 4. zieht, klatscht das ganze Glas.',
  'Slap the table': 'Auf den Tisch hauen',
  'Everyone slaps the table. The last one claps 2.': 'Alle hauen auf den Tisch. Wer zuletzt haut, klatscht 2.',
  'Everyone starts clapping, you first. Nobody may stop before the person on their right has stopped.':
    'Alle fangen an zu klatschen, du zuerst. Keiner darf aufhören, bevor sein rechter Nachbar aufgehört hat.',
  'Pick someone who claps 2.': 'Bestimm jemanden, der 2 klatscht.',
  'You clap 2.': 'Du klatschst 2.',
  'Everyone claps 1.': 'Alle klatschen 1.',
  'Say a word. Go round rhyming on it. The first one who can’t claps 2.': 'Sag ein Wort. Reihum wird darauf gereimt. Wer nichts mehr findet, klatscht 2.',
  Category: 'Kategorie',
  'Pick a category (beers, car brands…). Go round naming things. Whoever can’t or repeats one claps 2.':
    'Wähl eine Kategorie (Biersorten, Automarken …). Reihum werden Begriffe genannt. Wer nichts weiß oder wiederholt, klatscht 2.',
  'New rule': 'Neue Regel',
  'Make up a rule. It lasts until the next rule card. Whoever breaks it claps 1.': 'Denk dir eine Regel aus. Sie gilt bis zur nächsten Regel-Karte. Wer sie bricht, klatscht 1.',
  'Until the next Question Master: whoever answers one of your questions claps 1.': 'Bis zum nächsten Fragenmeister: Wer auf eine deiner Fragen antwortet, klatscht 1.',
  'Thumb Master': 'Daumenmeister',
  'Some time later, quietly put your thumb on the table. The last one to copy you claps 2. Until the next Thumb Master.':
    'Leg irgendwann unauffällig den Daumen auf den Tisch. Wer es als Letzter nachmacht, klatscht 2. Bis zum nächsten Daumenmeister.',
  Buddy: 'Partner',
  'Pick a buddy: every time you clap, they clap too. Until the next buddy card.': 'Wähl einen Partner: Immer wenn du klatschst, klatscht er mit. Bis zur nächsten Partner-Karte.',
  'Both hands up! The last one claps 2.': 'Beide Hände hoch! Wer zuletzt, klatscht 2.',
  Nose: 'Nase',
  'Everyone touches their nose. The last one claps 2.': 'Alle fassen sich an die Nase. Wer zuletzt, klatscht 2.',
  'Rock, paper, scissors': 'Schere, Stein, Papier',
  'Against the player on your left. The loser claps 2.': 'Gegen deinen linken Nachbarn. Wer verliert, klatscht 2.',
  'Never have I ever': 'Ich hab noch nie',
  'Say something you’ve never done. Everyone who has claps 1.': 'Sag etwas, das du noch nie gemacht hast. Alle, die es schon getan haben, klatschen 1.',
  'Most likely': 'Wer würde eher',
  'Ask a “Who would most likely…” question. On three everyone points. Whoever gets the most fingers claps 2.':
    'Stell eine „Wer würde eher …“-Frage. Auf drei zeigen alle. Wer die meisten Finger abbekommt, klatscht 2.',
  Seven: 'Sieben',
  'Count round the table. Instead of any number with a 7 in it or that 7 goes into, clap your hands. Whoever slips claps 2.':
    'Reihum zählen. Statt jeder Zahl mit einer 7 oder durch 7 teilbar wird in die Hände geklatscht. Wer patzt, klatscht 2.',
  Story: 'Geschichte',
  'Tell a story together, one word each round the table. Whoever hesitates claps 2.': 'Erzählt zusammen eine Geschichte, reihum je ein Wort. Wer stockt, klatscht 2.',
  Accent: 'Akzent',
  'Talk with an accent until your next turn. Every time you forget, clap 1.': 'Sprich bis zu deinem nächsten Zug mit Akzent. Jedes Mal, wenn du es vergisst, klatsch 1.',
  Silence: 'Stille',
  'Nobody says a word until the next card is drawn. Whoever talks claps 1.': 'Bis zur nächsten Karte sagt keiner ein Wort. Wer redet, klatscht 1.',
  Birthday: 'Geburtstag',
  'Whoever has the next birthday claps 2.': 'Wer als Nächstes Geburtstag hat, klatscht 2.',
  Youngest: 'Der Jüngste',
  'The youngest at the table claps 2.': 'Der Jüngste in der Runde klatscht 2.',
  Oldest: 'Der Älteste',
  'The oldest at the table claps 2.': 'Der Älteste in der Runde klatscht 2.',
  Compliment: 'Kompliment',
  'Pay someone an honest compliment. If nobody buys it, you clap 2.': 'Mach jemandem ein ehrliches Kompliment. Glaubt es keiner, klatschst du 2.',
  'Hand out': 'Verteilen',
  'Hand out 3 claps however you like.': 'Verteil 3 Klatscher, wie du willst.',
  'Swap seats': 'Platztausch',
  'Swap seats with someone of your choice.': 'Tausch den Platz mit jemandem deiner Wahl.',
  Truth: 'Wahrheit',
  'The player on your right asks you a question. Answer honestly or clap 3.': 'Dein rechter Nachbar stellt dir eine Frage. Antworte ehrlich oder klatsch 3.',
  'Staring contest': 'Anstarren',
  'Against someone of your choice. Whoever blinks or laughs first claps 2.': 'Gegen jemanden deiner Wahl. Wer zuerst blinzelt oder lacht, klatscht 2.',
  'Tongue twister': 'Zungenbrecher',
  'Say “Fischers Fritz fischt frische Fische” three times fast. Get it wrong: clap 2.': 'Sag dreimal schnell „Fischers Fritz fischt frische Fische“. Verhaspelt? Klatsch 2.',
  'A card of your own': 'Eine eigene Karte',
  'Change the deck': 'Deck ändern',
  'New deck': 'Neues Deck',
  'That’s the most decks this phone keeps. Delete one to save another.': 'Mehr Decks behält dieses Handy nicht. Lösch eins, um ein neues zu speichern.',
  '{n} cards in the deck.': '{n} Karten im Deck.',
  'The cards': 'Die Karten',
  'The clap glass stays in, 1 to 4 times: whoever draws the last one claps the glass.': 'Das Klatschglas bleibt drin, 1- bis 4-mal: Wer das letzte zieht, klatscht das Glas.',
  'Cards of your own ({n} of {max})': 'Eigene Karten ({n} von {max})',
  'Icon': 'Symbol',
  'Icon {n}': 'Symbol {n}',
  'Title': 'Titel',
  'What to do': 'Was zu tun ist',
  'How many': 'Wie viele',
  'Delete this card': 'Diese Karte löschen',
  'Add a card': 'Karte hinzufügen',
  'Back to the original deck': 'Zurück zum Original-Deck',
  'The original 60 cards': 'Die originalen 60 Karten',
  'Your own decks': 'Eigene Decks',
  'Cards on and off, how many of each, cards of your own': 'Karten an und aus, wie viele von jeder, eigene Karten',
  '{n} of {total} clap glasses drawn': '{n} von {total} Klatschgläsern gezogen',
  'Pour a splash from your glass into the one in the middle. Whoever draws the last one claps the whole glass.': 'Kipp einen Schluck aus deinem Glas in das in der Mitte. Wer das letzte zieht, klatscht das ganze Glas.',
  'The last clap glass': 'Das letzte Klatschglas',
  'A card of your own needs a title and what to do, or it isn’t saved.': 'Eine eigene Karte braucht einen Titel und was zu tun ist, sonst wird sie nicht gespeichert.',
};

export default klatschen;
