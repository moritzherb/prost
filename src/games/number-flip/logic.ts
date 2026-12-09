/**
 * Number Flip (shut the box): a row of numbered flaps. Roll two dice, then flip down open flaps
 * that add up to the roll. When no open flaps make the roll, the turn is over and the open flaps
 * add up to your score: lowest wins, all shut (0) is perfect.
 */

/** Flaps in the box: 9 or 12 for everyone, 6–12 with Premium (premium.ts). */
export type BoardSize = number;
/** Normal: any open flaps that add up. Hard: the total's flap, or the two dice's own flaps. */
export type Level = 'normal' | 'hard';
export type Mode = 'classic' | 'survival' | 'daily' | 'time' | 'challenge';

export const MODES: Mode[] = ['classic', 'survival', 'daily', 'time', 'challenge'];

/** Every mode but Classic is Premium: its feature id (src/premium/catalog.ts). */
export const MODE_FEATURE = {
  survival: 'number-flip.survival',
  daily: 'number-flip.daily',
  time: 'number-flip.time-attack',
  challenge: 'number-flip.challenges',
} as const satisfies Record<Exclude<Mode, 'classic'>, string>;

export type ModeFeatureId = (typeof MODE_FEATURE)[keyof typeof MODE_FEATURE];

/** The mode a user may play: a locked one (e.g. saved before it was Premium) falls back to Classic. */
export const allowedMode = (mode: Mode, unlocked: (id: ModeFeatureId) => boolean): Mode => {
  // A mode this app no longer has (an old saved setup) is Classic too.
  const feature = (MODE_FEATURE as Partial<Record<Mode, ModeFeatureId>>)[mode];
  return mode === 'classic' || (feature && unlocked(feature)) ? mode : 'classic';
};
export const LIVES = 3;
/** Time attack: seconds for a whole turn. */
export const TIME_LIMIT = 45;

export const flaps = (size: BoardSize) => Array.from({ length: size }, (_, i) => i + 1);
export const sum = (list: number[]) => list.reduce((a, b) => a + b, 0);
export const score = (open: number[]) => sum(open);

/** Every set of open flaps (smallest first) that may be flipped for these dice. */
export function moves(open: number[], dice: number[], level: Level): number[][] {
  const total = sum(dice);
  if (level === 'hard') {
    const out: number[][] = [];
    if (open.includes(total)) out.push([total]);
    // The dice's own flaps: two different numbers, both still open (a double only gives its total).
    if (dice.length === 2 && dice[0] !== dice[1] && open.includes(dice[0]) && open.includes(dice[1])) out.push([...dice].sort((a, b) => a - b));
    return out;
  }
  const sorted = [...open].sort((a, b) => a - b);
  const out: number[][] = [];
  const walk = (from: number, left: number, picked: number[]) => {
    if (left === 0) {
      out.push([...picked]);
      return;
    }
    for (let i = from; i < sorted.length && sorted[i] <= left; i++) {
      picked.push(sorted[i]);
      walk(i + 1, left - sorted[i], picked);
      picked.pop();
    }
  };
  walk(0, total, []);
  return out;
}

export const canMove = (open: number[], dice: number[], level: Level) => moves(open, dice, level).length > 0;

/** Is this pick one of the moves? */
export function isMove(open: number[], dice: number[], level: Level, pick: number[]) {
  const key = [...pick].sort((a, b) => a - b).join(',');
  return moves(open, dice, level).some((m) => m.join(',') === key);
}

/**
 * Could these picked flaps still become a move (some more open flaps would complete one)? Picks that
 * can't are refused at once.
 */
export function canGrow(open: number[], dice: number[], level: Level, pick: number[]) {
  return moves(open, dice, level).some((m) => pick.every((n) => m.includes(n)));
}

/** One die may be rolled once every flap above 6 is down. */
export const oneDieAllowed = (open: number[]) => open.length > 0 && open.every((n) => n <= 6);

/* ---------- Dice: random, or the day's sequence ---------- */

/** A small seeded random (mulberry32): the same seed, the same numbers. */
export function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashString(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** Today as the daily challenge knows it: the phone's own date. */
export const today = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/**
 * The day's dice: everyone playing the daily challenge on this date (and board) gets the same rolls
 * in the same order. Roll `k` is always the same pair; rolling one die takes its first.
 */
export function dailyRolls(date: string, size: BoardSize, count = 40): [number, number][] {
  const rand = seeded(hashString(`${date}:${size}`));
  const die = () => 1 + Math.floor(rand() * 6);
  return Array.from({ length: count }, () => [die(), die()] as [number, number]);
}

export const rollDie = (rand = Math.random) => 1 + Math.floor(rand() * 6);

/* ---------- Rounds and results ---------- */

/** The lowest score(s) win; the highest drink. Everyone level: nobody drinks. */
export function ranking(scores: Record<string, number>) {
  const ids = Object.keys(scores);
  const values = ids.map((id) => scores[id]);
  const low = Math.min(...values);
  const high = Math.max(...values);
  return {
    best: ids.filter((id) => scores[id] === low),
    worst: low === high ? [] : ids.filter((id) => scores[id] === high),
  };
}

/** Survival: after a round, the highest score(s) lose a life (all level: nobody). */
export function loseLives(lives: Record<string, number>, scores: Record<string, number>) {
  const { worst } = ranking(scores);
  return Object.fromEntries(Object.entries(lives).map(([id, n]) => [id, worst.includes(id) ? Math.max(0, n - 1) : n]));
}

/* ---------- Classic as a tournament ---------- */

/** Rounds in a Classic tournament: the player picks how many. */
export const ROUNDS = { min: 1, max: 10, start: 3 };

/** Points for 1st, 2nd, 3rd… place in a round: 2 players 1/0, 3 players 2/1/0, more 3/2/1 and the rest 0. */
export const placePoints = (players: number) => (players <= 2 ? [1, 0] : players === 3 ? [2, 1, 0] : [3, 2, 1]);

/**
 * Places by score, lowest best (0 is 1st). Tied players share the better place and the one after
 * them skips ahead: scores 2, 2, 5 are places 0, 0, 2.
 */
export function places(scores: Record<string, number>, lowFirst = true): Record<string, number> {
  const ids = Object.keys(scores);
  const better = (a: number, b: number) => (lowFirst ? a < b : a > b);
  return Object.fromEntries(ids.map((id) => [id, ids.filter((o) => better(scores[o], scores[id])).length]));
}

/** One round's tournament points: each player gets the points of their place (a tie shares the better one). */
export function roundPoints(scores: Record<string, number>): Record<string, number> {
  const pts = placePoints(Object.keys(scores).length);
  return Object.fromEntries(Object.entries(places(scores)).map(([id, p]) => [id, pts[p] ?? 0]));
}

export interface Standing {
  id: string;
  /** Tournament points so far. */
  points: number;
  /** Every round's box score added up: the tiebreak, lowest best. */
  boxes: number;
  /** 0 is 1st; players level on points and boxes share it. */
  place: number;
}

/** The table after these rounds: most points first, a tie on points goes to the lower box total. */
export function standings(rounds: Record<string, number>[]): Standing[] {
  const ids = [...new Set(rounds.flatMap((r) => Object.keys(r)))];
  const points: Record<string, number> = Object.fromEntries(ids.map((id) => [id, 0]));
  const boxes: Record<string, number> = { ...points };
  for (const r of rounds) {
    const got = roundPoints(r);
    for (const id of Object.keys(r)) {
      points[id] += got[id];
      boxes[id] += r[id];
    }
  }
  const ahead = (a: string, b: string) => points[a] > points[b] || (points[a] === points[b] && boxes[a] < boxes[b]);
  return ids
    .map((id) => ({ id, points: points[id], boxes: boxes[id], place: ids.filter((o) => ahead(o, id)).length }))
    .sort((a, b) => a.place - b.place);
}
