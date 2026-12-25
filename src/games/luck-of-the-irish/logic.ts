/*
 * Luck (id luck-of-the-irish; approved rules, Phase 3 Q9). Everyone has a coin; the group agrees on a penalty
 * before starting.
 * - The round's starter flips a coin for the round: heads, everyone gets one flip; tails, two.
 * - In turn from the starter, each player flips and calls heads or tails while the coin is in the
 *   air. A right call: safe. No right call within the round's flips: the coin goes in the middle.
 * - All or nothing: a player whose coin went in the middle may try once more on the next flip.
 *   Right: safe. Wrong: that player loses the round outright.
 * - When everyone has had their go: anyone who lost outright takes the penalty. Otherwise one coin
 *   in the middle loses; several play on among themselves (same number of flips) until one is left.
 *   No coin in the middle: nobody takes the penalty this round.
 * - The unlucky player starts the next round.
 */

export const MIN_PLAYERS = 2;
export const MAX_PENALTY = 60;

export type Side = 'heads' | 'tails';
export type Status = 'waiting' | 'safe' | 'middle' | 'lost';
/** difficulty: the starter flips for the round · call: someone calls a flip · choice: all or nothing? · over: the round is decided. */
export type Phase = 'difficulty' | 'call' | 'choice' | 'over';

export interface Flip {
  by: number;
  /** null: the round's difficulty flip (nobody calls it). */
  call: Side | null;
  side: Side;
  allIn: boolean;
}

export interface Game {
  penalty: string;
  starter: number;
  /** Flips each player gets this round (from the difficulty flip). */
  flips: 1 | 2 | null;
  phase: Phase;
  status: Status[];
  /** Who still has to flip in this go (seats, in order), and whose go it is. */
  order: number[];
  pos: number;
  /** Flips the player on turn has used. */
  used: number;
  /** The player on turn is on their all-or-nothing flip. */
  allIn: boolean;
  /** 0 the round itself, then 1, 2 … for each play-off among the coins in the middle. */
  playoff: number;
  last: Flip | null;
  /** Who took the penalty this round (once over). */
  losers: number[];
  /** Rounds lost, by player. */
  tally: number[];
  round: number;
}

export function cleanPenalty(raw: unknown, fallback: string): string {
  const text = typeof raw === 'string' ? raw.replace(/\s+/g, ' ').trim().slice(0, MAX_PENALTY).trim() : '';
  return text || fallback;
}

/** Seats from `from` round the table. */
const around = (players: number, from: number) => Array.from({ length: players }, (_, i) => (from + i) % players);

export function newGame(players: number, starter: number, penalty: string): Game {
  if (!Number.isInteger(players) || players < MIN_PLAYERS) throw new Error('too few players');
  const s = Number.isInteger(starter) && starter >= 0 && starter < players ? starter : 0;
  return startRound({ penalty, starter: s, flips: null, phase: 'difficulty', status: [], order: [], pos: 0, used: 0, allIn: false, playoff: 0, last: null, losers: [], tally: Array(players).fill(0), round: 0 }, s);
}

function startRound(g: Game, starter: number): Game {
  const n = g.tally.length;
  return { ...g, starter, flips: null, phase: 'difficulty', status: Array(n).fill('waiting'), order: around(n, starter), pos: 0, used: 0, allIn: false, playoff: 0, last: null, losers: [], round: g.round + 1 };
}

/** Whose flip it is (the starter for the difficulty flip). */
export const onTurn = (g: Game) => (g.phase === 'difficulty' ? g.starter : g.order[g.pos]);

/** The starter's flip for the round: heads, one flip each; tails, two. */
export function difficulty(g: Game, side: Side): Game {
  if (g.phase !== 'difficulty' || !isSide(side)) return g;
  return { ...g, flips: side === 'heads' ? 1 : 2, phase: 'call', last: { by: g.starter, call: null, side, allIn: false } };
}

const isSide = (v: unknown): v is Side => v === 'heads' || v === 'tails';

/** The player on turn called `call` while the coin was in the air; it came down `side`. */
export function flip(g: Game, call: Side, side: Side): Game {
  if (g.phase !== 'call' || !isSide(call) || !isSide(side) || g.flips == null) return g;
  const by = onTurn(g);
  const right = call === side;
  const last: Flip = { by, call, side, allIn: g.allIn };
  const set = (s: Status) => g.status.map((x, i) => (i === by ? s : x));
  if (right) return advance({ ...g, last, status: set('safe') });
  if (g.allIn) return advance({ ...g, last, status: set('lost') });
  const used = g.used + 1;
  if (used < g.flips) return { ...g, last, used };
  return { ...g, last, used, status: set('middle'), phase: 'choice' };
}

/** After the coin went in the middle: try the all-or-nothing flip … */
export const allOrNothing = (g: Game): Game => (g.phase === 'choice' ? { ...g, phase: 'call', allIn: true } : g);
/** … or leave the coin in the middle. */
export const stay = (g: Game): Game => (g.phase === 'choice' ? advance(g) : g);

function advance(g: Game): Game {
  const pos = g.pos + 1;
  if (pos < g.order.length) return { ...g, pos, used: 0, allIn: false, phase: 'call' };
  // Everyone in this go has flipped.
  const lost = g.order.filter((p) => g.status[p] === 'lost');
  if (lost.length) return over(g, lost);
  const middle = g.order.filter((p) => g.status[p] === 'middle');
  if (middle.length === 1) return over(g, middle);
  if (middle.length === 0 && g.playoff === 0) return over(g, []);
  // Several coins in the middle play on; in a play-off where all called right, the same players go again.
  const group = middle.length ? middle : g.order;
  return { ...g, order: group, pos: 0, used: 0, allIn: false, phase: 'call', playoff: g.playoff + 1, status: g.status.map((s, i) => (group.includes(i) ? 'waiting' : s)) };
}

function over(g: Game, losers: number[]): Game {
  return { ...g, phase: 'over', losers, tally: g.tally.map((n, i) => (losers.includes(i) ? n + 1 : n)), pos: 0, used: 0, allIn: false };
}

/** The next round: the unlucky player starts it (the first of them, from the old starter round); nobody unlucky, the same starter. */
export function nextRound(g: Game): Game {
  if (g.phase !== 'over') return g;
  const next = around(g.tally.length, g.starter).find((p) => g.losers.includes(p)) ?? g.starter;
  return startRound(g, next);
}

export const flipCoin = (rand: () => number = Math.random): Side => (rand() < 0.5 ? 'heads' : 'tails');
