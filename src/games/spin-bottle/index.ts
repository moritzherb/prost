import { tx } from '../../i18n';
import { lazyGame } from '../lazy';
import type { GameDefinition } from '../types';

const spinBottle: GameDefinition = {
  id: 'spin-bottle',
  table: 'full',
  name: tx('Spin the Bottle'),
  emoji: '🍾',
  tagline: tx('Round and round, and it stops on…'),
  color: 'var(--c-mint)',
  categories: ['quick', 'party'],
  minPlayers: 1,
  minutes: [5, 30],
  rules: [
    tx('Sit round the phone and tap Spin.'),
    tx('Whoever the bottle points at is up: you decide together what that means (a dare, a question, a sip).'),
    tx('With Things to do (Premium), the bottle gives them a question, a dare or a task instead.'),
  ],
  component: lazyGame(() => import('./SpinBottle')),
};

export default spinBottle;
