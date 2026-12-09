import { createContext, useContext, useEffect, useRef } from 'react';
import { load } from '../lib/storage';
import { crewKey, loadStats, recordFinished } from '../lib/stats';
import { shareFinished } from '../net/social';
import { finishGame, reachedEnd } from '../progress/sessions';
import { useEnded } from '../lib/turn';
import type { Profile } from '../net/protocol';
import type { Player } from '../state/AppState';

/** The crew playing a one-phone game on this phone (none in a room game, where each phone counts itself). */
export const CrewContext = createContext<Player[] | null>(null);

/** On an end screen that has no stats to count (or counts them itself): the bar drops its rules and clean-table buttons. */
export function EndMark() {
  useEnded();
  return null;
}

/**
 * Put this on a game's end screen: once it shows, the game counts as played in the profile's
 * stats, and in a one-phone game for everyone in the crew too. (Games without an end show it from
 * their first finished round on, for as long as the game stays open.) `players`: who actually
 * played, when the game picks some of the crew.
 */
export default function Finished({ game, players, end = false, solved = false }: { game: string; players?: Player[]; /** On a real end screen: the bar drops its rules and clean-table buttons. */ end?: boolean; /** A solitaire was solved (the server checks the time; this only adds its bonus). */ solved?: boolean }) {
  useEnded(end);
  const crew = useContext(CrewContext);
  const who = players ?? crew;
  // Who it was when the end showed (someone leaving the room afterwards doesn't count it again).
  const keys = useRef<string[]>([]);
  keys.current = (who ?? [])
    .map(crewKey)
    // This phone's owner, in the crew: their profile's numbers already count it.
    .filter((k) => k !== load<Profile | null>('me', null)?.clientId);
  useEffect(() => {
    // Friends see it in their feed when this phone joined the Hub's social part (net/social.ts).
    const at = Date.now();
    if (recordFinished(game, at, keys.current)) {
      shareFinished(game, loadStats().played);
      // The server verifies the game and decides its XP and achievements (progress/sessions.ts).
      // Without a final screen the game goes on: it's reported when it's left.
      if (end) void finishGame(game, solved);
      else reachedEnd(game);
    }
  }, [game]);
  return null;
}
