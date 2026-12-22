import { tx } from '../../i18n';
import { lazyGame } from '../lazy';
import type { GameDefinition } from '../types';
import { PLAYERS } from './logic';

const sixStack: GameDefinition = {
  id: 'six-stack',
  table: 'full',
  name: tx('Six Stack'),
  emoji: '🗂️',
  tagline: tx('Six piles, four of a kind each. First to finish wins.'),
  color: 'var(--c-yellow)',
  categories: ['cards'],
  minPlayers: PLAYERS,
  maxPlayers: PLAYERS,
  minutes: [5, 15],
  explains: true,
  needs: [tx('Every player’s phone')],
  rules: [
    tx('Two players, each on their own phone in the same room. One 52-card deck.'),
    tx('Four cards go in the middle. The rest are split between you: six piles of four each.'),
    tx('Pick up one of your piles. When you’re both ready, the four middle cards turn face up.'),
    tx('At the same time, swap cards from your pile with the middle, one for one, as fast as you can.'),
    tx('When your pile is four of a kind it’s done and goes face up. Pick up the next one.'),
    tx('First to finish all six piles wins.'),
  ],
  online: lazyGame(() => import('./SixStack')),
};

export default sixStack;
