import { tx } from '../../i18n';
import { lazyGame } from '../lazy';
import type { GameDefinition } from '../types';

const crossOut: GameDefinition = {
  id: 'cross-out',
  table: 'clean',
  name: tx('Cross Out'),
  emoji: '❌',
  tagline: tx('Call a number, cross out fast.'),
  color: 'var(--c-orange)',
  categories: ['party', 'quick'],
  minPlayers: 2,
  minutes: [10, 20],
  rules: [
    tx('Everyone has a grid of tiles. Above it lies a board with the numbers mixed up.'),
    tx('The caller picks a number that isn’t circled yet.'),
    tx('While the others look for it on the board, the caller crosses out tiles: an X drawn in each.'),
    tx('Whoever finds the number draws a ring round it. That stops the caller, and the finder calls next.'),
    tx('One finger only. A tap never counts, and a wrong ring makes you wait a moment.'),
    tx('Whoever crosses out their whole grid first wins.'),
  ],
  online: lazyGame(() => import('./CrossOut')),
  phones: tx('Every phone'),
};

export default crossOut;
