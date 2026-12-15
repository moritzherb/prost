import { tx } from '../../i18n';
import { lazyGame } from '../lazy';
import type { GameDefinition } from '../types';

const megaTicTacToe: GameDefinition = {
  id: 'mega-ttt',
  table: 'clean',
  name: tx('Mega Tic Tac Toe'),
  emoji: '#️⃣',
  tagline: tx('Nine little boards in a big one. Every move picks where the other plays next.'),
  color: 'var(--c-blue)',
  categories: ['quick'],
  minPlayers: 2,
  maxPlayers: 2,
  picksPlayers: true,
  minutes: [10, 20],
  rules: [
    tx('Nine small boards make one big board. X starts and plays anywhere.'),
    tx('Where you play in a small board sends the other player to the small board in that same place: top right corner, top right board.'),
    tx('Three in a row in a small board wins it: a big X or O, and nobody plays there any more. Full without three in a row, it’s nobody’s.'),
    tx('Sent to a board that’s won or full: play in any open board.'),
    tx('Three small boards in a row win the game. The loser starts the next one.'),
  ],
  component: lazyGame(() => import('./MegaTicTacToe')),
};

export default megaTicTacToe;
