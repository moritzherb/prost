import { tx } from '../../i18n';
import { lazyGame } from '../lazy';
import type { GameDefinition } from '../types';

const pairs: GameDefinition = {
  id: 'pairs',
  name: tx('Pairs'),
  emoji: '🃏',
  tagline: tx('Remember where they lie. Turn over two that match.'),
  color: 'var(--c-lilac)',
  categories: ['cards', 'quick'],
  minPlayers: 1,
  maxPlayers: 2,
  picksPlayers: true,
  playersOptional: true,
  table: 'clean',
  minutes: [10, 20],
  explains: true,
  rules: [
    tx('All 52 cards lie face down in a grid.'),
    tx('On your turn turn over two cards. Same rank and same colour is a pair: 7 of hearts and 7 of diamonds, say.'),
    tx('A pair is yours and leaves the board, and you go again. No pair: they turn back and it’s the other player’s turn.'),
    tx('When the board is empty, whoever has the most pairs wins.'),
    tx('Solo: clear the board alone in as few turns as you can. Turns and time are counted, and your best result is kept on this phone.'),
    tx('Harder: play with two decks (104 cards), or look for four of a kind instead of pairs: four cards of the same rank, any suit.'),
  ],
  component: lazyGame(() => import('./Pairs')),
};

export default pairs;
