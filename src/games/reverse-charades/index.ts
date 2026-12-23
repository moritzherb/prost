import { tx } from '../../i18n';
import { lazyGame } from '../lazy';
import type { GameDefinition } from '../types';
import { MAX_PLAYERS, MIN_PLAYERS } from './logic';

const reverseCharades: GameDefinition = {
  id: 'reverse-charades',
  table: 'full',
  name: tx('Reverse Charades'),
  emoji: '🎭',
  tagline: tx('One guesses, the whole team acts.'),
  color: 'var(--c-pink)',
  categories: ['party', 'teams'],
  minPlayers: MIN_PLAYERS,
  maxPlayers: MAX_PLAYERS,
  minutes: [20, 40],
  explains: true,
  rules: [
    tx('Two teams. Everyone types in words first, one after the other, without the others looking.'),
    tx('On a turn one player of the team guesses, and the rest of the team acts the word out together. The guesser never sees the screen.'),
    tx('30 seconds a turn: get as many words as you can. Each word guessed is a point.'),
    tx('No skipping, no pointing, no spelling.'),
    tx('The teams take turns, and the guesser changes every turn.'),
    // 11 = TARGET (written out: rules are translated as whole sentences).
    tx('The first team to 11 points wins.'),
  ],
  component: lazyGame(() => import('./ReverseCharades')),
};

export default reverseCharades;
