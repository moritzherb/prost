import { tx } from '../../i18n';
import { lazyGame } from '../lazy';
import type { GameDefinition } from '../types';

const whoDrinks: GameDefinition = {
  id: 'who-drinks',
  table: 'full',
  name: tx('Who Drinks?'),
  emoji: '🎰',
  tagline: tx('Spin it. Someone’s getting wrecked.'),
  color: 'var(--c-orange)',
  categories: ['quick', 'pregame', 'party'],
  minPlayers: 2,
  intensity: 2,
  rules: [
    tx('Hit SPIN.'),
    tx('The wheel lands on someone.'),
    tx('That person does whatever the screen says.'),
    tx('Tap a name to count a sip for the ones the wheel can’t know (handed out, lost a little game).'),
    tx('No arguing with the machine.'),
  ],
  component: lazyGame(() => import('./WhoDrinks')),
};

export default whoDrinks;
