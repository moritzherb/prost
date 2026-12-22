// German for the Phase 3 real-time room games from batch 3.6: the Spit variant of Speed, Six Stack
// (Sechserstapel), Spoons (Löffel) and Kemp's.
const phase3Live: Record<string, string> = {
  // Spit (a variant of Speed)
  Variant: 'Variante',
  Spit: 'Spit',
  'Spit: a whole deck each and four cards face up that refill by themselves. When nobody can play, you both turn over a card: Spit! One game.':
    'Spit: jeder ein ganzes Deck und vier offene Karten, die sich von selbst auffüllen. Kann keiner spielen, deckt ihr beide eine Karte auf: Spit! Ein Spiel.',
  'Spit rules: your four cards refill from your pile by themselves.': 'Spit-Regeln: Deine vier Karten füllen sich von selbst aus deinem Stapel auf.',
  'Your cards refill from this pile by themselves.': 'Deine Karten füllen sich von selbst aus diesem Stapel auf.',
  'Spit! You both turn over a card…': 'Spit! Ihr deckt beide eine Karte auf…',
  'Spit, a free variant: a whole deck each and four cards face up that refill from your own pile. On 3-2-1, and whenever nobody can play, you both turn your top card onto a middle pile. One game; the first out of cards wins.':
    'Spit, eine kostenlose Variante: jeder ein ganzes Deck und vier offene Karten, die sich aus dem eigenen Stapel auffüllen. Bei 3-2-1 und immer, wenn keiner spielen kann, legt ihr beide eure oberste Karte auf einen Stapel in der Mitte. Ein Spiel; wer zuerst keine Karten mehr hat, gewinnt.',
  // Six Stack
  'Six Stack': 'Sechserstapel',
  'Six Stack!': 'Sechserstapel!',
  'A race for two, one deck': 'Ein Wettrennen zu zweit, ein Deck',
  'Each player on their own phone. Swap cards with the middle until all six of your piles are four of a kind.':
    'Jeder auf dem eigenen Handy. Tauscht Karten mit der Mitte, bis alle sechs eurer Stapel ein Vierling sind.',
  'Pick up pile {n}': 'Stapel {n} aufnehmen',
  'Pile {n}: four {v}': 'Stapel {n}: vier {v}',
  'Pile {n}, in your hand': 'Stapel {n}, in deiner Hand',
  '{name}: {n} of 6': '{name}: {n} von 6',
  'Now the card to swap it with': 'Jetzt die Karte, mit der du tauschst',
  'Swap a card of your pile with one from the middle': 'Tausch eine Karte deines Stapels mit einer aus der Mitte',
  'Your piles: {n} of 6 done': 'Deine Stapel: {n} von 6 fertig',
  'Your piles': 'Deine Stapel',
  'Six piles, four of a kind each. First to finish wins.': 'Sechs Stapel, jeder ein Vierling. Wer zuerst fertig ist, gewinnt.',
  'Two players, each on their own phone in the same room. One 52-card deck.': 'Zwei Spieler, jeder auf dem eigenen Handy im selben Raum. Ein Deck mit 52 Karten.',
  'Four cards go in the middle. The rest are split between you: six piles of four each.':
    'Vier Karten kommen in die Mitte. Den Rest teilt ihr euch: je sechs Stapel mit vier Karten.',
  'Pick up one of your piles. When you’re both ready, the four middle cards turn face up.':
    'Nimm einen deiner Stapel auf. Wenn ihr beide bereit seid, werden die vier Karten in der Mitte aufgedeckt.',
  'At the same time, swap cards from your pile with the middle, one for one, as fast as you can.':
    'Gleichzeitig tauscht ihr Karten aus eurem Stapel mit der Mitte, eine gegen eine, so schnell ihr könnt.',
  'When your pile is four of a kind it’s done and goes face up. Pick up the next one.':
    'Ist dein Stapel ein Vierling, ist er fertig und liegt offen. Nimm den nächsten auf.',
  'First to finish all six piles wins.': 'Wer zuerst alle sechs Stapel fertig hat, gewinnt.',

  // Spoons
  Spoons: 'Löffel',
  'Spoons!': 'Löffel!',
  SPOONS: 'LÖFFEL',
  'Pass fast, grab faster': 'Schnell weitergeben, schneller greifen',
  'Each player on their own phone. Pass cards on until you hold four of a kind, then grab a spoon. Whoever ends up without one gets a letter.':
    'Jeder auf dem eigenen Handy. Gebt Karten weiter, bis ihr einen Vierling habt, dann schnappt euch einen Löffel. Wer keinen bekommt, kriegt einen Buchstaben.',
  'Without a spoon': 'Ohne Löffel',
  'A letter': 'Ein Buchstabe',
  'You’re out': 'Du bist raus',
  'Six letters, S-P-O-O-N-S, and you lose.': 'Sechs Buchstaben, L-Ö-F-F-E-L, und du verlierst.',
  'Elimination: one spoon fewer every round. The last player in wins.': 'Ausscheiden: jede Runde ein Löffel weniger. Wer als Letzter übrig ist, gewinnt.',
  'You spelled SPOONS': 'Du hast LÖFFEL komplett',
  '{name} spelled SPOONS': '{name} hat LÖFFEL komplett',
  'Grab a spoon': 'Löffel schnappen',
  '{name} has a spoon': '{name} hat einen Löffel',
  'No spoon for you': 'Kein Löffel für dich',
  'No spoon for {name}': 'Kein Löffel für {name}',
  'You’re out.': 'Du bist raus.',
  '{name} is out.': '{name} ist raus.',
  '{name}: {letters}': '{name}: {letters}',
  'You have a spoon. Keep passing until the round ends.': 'Du hast einen Löffel. Gib weiter, bis die Runde vorbei ist.',
  'Four of a kind! Grab a spoon.': 'Vierling! Schnapp dir einen Löffel.',
  'A spoon is gone. Grab one!': 'Ein Löffel ist weg. Schnapp dir einen!',
  'Tap a card to pass it on': 'Tipp eine Karte an, um sie weiterzugeben',
  'Waiting for a card…': 'Warte auf eine Karte…',
  'Pass on {card}': '{card} weitergeben',
  'From the deck': 'Vom Stapel',
  'Passed to you': 'An dich weitergegeben',
  'You’re out. Watch the others.': 'Du bist raus. Schau den anderen zu.',
  'You’re watching.': 'Du schaust zu.',
  'Pass fast, grab a spoon, don’t spell SPOONS.': 'Schnell weitergeben, Löffel schnappen, bloß nicht LÖFFEL komplett haben.',
  '5 to 10 players, each on their own phone in the same room. One 52-card deck.': '5 bis 10 Spieler, jeder auf dem eigenen Handy im selben Raum. Ein Deck mit 52 Karten.',
  'Everyone gets four cards. There is one spoon fewer than players.': 'Jeder bekommt vier Karten. Es gibt einen Löffel weniger als Spieler.',
  'All at once: take the card passed to you, then pass one card on. The dealer takes from the deck.':
    'Alle gleichzeitig: Nimm die Karte, die dir gegeben wird, dann gib eine Karte weiter. Der Geber zieht vom Stapel.',
  'With four of a kind, grab a spoon. Once a spoon is gone, everyone grabs one.':
    'Mit einem Vierling schnappst du dir einen Löffel. Sobald ein Löffel weg ist, greifen alle zu.',
  'Whoever ends up without a spoon gets a letter. Spell S-P-O-O-N-S and you lose.':
    'Wer ohne Löffel dasteht, bekommt einen Buchstaben. Wer alle sechs Buchstaben L-Ö-F-F-E-L hat, verliert.',
  'Elimination, chosen at the start: the player without a spoon is out and the last one in wins.':
    'Ausscheiden, zu Beginn gewählt: Wer keinen Löffel hat, ist raus, und der Letzte gewinnt.',
  'The dealer moves on every round.': 'Der Geber wechselt jede Runde.',

  // Kemp's
  'Kemp’s': 'Kemp’s',
  'Kemp’s!': 'Kemp’s!',
  'Two teams, one secret signal': 'Zwei Teams, ein geheimes Zeichen',
  'Four players, each on their own phone. Players sitting opposite are a team: agree on a secret signal before you start.':
    'Vier Spieler, jeder auf dem eigenen Handy. Wer sich gegenübersitzt, ist ein Team: Macht vor dem Start ein geheimes Zeichen aus.',
  '{a} & {b}': '{a} & {b}',
  Score: 'Punkte',
  '{n} of {max}': '{n} von {max}',
  '{name} called Kemp’s on {on}: four {v}!': '{name} hat Kemp’s für {on} gerufen: vier {v}!',
  '{name} called Kemp’s on {on}, but no.': '{name} hat Kemp’s für {on} gerufen, aber nein.',
  '{name} stole from {on}: four {v}!': '{name} hat {on} beklaut: vier {v}!',
  '{name} tried to steal from {on}, but no.': '{name} wollte {on} beklauen, aber nein.',
  'You called Kemp’s on {on}: four {v}!': 'Du hast Kemp’s für {on} gerufen: vier {v}!',
  'You called Kemp’s on {on}, but no.': 'Du hast Kemp’s für {on} gerufen, aber nein.',
  '{name} called Kemp’s on you: four {v}!': '{name} hat Kemp’s für dich gerufen: vier {v}!',
  '{name} called Kemp’s on you, but no.': '{name} hat Kemp’s für dich gerufen, aber nein.',
  'You stole from {on}: four {v}!': 'Du hast {on} beklaut: vier {v}!',
  'You tried to steal from {on}, but no.': 'Du wolltest {on} beklauen, aber nein.',
  '{name} stole from you: four {v}!': '{name} hat dich beklaut: vier {v}!',
  '{name} tried to steal from you, but no.': '{name} wollte dich beklauen, aber nein.',
  'Nothing to swap': 'Nichts zu tauschen',
  'Point!': 'Punkt!',
  'Your team wins': 'Dein Team gewinnt',
  '{team} win': '{team} gewinnen',
  'Point for {team}': 'Punkt für {team}',
  'The four of a kind': 'Der Vierling',
  'Deal again': 'Neu geben',
  Partner: 'Partner',
  'Swap a card of yours with one from the middle': 'Tausch eine deiner Karten mit einer aus der Mitte',
  Steal: 'Klauen',
  'Steal from {name}': '{name} beklauen',
  'Get four of a kind and signal your partner.': 'Sammle einen Vierling und gib deinem Partner ein Zeichen.',
  'Four players in two teams, each on their own phone in the same room. Partners sit opposite each other.':
    'Vier Spieler in zwei Teams, jeder auf dem eigenen Handy im selben Raum. Partner sitzen sich gegenüber.',
  'Before you start, each team agrees on a secret signal, like a wink or a tap on the nose.':
    'Vor dem Start macht jedes Team ein geheimes Zeichen aus, etwa ein Zwinkern oder ein Tippen an die Nase.',
  'All at once, swap cards from your hand with the middle, one for one. When nobody wants to swap, everyone taps Nothing to swap and four new cards come in.':
    'Alle gleichzeitig tauschen Karten aus der Hand mit der Mitte, eine gegen eine. Will keiner mehr tauschen, tippen alle auf Nichts zu tauschen und vier neue Karten kommen.',
  'Got four of a kind? Give your partner the signal without being seen. Your partner taps Kemp’s and your team scores.':
    'Vierling auf der Hand? Gib deinem Partner unbemerkt das Zeichen. Dein Partner tippt auf Kemp’s und dein Team punktet.',
  'Spot the other team’s signal? Tap Steal on the player you think has four of a kind. If you’re right, your team scores instead.':
    'Zeichen des anderen Teams erkannt? Tipp bei dem Spieler auf Klauen, der deiner Meinung nach einen Vierling hat. Liegst du richtig, punktet dein Team.',
  'A wrong call does nothing. After a point the cards are dealt again and the dealer moves on.':
    'Ein falscher Ruf hat keine Folgen. Nach einem Punkt wird neu gegeben und der Geber wechselt.',
  'First team to four points wins.': 'Das erste Team mit vier Punkten gewinnt.',
  // 3.7: games with private hands only for phones with sealed messages
  '{names} need the newest prost to play this game. Until they update, they can’t be dealt in.': '{names} brauchen das neueste prost für dieses Spiel. Bis sie aktualisieren, bekommen sie keine Karten.',
  // 3.8: room key checks
  'Two phones answered as the host of room {code}, so this phone stayed out. Join with the QR code or link from the host’s screen to be sure you reach the right phone.': 'Zwei Handys haben sich als Gastgeber von Raum {code} gemeldet, deshalb bleibt dieses Handy draußen. Tritt mit dem QR-Code oder Link vom Bildschirm des Gastgebers bei, dann landest du sicher beim richtigen Handy.',
  'The host locked the room, so no new phones can join.': 'Der Gastgeber hat den Raum abgeschlossen. Neue Handys können nicht beitreten.',
  'Safety code': 'Sicherheitscode',
  'The QR code and link carry it. Anyone who typed the room code can compare it with their screen.': 'QR-Code und Link enthalten ihn. Wer den Raumcode eingetippt hat, kann ihn mit dem eigenen Bildschirm vergleichen.',
  'Checked: you joined with the host’s QR code or link.': 'Geprüft: Du bist mit dem QR-Code oder Link des Gastgebers beigetreten.',
  'Compare it with the host’s screen. If it is different, leave the room.': 'Vergleiche ihn mit dem Bildschirm des Gastgebers. Wenn er anders ist, verlass den Raum.',
  'Another phone tried to take {name}’s seat. It was kept out.': 'Ein anderes Handy wollte den Platz von {name} übernehmen. Es wurde nicht reingelassen.',
  'Another phone claims this room on the rooms server. Phones that join with your QR code or link still reach only you; anyone who typed the code should check the safety code.': 'Ein anderes Handy beansprucht diesen Raum auf dem Raumserver. Wer mit deinem QR-Code oder Link beitritt, landet trotzdem nur bei dir. Wer den Code eingetippt hat, sollte den Sicherheitscode prüfen.',
  'Lock the room': 'Raum abschließen',
  'No new phones can join. Everyone in the room can still come back.': 'Neue Handys können nicht beitreten. Alle, die schon im Raum sind, kommen weiterhin zurück.',
};

export default phase3Live;
