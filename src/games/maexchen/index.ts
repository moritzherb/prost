import { tx } from '../../i18n';
import { lazyGame } from '../lazy';
import type { GameDefinition } from '../types';

const maexchen: GameDefinition = {
  id: 'maexchen',
  table: 'clean',
  name: tx('Max und Moritz'),
  emoji: '🤥',
  tagline: tx('Two dice, one cup, a lot of lying.'),
  color: 'var(--c-yellow)',
  categories: ['dice', 'party', 'pregame'],
  minPlayers: 2,
  minutes: [10, 20],
  explains: true,
  rules: [
    tx('Two dice under a cup on a beer mat. The phone is the cup: it goes round to the left.'),
    tx('The higher die counts first: 6 and 3 is 63. From low to high: 31, 32, 41 … 65, then the doubles 11 … 66, and the Max (2 and 1) beats everything.'),
    tx('Shake, look under the cup (or don’t) and announce a value. It has to beat the one before, and it may be a lie.'),
    tx('Once you’ve looked, you may shake one more time, blind: then no more looking, you have to announce something anyway.'),
    tx('The next player believes it and shakes again (and has to announce even higher), or lifts the cup.'),
    tx('Lifted: if the dice show at least what was announced, the one who lifted loses the round. If not, the liar loses it.'),
    tx('A Max can’t be beaten, so the next player has to lift the cup.'),
    tx('Whoever drank starts the next round.'),
  ],
  component: lazyGame(() => import('./Maexchen')),
};

export default maexchen;
