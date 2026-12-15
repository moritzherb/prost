import { tx } from '../../i18n';
import { lazyGame } from '../lazy';
import type { GameDefinition } from '../types';

const diceRoulette: GameDefinition = {
  id: 'dice-roulette',
  table: 'full',
  name: tx('Dice Roulette'),
  emoji: '🎲',
  tagline: tx('Six cups, one die. Fill it or drink it.'),
  color: 'var(--c-red)',
  categories: ['dice', 'party', 'quick'],
  minPlayers: 2,
  minutes: [10, 30],
  rules: [
    tx('Put six cups on the table, numbered 1 to 6. They start empty.'),
    tx('Take turns: tap Roll.'),
    tx('The cup with that number is empty: fill it, with as much as you like.'),
    tx('It’s full: drink it. Now it’s empty again, and you roll again until you hit an empty cup.'),
    tx('Play as many rounds as you like.'),
    tx('Or play “clean table”: all six cups start full, empty ones are skipped, and whoever empties the last cup ends the game.'),
  ],
  component: lazyGame(() => import('./DiceRoulette')),
};

export default diceRoulette;
