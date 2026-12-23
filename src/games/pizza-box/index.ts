import { tx } from '../../i18n';
import { lazyGame } from '../lazy';
import type { GameDefinition } from '../types';
import { MAX_PLAYERS, MIN_PLAYERS } from './logic';

const pizzaBox: GameDefinition = {
  id: 'pizza-box',
  table: 'full',
  name: tx('Pizza Box'),
  emoji: '🍕',
  tagline: tx('Throw the coin, write the rules, live with them.'),
  color: 'var(--c-orange)',
  categories: ['party', 'pregame'],
  minPlayers: MIN_PLAYERS,
  maxPlayers: MAX_PLAYERS,
  minutes: [15, 40],
  explains: true,
  rules: [
    tx('Take turns throwing the coin into the pizza box: hold it, swing and let go. It always stays in the box.'),
    tx('Lands on an empty part of the floor: draw a circle round the coin and write a rule for it.'),
    tx('Lands inside a circle: do what that rule says.'),
    tx('Tap a circle to read its rule.'),
    tx('The game ends when the box is full of circles, or when 12 throws in a row hit a circle.'),
  ],
  component: lazyGame(() => import('./PizzaBox')),
};

export default pizzaBox;
