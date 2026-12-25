import { tx } from '../../i18n';
import { lazyGame } from '../lazy';
import type { GameDefinition } from '../types';

const schweinerei: GameDefinition = {
  id: 'schweinerei',
  table: 'full',
  name: tx('Pigs'),
  emoji: '🐷',
  tagline: tx('Two little pigs. Know when to stop.'),
  color: 'var(--c-pink)',
  categories: ['dice', 'party', 'quick'],
  minPlayers: 2,
  minutes: [15, 30],
  explains: true,
  rules: [
    tx('Throw the two little pigs. How they land scores. Keep throwing to add up your turn, or put the points in the pen and hand on.'),
    tx('How one pig can land: on its side (0), on its back (5), standing (5), on its snout (10), on snout and ear (15). Two pigs add up: a mixed double.'),
    tx('Both on the same side: 1 point. On different sides (one with the dot up, one without): pig out! This turn’s points are gone. On your turn’s first throw it’s just 0 points: throw again.'),
    tx('Both the same is a double and counts four times: back or standing 20, snout 40, snout and ear 60.'),
    tx('The pigs touch (about 1 throw in 100): every point you collected is gone. One lands on top of the other: all your points are gone too.'),
    tx('Every turn has a bonus throw, e.g. 3 × on the back: get that many pigs that way within your turn and its bonus points are added.'),
    tx('How often a pig lands each way: on its side 65 %, on its back 22 %, standing 9 %, on its snout 3 %, on snout and ear 0.6 %.'),
    tx('Pick 5, 10, 15 or 20 rounds at the start; everyone throws once a round. After the last round, the most points win (level: you win together).'),
    tx('Dice mode: play with one or two dice instead of the pigs. Roll as often as you like to add up your turn, or bank it.'),
    tx('A 1 (with two dice: a 1 on either die) loses the points of this turn and ends it; banked points are never lost. Any other roll adds the dice’s sum.'),
    tx('Dice mode also lasts the rounds picked at the start: after the last one, the most points win.'),
  ],
  component: lazyGame(() => import('./Schweinerei')),
};

export default schweinerei;
