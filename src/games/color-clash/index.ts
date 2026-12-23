import { tx } from '../../i18n';
import { lazyGame } from '../lazy';
import type { GameDefinition } from '../types';
import { MAX_PLAYERS, MIN_PLAYERS } from './logic';

const colorClash: GameDefinition = {
  id: 'color-clash',
  name: tx('Color Clash'),
  emoji: '🟥',
  tagline: tx('Match the colour, the number or the action. Empty your hand first.'),
  color: 'var(--c-red)',
  categories: ['cards', 'party'],
  minPlayers: MIN_PLAYERS,
  maxPlayers: MAX_PLAYERS,
  minutes: [15, 30],
  explains: true,
  table: 'full',
  needs: [tx('Every player’s phone')],
  rules: [
    tx('Everyone joins the same room on their own phone. 108 cards in four colours (Crimson, Azure, Amber, Jade), seven each; one card starts the pile.'),
    tx('In turn, play a card of the active colour, the same number or the same action. Or draw one: if it fits, you may play it at once.'),
    tx('Block: the next player sits out. Turnaround: the direction changes (with two, it’s a Block).'),
    tx('Burden (+2) and Overload (+4): the next player passes it on with another of the same, the cards adding up (+4, +6… or +8, +12…), or takes them all and then plays. No Burden on an Overload, no Overload on a Burden.'),
    tx('Choose colour and Overload (+4): play them any time, whatever the pile, and choose the colour.'),
    tx('Down to one card: tap “Last card!” right after playing, before the next player moves. Forgot? You draw 2.'),
    tx('First one out of cards wins. With a Burden or an Overload as your last card, you win once someone else takes the cards; if they come back to you, you take them and play on.'),
  ],
  online: lazyGame(() => import('./ColorClash')),
};

export default colorClash;
