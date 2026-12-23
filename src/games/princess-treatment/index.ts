import { tx } from '../../i18n';
import { lazyGame } from '../lazy';
import type { GameDefinition } from '../types';

const princessTreatment: GameDefinition = {
  id: 'princess-treatment',
  table: 'clean',
  name: tx('Princess/King Treatment'),
  emoji: '👸',
  tagline: tx('Bare Minimum or Princess Treatment? One tap settles it.'),
  color: '#ffb81c',
  categories: ['party', 'pregame', 'quick'],
  minPlayers: 3,
  playersOptional: true,
  minutes: [10, 20],
  explains: true,
  rules: [
    tx('A card shows something someone does for you. The one whose turn it is reads it out.'),
    tx('Talk it over, then tap once for the whole table: just the Bare Minimum, or real Princess (or King) Treatment?'),
    tx('Next card, next reader, until the cards run out.'),
  ],
  component: lazyGame(() => import('./Treatment')),
};

export default princessTreatment;
