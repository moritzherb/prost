import { tx } from '../../i18n';
import { lazyGame } from '../lazy';
import type { GameDefinition } from '../types';
import { MAX_PLAYERS, MIN_PLAYERS } from './logic';

const spoons: GameDefinition = {
  id: 'spoons',
  table: 'full',
  name: tx('Spoons'),
  emoji: '🥄',
  tagline: tx('Pass fast, grab a spoon, don’t spell SPOONS.'),
  color: 'var(--c-pink)',
  categories: ['cards', 'party'],
  minPlayers: MIN_PLAYERS,
  maxPlayers: MAX_PLAYERS,
  minutes: [10, 30],
  explains: true,
  needs: [tx('Every player’s phone')],
  rules: [
    tx('5 to 10 players, each on their own phone in the same room. One 52-card deck.'),
    tx('Everyone gets four cards. There is one spoon fewer than players.'),
    tx('All at once: take the card passed to you, then pass one card on. The dealer takes from the deck.'),
    tx('With four of a kind, grab a spoon. Once a spoon is gone, everyone grabs one.'),
    tx('Whoever ends up without a spoon gets a letter. Spell S-P-O-O-N-S and you lose.'),
    tx('Elimination, chosen at the start: the player without a spoon is out and the last one in wins.'),
    tx('The dealer moves on every round.'),
  ],
  online: lazyGame(() => import('./Spoons')),
};

export default spoons;
