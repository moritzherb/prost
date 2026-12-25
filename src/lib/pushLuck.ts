/*
 * What push-your-luck dice games (Pigs' dice mode) share: everyone has a banked score, the
 * player on turn adds up a turn subtotal, and the turn ends by banking it or by losing it. Banked
 * points are never lost. Everyone has one turn a round; after the last round the most points win.
 * The roll rules are the game's own.
 */

export interface TurnEnd<K extends string> {
  kind: K;
  /** The turn's points: banked, or lost. */
  points: number;
}

export interface LuckGame<K extends string = string> {
  /** The round being played (from 1), of how many; it ends when it's the starter's turn again. */
  round: number;
  rounds: number;
  starter: number;
  /** Banked points, by player (in seat order). */
  scores: number[];
  current: number;
  /** The turn's subtotal, not banked yet. */
  turn: number;
  /** The dice of the last roll. */
  last: number[] | null;
  /** How the turn ended; until then null. The next player's turn starts with `nextTurn`. */
  end: TurnEnd<K> | null;
  /** Once the last round is over: the first of the players with the most points (null: still playing). */
  winner: number | null;
  /** Once over: everyone with the most points (a tie wins together). */
  winners?: number[];
}

export function startLuck<K extends string>(players: number, starter: number, rounds: number): LuckGame<K> {
  if (!Number.isInteger(players) || players < 1) throw new Error('no players');
  const current = Number.isInteger(starter) && starter >= 0 && starter < players ? starter : 0;
  return { round: 1, rounds, starter: current, scores: Array(players).fill(0), current, turn: 0, last: null, end: null, winner: null };
}

/** Whether a roll can happen now: the game and the turn are still on. */
export const canRoll = (g: LuckGame) => g.winner == null && !g.end;

/** `count` dice, each a whole number from 1 to 6. */
export const validDice = (values: unknown, count: number): values is number[] =>
  Array.isArray(values) && values.length === count && values.every((v) => Number.isInteger(v) && v >= 1 && v <= 6);

// The helpers below keep whatever else a game stores beside the shared fields (e.g. how many dice).
export function addToTurn<G extends LuckGame>(g: G, points: number, last: number[]): G {
  return { ...g, turn: g.turn + points, last };
}

/** The turn ends: `keep` banks its subtotal, else the subtotal is gone. */
export function endTurn<G extends LuckGame>(g: G, kind: NonNullable<G['end']>['kind'], keep: boolean, last = g.last): G {
  const scores = keep ? g.scores.map((s, i) => (i === g.current ? s + g.turn : s)) : g.scores;
  return { ...g, scores, turn: 0, last, end: { kind, points: g.turn } };
}

/** Banking by choice: only with something to bank. */
export const canBank = (g: LuckGame) => canRoll(g) && g.turn > 0;

/** Whether the turn just played was the game's last one. */
export const lastTurn = (g: LuckGame) => g.round >= g.rounds && (g.current + 1) % g.scores.length === g.starter;

/** Once a turn has ended: the next player's turn, or after the last one the end. */
export function nextTurn<G extends LuckGame>(g: G): G {
  if (!g.end || g.winner != null) return g;
  if (lastTurn(g)) {
    const top = Math.max(...g.scores);
    const winners = g.scores.flatMap((s, i) => (s === top ? [i] : []));
    return { ...g, winner: winners[0], winners };
  }
  const current = (g.current + 1) % g.scores.length;
  return { ...g, current, round: current === g.starter ? g.round + 1 : g.round, turn: 0, last: null, end: null };
}

/** Throws `count` dice. */
export const throwDice = (count: number, rand: () => number = Math.random) => Array.from({ length: count }, () => 1 + Math.floor(rand() * 6));
