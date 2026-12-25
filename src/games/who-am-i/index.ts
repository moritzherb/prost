import { tx } from '../../i18n';
import { lazyGame } from '../lazy';
import type { GameDefinition } from '../types';
import { MAX_PLAYERS, MIN_PLAYERS } from './logic';

const whoAmI: GameDefinition = {
  id: 'who-am-i',
  name: tx('Who am I?'),
  emoji: '🤔',
  tagline: tx('Everyone can see who you are, except you.'),
  color: 'var(--c-yellow)',
  categories: ['party'],
  minPlayers: MIN_PLAYERS,
  maxPlayers: MAX_PLAYERS,
  minutes: [10, 30],
  explains: true,
  needs: [tx('Every player’s phone')],
  rules: [
    tx('Everyone writes a name for one other player: somebody everybody knows, real or made up.'),
    tx('Once all have written, every phone shows the names of all the others, but not its own player’s.'),
    tx('Take turns asking the table questions about yourself that can be answered with yes or no. After a yes you may ask again, after a no it’s the next player’s turn.'),
    tx('Guessed who you are? Tap “I guessed it” and your phone shows your name.'),
    tx('The round is over when everybody knows who they are.'),
  ],
  online: lazyGame(() => import('./WhoAmI')),
};

export default whoAmI;
