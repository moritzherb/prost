import { tx } from '../../i18n';
import { lazyGame } from '../lazy';
import type { GameDefinition } from '../types';
import { MAX_PLAYERS, MIN_PLAYERS } from './logic';

const kingsCorner: GameDefinition = {
  id: 'kings-corner',
  table: 'full',
  name: tx('King’s Corner'),
  emoji: '👑',
  tagline: tx('Build down in alternating colours. First empty hand wins.'),
  color: 'var(--c-indigo)',
  categories: ['cards'],
  minPlayers: MIN_PLAYERS,
  maxPlayers: MAX_PLAYERS,
  minutes: [15, 30],
  explains: true,
  needs: [tx('Every player’s phone')],
  rules: [
    tx('Everyone joins the same room on their own phone. One 52-card deck, 2 to 4 players, seven cards each.'),
    tx('Four cards are laid face up around the deck, one on each side. The corners start empty.'),
    tx('At the start of your turn you draw a card from the deck.'),
    tx('Play as many cards as you like, building down in alternating colours: a red 6 goes on a black 7. Ace is lowest.'),
    tx('You can move a whole pile onto another pile if its bottom card fits there.'),
    tx('Only a King can open a corner. Any card can fill an empty side.'),
    tx('End your turn when you can’t or don’t want to play. The first player to empty their hand wins.'),
  ],
  online: lazyGame(() => import('./KingsCorner')),
};

export default kingsCorner;
