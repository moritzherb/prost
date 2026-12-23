import { tx } from '../../i18n';
import { lazyGame } from '../lazy';
import type { GameDefinition } from '../types';
import { MAX_PLAYERS, MIN_PLAYERS } from './logic';

const elevens: GameDefinition = {
  id: 'elevens',
  table: 'full',
  name: tx('Elevens'),
  emoji: '🃏',
  tagline: tx('Make 11 from the middle. Most cards wins.'),
  color: 'var(--c-teal)',
  categories: ['cards'],
  minPlayers: MIN_PLAYERS,
  maxPlayers: MAX_PLAYERS,
  minutes: [10, 25],
  explains: true,
  needs: [tx('Every player’s phone')],
  rules: [
    tx('Everyone joins the same room on their own phone. One 52-card deck, 2 to 5 players.'),
    tx('Everyone gets four cards and four cards go face up in the middle.'),
    tx('On your turn play one card. Take middle cards that add up to 11 with it. Ace counts 1.'),
    tx('A Queen takes one Queen, a King takes one King.'),
    tx('A Jack takes every card in the middle.'),
    tx('If you can’t or won’t take anything, your card stays in the middle.'),
    tx('When everyone’s hand is empty, deal four more each. Cards left in the middle at the end go to nobody.'),
    tx('Whoever took the most cards wins.'),
  ],
  online: lazyGame(() => import('./Elevens')),
};

export default elevens;
