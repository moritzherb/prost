import { tx } from '../../i18n';
import type { GameDefinition } from '../types';
import SpinBottle from './SpinBottle';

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
  ],
  component: SpinBottle,
};

export default spinBottle;
