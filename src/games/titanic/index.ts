import { tx } from '../../i18n';
import { lazyGame } from '../lazy';
import type { GameDefinition } from '../types';

const titanic: GameDefinition = {
  id: 'titanic',
  table: 'full',
  name: tx('Titanic'),
  emoji: '🚢',
  tagline: tx('Pour in the shot. Don’t sink it.'),
  color: 'var(--c-blue)',
  categories: ['pregame', 'party', 'quick'],
  minPlayers: 2,
  minutes: [5, 15],
  rules: [
    tx('Fill a pint glass and float an empty shot glass in it. Or play it right here on the screen.'),
    tx('Take turns pouring into the shot glass: hold the button, as much or as little as you dare.'),
    tx('Whoever sinks the shot glass chugs the whole drink.'),
    tx('Or fill a glass to the brim: whoever makes it spill drinks.'),
    tx('Another way to end it: when it sinks, everyone runs to touch a door. The last one there finishes the glass.'),
  ],
  component: lazyGame(() => import('./Titanic')),
};

export default titanic;
