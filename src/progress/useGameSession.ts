import { useEffect } from 'react';
import { leaveGame, startGame } from './sessions';

/**
 * Starts this game's session on a play screen and ends it when the screen is left. `said`: what the
 * game says about being past its setup (usePlaying). A game that says nothing counts from its screen
 * on, setup included: a big button at the bottom can be a setup, a round or a move, so it can't tell.
 */
export function useGameSession(game: string, playable: boolean, said: boolean | null) {
  useEffect(() => {
    if (!playable || said === false) return;
    // A game with a setup says so as soon as it is there: a moment to hear it.
    const id = setTimeout(() => startGame(game), said ? 0 : 1000);
    return () => clearTimeout(id);
  }, [game, playable, said]);
  useEffect(() => () => leaveGame(game), [game]);
}
