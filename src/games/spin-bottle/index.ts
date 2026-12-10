import { tx } from '../../i18n';
import type { GameDefinition } from '../types';
import SpinBottle, { SpinBottleOnline } from './SpinBottle';

const spinBottle: GameDefinition = {
  id: 'spin-bottle',
  table: 'full',
  name: tx('Spin the Bottle'),
  emoji: '🍾',
  tagline: tx('Round and round, and it stops on…'),
  color: 'var(--c-mint)',
  categories: ['quick', 'party'],
  minPlayers: 3,
  minutes: [5, 30],
  rules: [
    tx('Everyone sits in the circle on the screen.'),
    tx('The first player spins the bottle.'),
    tx('Whoever it points at is up: you decide together what that means (a dare, a question, a sip).'),
    tx('Then that player spins. It never lands on the one who spun.'),
    tx('Play a set number of spins, or as long as you like and tap Finish.'),
  ],
  component: SpinBottle,
  online: SpinBottleOnline,
  phones: tx('Also on every phone'),
};

export default spinBottle;
