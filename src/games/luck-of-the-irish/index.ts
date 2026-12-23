import { tx } from '../../i18n';
import { lazyGame } from '../lazy';
import type { GameDefinition } from '../types';
import { MIN_PLAYERS } from './logic';

const luckOfTheIrish: GameDefinition = {
  id: 'luck-of-the-irish',
  table: 'full',
  name: tx('Luck of the Irish'),
  emoji: '🪙',
  tagline: tx('Call the coin in the air. Miss, and it goes in the middle.'),
  color: 'var(--c-mint)',
  categories: ['party', 'quick'],
  minPlayers: MIN_PLAYERS,
  intensity: 1,
  explains: true,
  rules: [
    tx('Everyone has a coin. Before you start, agree on a penalty everyone is fine with.'),
    tx('The round’s starter flips a coin for the round: heads, everyone gets one flip; tails, two.'),
    tx('Then everyone flips in turn and calls heads or tails while the coin is in the air. Called right: you’re safe. No right call with your flips: your coin goes in the middle.'),
    tx('All or nothing: once your coin is in the middle you may try once more on the next flip. Right: you’re safe. Wrong: you lose the round.'),
    tx('Anyone who loses all or nothing takes the penalty. Otherwise a single coin in the middle loses; several play on among themselves until one is left. No coin in the middle: nobody loses this round.'),
    tx('The unlucky player starts the next round. Play as many rounds as you like.'),
  ],
  component: lazyGame(() => import('./LuckOfTheIrish')),
};

export default luckOfTheIrish;
