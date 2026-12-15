import { tx } from '../../i18n';
import { lazyGame } from '../lazy';
import type { GameDefinition } from '../types';
import { PLAYERS } from './logic';

const kemps: GameDefinition = {
  id: 'kemps',
  table: 'full',
  name: tx('Kemp’s'),
  emoji: '🤫',
  tagline: tx('Get four of a kind and signal your partner.'),
  color: 'var(--c-indigo)',
  categories: ['cards', 'party'],
  minPlayers: PLAYERS,
  maxPlayers: PLAYERS,
  minutes: [10, 30],
  explains: true,
  needs: [tx('Every player’s phone')],
  rules: [
    tx('Four players in two teams, each on their own phone in the same room. Partners sit opposite each other.'),
    tx('Before you start, each team agrees on a secret signal, like a wink or a tap on the nose.'),
    tx('Everyone gets four cards and four cards go face up in the middle.'),
    tx('All at once, swap cards from your hand with the middle, one for one. When nobody wants to swap, everyone taps Nothing to swap and four new cards come in.'),
    tx('Got four of a kind? Give your partner the signal without being seen. Your partner taps Kemp’s and your team scores.'),
    tx('Spot the other team’s signal? Tap Steal on the player you think has four of a kind. If you’re right, your team scores instead.'),
    tx('A wrong call does nothing. After a point the cards are dealt again and the dealer moves on.'),
    tx('First team to four points wins.'),
  ],
  online: lazyGame(() => import('./Kemps')),
};

export default kemps;
