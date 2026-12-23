import { tx } from '../../i18n';
import { lazyGame } from '../lazy';
import type { GameDefinition } from '../types';
import { MAX_PLAYERS, MIN_PLAYERS } from './logic';

const pizzaBox: GameDefinition = {
  id: 'pizza-box',
  name: tx('Pizza Box'),
  emoji: '🍕',
  tagline: tx('Flick the coin, write the rules, live with them.'),
  color: 'var(--c-orange)',
  categories: ['party', 'pregame'],
  minPlayers: MIN_PLAYERS,
  maxPlayers: MAX_PLAYERS,
  minutes: [15, 40],
  explains: true,
  rules: [
    tx('Take turns flicking the coin onto the pizza box: swipe it up and let go.'),
    tx('Lands on an empty part of the box: a circle goes there and you write a rule in it.'),
    tx('Lands inside a circle: do what that rule says.'),
    tx('Misses the box or slides off: you miss your next turn.'),
    tx('Too close to a circle for a new one: nothing happens, next player.'),
    tx('The game ends when no new circle fits on the box.'),
  ],
  component: lazyGame(() => import('./PizzaBox')),
};

export default pizzaBox;
