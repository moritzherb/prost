import { tx } from '../../i18n';
import { lazyGame } from '../lazy';
import type { GameDefinition } from '../types';

const trash: GameDefinition = {
  id: 'trash',
  table: 'full',
  name: tx('Trash'),
  emoji: '🗑️',
  tagline: tx('Turn your ten cards over first. Then do it with nine.'),
  color: 'var(--c-red)',
  categories: ['cards', 'quick'],
  minPlayers: 2,
  maxPlayers: 2,
  picksPlayers: true,
  minutes: [15, 30],
  explains: true,
  rules: [
    tx('A duel for two. Each player gets 10 face-down cards in two rows: slots Ace to 5 on top, 6 to 10 below. The rest is the stock.'),
    tx('The dealer deals the other player first, and that player starts.'),
    tx('On your turn, take the top card of the stock, or the top of the discard pile if you can use it.'),
    tx('Drag a card face up into its own slot if that slot is still face down. The card that lay there turns over: play it the same way, and so on.'),
    tx('A Jack is wild: put it into any face-down slot. Queens and Kings are useless.'),
    tx('Got the real card for a slot where a Jack lies? Swap them: the card goes in, and you play the Jack again.'),
    tx('A card you can’t use goes on the discard pile, and it’s the other player’s turn.'),
    tx('Turn all your slots over first to win the round. Next round the winner gets one card fewer and deals, so the loser starts.'),
    tx('Win a round with just one card and you win the game.'),
  ],
  component: lazyGame(() => import('./Trash')),
  online: lazyGame(() => import('./TrashOnline')),
  phones: tx('Also on 2 phones'),
};

export default trash;
