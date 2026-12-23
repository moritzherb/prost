import { tx } from '../../i18n';
import { lazyGame } from '../lazy';
import type { GameDefinition } from '../types';
import { MAX_PLAYERS, MIN_PLAYERS } from './logic';

const doubleTrouble: GameDefinition = {
  id: 'double-trouble',
  table: 'full',
  name: tx('Double Trouble'),
  emoji: '🎯',
  tagline: tx('36 squares. You write the rules.'),
  color: 'var(--c-orange)',
  categories: ['dice', 'party'],
  minPlayers: MIN_PLAYERS,
  maxPlayers: MAX_PLAYERS,
  minutes: [20, 45],
  explains: true,
  rules: [
    tx('The board has 6 × 6 squares; rows and columns are numbered 1 to 6. All squares start empty.'),
    tx('On your turn roll the die twice: the first roll picks the row, the second the column.'),
    tx('An empty square: make up a rule and write it in. The next player is on.'),
    tx('A square with a rule: do what it says.'),
    tx('The game ends when all 36 squares have a rule.'),
  ],
  component: lazyGame(() => import('./DoubleTrouble')),
};

export default doubleTrouble;
