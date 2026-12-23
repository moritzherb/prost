import { tx } from '../../i18n';
import { lazyGame } from '../lazy';
import type { GameDefinition } from '../types';
import { MAX_PLAYERS, MIN_PLAYERS } from './logic';

const president: GameDefinition = {
  id: 'president',
  table: 'full',
  name: tx('President'),
  emoji: '👔',
  tagline: tx('Get rid of your cards. Don’t be the last one.'),
  color: 'var(--c-mint)',
  categories: ['cards', 'party'],
  minPlayers: MIN_PLAYERS,
  maxPlayers: MAX_PLAYERS,
  minutes: [20, 40],
  explains: true,
  needs: [tx('Every player’s phone')],
  rules: [
    tx('Everyone joins the same room on their own phone. 32 cards (7 to Ace, Ace highest), 3 to 6 players, all dealt out.'),
    tx('The first round, whoever holds the 7 of clubs starts. After that the Fool starts.'),
    tx('Lead one card or several of the same value. Then, in turn, play as many cards of a higher value, or pass.'),
    tx('Once you pass, you sit out the rest of the trick.'),
    tx('Once everyone else has passed, the trick is closed: whoever played last leads. An Ace closes the trick right away.'),
    tx('Out of cards: you’re out, the earlier the better. The last one with cards is the Fool.'),
    tx('Ranks: President, Vice President, citizens, Vice Fool, Fool. With 3 players there are no vices.'),
    tx('End of the round: everyone keeps their rank into the next one.'),
    tx('Next round: the Fool gives their 2 best cards to the President, the Vice Fool their best one to the Vice President. They give any cards of their choice back.'),
  ],
  online: lazyGame(() => import('./President')),
};

export default president;
