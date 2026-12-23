import { tx } from '../../i18n';
import { lazyGame } from '../lazy';
import type { GameDefinition } from '../types';

const war: GameDefinition = {
  id: 'war',
  table: 'full',
  name: tx('War'),
  emoji: '⚔️',
  tagline: tx('Flip, compare, the higher card takes both.'),
  color: 'var(--c-red)',
  categories: ['cards', 'quick'],
  minPlayers: 2,
  maxPlayers: 2,
  picksPlayers: true,
  minutes: [10, 30],
  explains: true,
  rules: [
    tx('Two players. The deck is split: 26 cards each, face down.'),
    tx('Both flip their top card. The higher card takes both. Ace is high, 2 is low.'),
    tx('A tie is war: each puts three cards face down and one face up. The higher face-up card takes everything on the table. Another tie, another war.'),
    tx('Won cards are shuffled and used once your pile runs out.'),
    tx('If you can’t put down a whole war, you lose. Whoever ends up with all 52 cards wins.'),
    tx('Flip for both turns a card over for each player, when you’d rather not tap so much.'),
  ],
  component: lazyGame(() => import('./War')),
};

export default war;
