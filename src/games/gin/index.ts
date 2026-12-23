import { tx } from '../../i18n';
import { lazyGame } from '../lazy';
import type { GameDefinition } from '../types';
import { MAX_PLAYERS, MIN_PLAYERS } from './logic';

const gin: GameDefinition = {
  id: 'gin',
  table: 'full',
  name: tx('Gin'),
  emoji: '🍸',
  tagline: tx('Seven cards, all in melds. Call Gin first.'),
  color: 'var(--c-lilac)',
  categories: ['cards'],
  minPlayers: MIN_PLAYERS,
  maxPlayers: MAX_PLAYERS,
  minutes: [10, 25],
  explains: true,
  needs: [tx('Every player’s phone')],
  rules: [
    tx('Everyone joins the same room on their own phone. One 52-card deck, 2 to 6 players, seven cards each.'),
    tx('On your turn draw one card, from the deck or the top of the discard pile, then discard one.'),
    tx('A meld is 3 or 4 cards of the same value, or 3 or more cards in a row in one suit.'),
    tx('Ace can be high or low, but not both: K, A, 2 is not a run.'),
    tx('A card counts in only one meld. All seven in one run also counts.'),
    tx('When all seven cards in your hand form melds after you discard, call Gin. You win.'),
    tx('When the deck runs out, the discard pile is shuffled into a new deck. Its top card stays.'),
  ],
  online: lazyGame(() => import('./Gin')),
};

export default gin;
