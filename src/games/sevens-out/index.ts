import { tx } from '../../i18n';
import { lazyGame } from '../lazy';
import type { GameDefinition } from '../types';
import { MAX_PLAYERS, MIN_PLAYERS } from './logic';

const sevensOut: GameDefinition = {
  id: 'sevens-out',
  name: tx('Sevens Out'),
  emoji: '🎲',
  tagline: tx('Roll on, until the seven banks it.'),
  color: 'var(--c-mint)',
  categories: ['dice', 'quick'],
  minPlayers: MIN_PLAYERS,
  maxPlayers: MAX_PLAYERS,
  minutes: [15, 30],
  explains: true,
  rules: [
    tx('Two dice. On your turn roll as often as you like: every roll adds to your turn.'),
    tx('A roll counts the sum of the two dice. A double counts twice its sum: two 4s are 16.'),
    tx('A 7 adds nothing: it banks the points you had before it, and your turn is over.'),
    tx('You may also bank your turn’s points yourself, before a 7 comes.'),
    // 500 = TARGET (written out: rules are translated as whole sentences).
    tx('First to 500 banked points wins.'),
  ],
  component: lazyGame(() => import('./SevensOut')),
};

export default sevensOut;
