import { tx } from '../../i18n';
import { lazyGame } from '../lazy';
import type { GameDefinition } from '../types';
import { MAX_PLAYERS, MIN_PLAYERS } from './logic';

const twentyOne: GameDefinition = {
  id: 'twenty-one',
  table: 'full',
  name: tx('21'),
  emoji: '🎰',
  tagline: tx('Get close to 21. First to five rounds wins.'),
  color: 'var(--c-red)',
  categories: ['cards', 'party'],
  minPlayers: MIN_PLAYERS,
  maxPlayers: MAX_PLAYERS,
  minutes: [15, 30],
  explains: true,
  needs: [tx('Every player’s phone')],
  rules: [
    tx('Everyone joins the same room on their own phone. One deck, 3 to 7 players. One of you is the dealer.'),
    tx('Everyone gets two cards. Only you see yours.'),
    tx('Number cards count their value, Jack, Queen and King count 10. An Ace counts 11, or 1 if 11 would take you over 21.'),
    tx('On your turn: take another card, stay, or fold.'),
    tx('Over 21 and you’re bust.'),
    tx('The dealer plays last: they take cards while they have 16 or less.'),
    tx('Closest to 21 without going over wins the round. Ties: everyone tied gets a win.'),
    tx('If everyone else folds or goes bust, the dealer wins unless they bust too.'),
    tx('First to five round wins takes the game.'),
  ],
  online: lazyGame(() => import('./TwentyOne')),
};

export default twentyOne;
