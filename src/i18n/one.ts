/**
 * Counted texts with a singular of their own: translate() takes these when {n} is 1, so no
 * screen says "1 cards". A new text with {n} that can really be 1 belongs here.
 */
export const ONE: Record<string, { en: string; de: string }> = {
  '{n} cards': { en: '1 card', de: '1 Karte' },
  '{n} games': { en: '1 game', de: '1 Spiel' },
  '{n} players': { en: '1 player', de: '1 Spieler' },
  '{n} packs': { en: '1 pack', de: '1 Paket' },
  '{n} points': { en: '1 point', de: '1 Punkt' },
  '{n} pts': { en: '1 pt', de: '1 P.' },
  '{n} tricks': { en: '1 trick', de: '1 Stich' },
  '{n} lives': { en: '1 life', de: '1 Leben' },
  '{n} lives lost': { en: '1 life lost', de: '1 Leben verloren' },
  '{n} penalty points': { en: '1 penalty point', de: '1 Strafpunkt' },
  '{n} seconds left': { en: '1 second left', de: 'noch 1 Sekunde' },
  '{n} looks unlocked': { en: '1 look unlocked', de: '1 Look freigeschaltet' },
  'Claim {n} rewards': { en: 'Claim 1 reward', de: '1 Belohnung abholen' },
  '{name}: {n} cards': { en: '{name}: 1 card', de: '{name}: 1 Karte' },
  '{n} cards in the middle': { en: '1 card in the middle', de: '1 Karte in der Mitte' },
  'Your pile: {n} cards': { en: 'Your pile: 1 card', de: 'Dein Stapel: 1 Karte' },
  'Stock: {n} cards': { en: 'Stock: 1 card', de: 'Stapel: 1 Karte' },
  '{n} cards left': { en: '1 card left', de: 'noch 1 Karte' },
  'Best: {n} cards left': { en: 'Best: 1 card left', de: 'Bestes: 1 Karte übrig' },
  '{n} cards were left in the pile.': { en: '1 card was left in the pile.', de: '1 Karte war noch im Stapel.' },
  '{n} cards played': { en: '1 card played', de: '1 Karte gespielt' },
  '{n} cards drawn.': { en: '1 card drawn.', de: '1 Karte gezogen.' },
  'Next round: {n} cards': { en: 'Next round: 1 card', de: 'Nächste Runde: 1 Karte' },
  'Pick {n} cards': { en: 'Pick 1 card', de: 'Wähl 1 Karte' },
  '{from} gives {to} {n} cards.': { en: '{from} gives {to} 1 card.', de: '{from} gibt {to} 1 Karte.' },
  '{name} takes the pile ({n} cards).': { en: '{name} takes the pile (1 card).', de: '{name} nimmt den Ablagestapel auf (1 Karte).' },
  'A face card: answer it, {n} tries': { en: 'A face card: answer it, 1 try', de: 'Ein Bild: Antworte, 1 Versuch' },
  '{name} has {n} tries': { en: '{name} has 1 try', de: '{name} hat 1 Versuch' },
};
