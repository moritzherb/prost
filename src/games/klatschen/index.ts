import { tx } from '../../i18n';
import { lazyGame } from '../lazy';
import type { GameDefinition } from '../types';

const klatschen: GameDefinition = {
  id: 'klatschen',
  name: tx('Rulebreaker'),
  emoji: '👏',
  tagline: tx('Never say drink. Kip.'),
  color: 'var(--c-orange)',
  categories: ['cards', 'party', 'pregame'],
  minPlayers: 2,
  intensity: 3,
  explains: true,
  rules: [
    tx('60 task cards lie face down in a stack, an empty glass next to it. Round the table, everyone slaps the stack in turn: the top card flies off, do what it says.'),
    tx('Three rules hold all game long: never say “drink” (say “kip” instead), only hold your glass in your left hand, no swearing. Whoever breaks one kips 1.'),
    tx('“Kip” means drink: “kip 2” is two sips.'),
    tx('There are 4 kip glass cards. Each one: pour a splash from your glass into the one in the middle.'),
    tx('Whoever draws the 4th kip glass kips the whole glass in the middle, and the game is over.'),
  ],
  component: lazyGame(() => import('./Klatschen')),
};

export default klatschen;
