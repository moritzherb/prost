/*
 * Ready Steady Go (approved rules, Phase 3 Q2): 3 or more players take turns rolling one die. The
 * first 6 of a round chooses the drink, the second 6 buys it, the third 6 drinks it. One player can
 * get more than one role. After the third 6 the roles are cleared and a new round starts. Nobody
 * wins overall.
 */

export const MIN_PLAYERS = 3;
export type Role = 'choose' | 'buy' | 'drink';
export const ROLES: Role[] = ['choose', 'buy', 'drink'];

export interface Game {
  /** Whose turn it is (seat). */
  current: number;
  /** Who rolled this round's sixes, in order: chooses, buys, drinks. */
  roles: number[];
  /** The last roll and who rolled it. */
  last: { by: number; value: number } | null;
  round: number;
  /** Rounds finished: who got which role, round by round. */
  history: number[][];
}

export function newGame(players: number, starter: number): Game {
  if (!Number.isInteger(players) || players < 1) throw new Error('no players');
  return { current: Number.isInteger(starter) && starter >= 0 && starter < players ? starter : 0, roles: [], last: null, round: 1, history: [] };
}

/** All three roles handed out: the round is over until `nextRound`. */
export const roundOver = (g: Game) => g.roles.length === ROLES.length;

/** A die rolled by the player on turn. A 6 hands out the next role; the turn always moves on. */
export function roll(g: Game, players: number, value: number): Game {
  if (roundOver(g) || !Number.isInteger(value) || value < 1 || value > 6) return g;
  const roles = value === 6 ? [...g.roles, g.current] : g.roles;
  return { ...g, roles, last: { by: g.current, value }, current: (g.current + 1) % Math.max(1, players) };
}

/** Clears the roles for the next round (only once all three are out). */
export function nextRound(g: Game): Game {
  if (!roundOver(g)) return g;
  return { ...g, roles: [], last: null, round: g.round + 1, history: [...g.history, g.roles] };
}

/** How often each player got each role, over the finished rounds (and the current one, if over). */
export function tally(g: Game, players: number): Record<Role, number>[] {
  const out = Array.from({ length: players }, () => ({ choose: 0, buy: 0, drink: 0 }));
  for (const round of roundOver(g) ? [...g.history, g.roles] : g.history) round.forEach((p, i) => out[p] && (out[p][ROLES[i]] += 1));
  return out;
}
