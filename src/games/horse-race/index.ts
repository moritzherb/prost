import { tx } from '../../i18n';
import { lazyGame } from '../lazy';
import type { GameDefinition } from '../types';

const horseRace: GameDefinition = {
  id: 'horse-race',
  name: tx('Horse Race'),
  emoji: '🏇',
  tagline: tx('Bet on an Ace. Pray it gallops.'),
  color: '#a5a5a5',
  cardBack: '#3c6b35',
  categories: ['cards', 'party', 'quick'],
  minPlayers: 2,
  intensity: 2,
  explains: true,
  rules: [
    tx('The four Aces are the horses, side by side at the start. Next to the track lies one face-down card per row (you pick how many rows).'),
    tx('Everyone bets on a suit (its Ace is your horse) and stakes a number of sips on it.'),
    tx('Turn over the rest of the deck card by card. Each card moves the Ace of its suit up one row.'),
    tx('The first Ace into a row turns that row’s side card over, and the Ace of its suit moves up too, before the next card from the deck.'),
    tx('Whoever bet on the Ace that turned the side card over gives out sips: as many as the row number.'),
    tx('The first Ace past the top row wins. Its backers give out twice the sips they staked; everyone else drinks their stake.'),
    tx('An Ace nobody bet on doesn’t win: it’s through, and the race goes on until an Ace somebody bet on crosses the line.'),
    tx('If the deck runs out before that, the turned cards are shuffled and the race goes on.'),
    tx('Premium: a track of 3 to 12 rows with fewer side cards, Championship (3 or 5 races for points), Mystery Race (side cards that boost, send back or stop an Ace), points instead of sips and a highest stake.'),
  ],
  component: lazyGame(() => import('./HorseRace')),
};

export default horseRace;
