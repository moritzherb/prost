import { tx } from '../../i18n';
import { lazyGame } from '../lazy';
import type { GameDefinition } from '../types';

const speed: GameDefinition = {
  id: 'speed',
  table: 'full',
  name: tx('Speed'),
  emoji: '⚡',
  tagline: tx('A duel for two. Fastest hands win.'),
  color: '#ffe433',
  categories: ['cards', 'quick'],
  minPlayers: 2,
  minutes: [3, 5],
  explains: true,
  needs: [tx('A phone for each player')],
  rules: [
    tx('Two players, each on their own phone in the same room. Everyone else can watch the table.'),
    tx('Each gets 20 cards as a face-down pile. The other 12 go into two side stacks of 6.'),
    tx('You may hold at most 5 cards. Draw from your pile whenever you like. Draw too many and you have to put the extras back (last one first) before you can play on.'),
    tx('On 3-2-1 one card from each side stack is turned over into the middle: two piles to play on.'),
    tx('Both play at the same time: a card goes on a middle pile if it’s one higher or lower. Ace goes on King or 2, 2 on Ace or 3.'),
    tx('If neither of you can play, two new cards are turned over on 3-2-1. Once the side stacks run out, every card in the middle is shuffled into two new stacks and you play on.'),
    tx('The first to get rid of all their cards wins.'),
    tx('Spit, a free variant: a whole deck each and four cards face up that refill from your own pile. On 3-2-1, and whenever nobody can play, you both turn your top card onto a middle pile. One game; the first out of cards wins.'),
    tx('Premium: a hand limit of 3 to 7, 10 to 20 cards each, Best of 3 or 5, Sudden Death (one game, 10 cards each) and Team Relay (two teams take turns, a duel each). Every phone needs the newest prost; otherwise the classic duel is played.'),
  ],
  online: lazyGame(() => import('./Speed')),
};

export default speed;
