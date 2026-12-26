import { tx } from '../../i18n';
import { lazyGame } from '../lazy';
import type { GameDefinition } from '../types';
import { MIN_PLAYERS } from './logic';

const readySteadyGo: GameDefinition = {
  id: 'ready-steady-go',
  // The boxes and the die are the game: a clean table would change nothing.
  table: 'full',
  name: tx('Ready Steady Go'),
  emoji: '🎲',
  tagline: tx('Three sixes: one chooses, one buys, one drinks.'),
  color: 'var(--c-teal)',
  categories: ['dice', 'party', 'quick'],
  minPlayers: MIN_PLAYERS,
  intensity: 2,
  explains: true,
  rules: [
    tx('Take turns rolling one die, round to the left.'),
    tx('The first 6 of the round chooses a drink, the second 6 buys it, the third 6 drinks it.'),
    tx('One player can get more than one of these, even all three.'),
    tx('After the third 6 the roles are cleared and a new round starts.'),
    tx('Nobody wins: play as many rounds as you like.'),
  ],
  component: lazyGame(() => import('./ReadySteadyGo')),
};

export default readySteadyGo;
