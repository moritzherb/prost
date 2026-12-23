import { tx } from '../../i18n';
import { lazyGame } from '../lazy';
import type { GameDefinition } from '../types';

const twentyWords: GameDefinition = {
  id: 'twenty-words',
  name: tx('20 Words or Less'),
  emoji: '💬',
  tagline: tx('Seven answers, twenty one-word hints, not one more.'),
  color: 'var(--c-blue)',
  categories: ['party', 'quick'],
  minPlayers: 2,
  maxPlayers: 2,
  picksPlayers: true,
  minutes: [10, 20],
  explains: true,
  rules: [
    tx('Two players: one gives hints, the other guesses. Then you swap.'),
    tx('The hint giver types seven secret answers. They’re guessed in that order.'),
    tx('Each hint is one word, said out loud. A hint can’t be used twice in a round, and it can’t be the answer.'),
    tx('After each hint the partner guesses. Right: on to the next answer. Wrong: another hint.'),
    tx('You have 20 hints for all seven. Needing a 21st loses the round.'),
    tx('After both rounds, whoever needed fewer hints as the hint giver wins. The same number is a draw.'),
  ],
  component: lazyGame(() => import('./TwentyWords')),
};

export default twentyWords;
