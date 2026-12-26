import { tx } from '../../i18n';
import { lazyGame } from '../lazy';
import type { GameDefinition } from '../types';
import { MAX_PLAYERS, MIN_PLAYERS } from './logic';

const lowTide: GameDefinition = {
  id: 'low-tide',
  table: 'full',
  name: tx('Low Tide'),
  emoji: '🐚',
  tagline: tx('Twelve face-down cards each. Swap the wet ones away; the driest beach wins.'),
  color: 'var(--c-teal)',
  cardBack: '#17597f',
  categories: ['cards'],
  minPlayers: MIN_PLAYERS,
  maxPlayers: MAX_PLAYERS,
  minutes: [20, 40],
  explains: true,
  rules: [
    tx('Everyone gets twelve face-down cards, three rows of four: your beach. The number on a card is how much water stands on it, from 1 to 12. Sand is 0, a shell takes 1 off, a pearl 2.'),
    tx('First everyone turns over two of their own cards. Whoever has the most water starts.'),
    tx('On your turn, take the top card of the pile or of the stock. Swap it for any card of your beach; the old one goes on the pile. A card from the stock can also go straight on the pile, but then you turn over one of your cards.'),
    tx('Three open cards with the same number in a column: the tide takes them, and the column counts nothing.'),
    tx('When someone has no face-down card left, everyone else gets one more turn. Then all cards are turned over and counted.'),
    tx('Whoever ended the round has to be the driest alone, or their points count double. They start the next round.'),
    tx('The game ends when someone reaches 100 points. The fewest points win.'),
  ],
  component: lazyGame(() => import('./LowTide')),
  online: lazyGame(() => import('./LowTideOnline')),
};

export default lowTide;
