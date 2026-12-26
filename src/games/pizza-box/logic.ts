// Pizza Box: throw a coin into an open pizza box. Approved rules (docs/PHASE3_PLAN.md, Q3), changed
// by the owner on 2026-12-23: the coin always stays in the box, so nobody misses a turn any more, and the
// player draws the circle round the coin by hand instead of getting one of a fixed size. A coin whose
// middle stops inside a circle means doing its rule; anywhere else gets a new circle with a rule of the
// player's own; the game ends when the box is full, or when IN_A_ROW throws in a row hit a circle.
// Where circles overlap, the newest is on top and counts (the owner, 2026-12-26; before, the oldest did).
//
// Coordinates: the floor of the box is the square 0..1 on both axes, y down. The coin waits in front of it.
import { pick } from '../../lib/random';
import { COIN_R } from './toss';

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 10;
export const MAX_RULE = 140;
/** Where the coin waits before a throw (centred, in front of the box). */
export const START = { x: 0.5, y: 1.22 };
/** This many hits one after the other end the game. */
export const IN_A_ROW = 12;
/** A drawn circle is how far it reaches from the coin's middle in this many directions. */
export const RAYS = 60;
/** The pen goes round the coin, not over it, and not across the whole box. */
export const NEAR = COIN_R + 0.014;
export const FAR = 0.2;
/** Felt pens that show on brown card. */
export const COLORS = ['#ff9a1f', '#ffd60a', '#a6e22e', '#2fce7f', '#22c7d6', '#4b9dff', '#a77bff', '#ff6fc0'];

export interface Point {
  x: number;
  y: number;
}

export interface Spot extends Point {
  /** How far the circle reaches from x and y, in RAYS directions. */
  reach: number[];
  color: string;
  rule: string;
}

export type Phase = 'flick' | 'draw' | 'write' | 'do' | 'over';

export interface Game {
  players: number;
  /** The oldest first: a new one is drawn over the ones there. */
  spots: Spot[];
  /** Whose turn it is (a crew index). */
  turn: number;
  phase: Phase;
  /** Where the coin lies in the box. */
  coin: Point | null;
  /** The circle hit ('do'). */
  hit: number | null;
  /** How many throws in a row have hit one. */
  row: number;
  /** The new circle: its pen ('draw'), then its shape too ('write'). */
  color: string;
  reach: number[] | null;
}

export function newGame(players: number, starter = 0): Game {
  return { players, spots: [], turn: starter, phase: 'flick', coin: null, hit: null, row: 0, color: COLORS[0], reach: null };
}

const TURN = 2 * Math.PI;
const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

/** Is this point inside the circle as it was drawn? */
export function within(s: Pick<Spot, 'x' | 'y' | 'reach'>, p: Point) {
  const at = ((Math.atan2(p.y - s.y, p.x - s.x) / TURN + 1) % 1) * RAYS;
  const i = Math.floor(at);
  const [a, b] = [s.reach[i % RAYS], s.reach[(i + 1) % RAYS]];
  return dist(s, p) < a + (b - a) * (at - i);
}

/** The circle on top at this point: the newest there. -1: none. */
export const topAt = (spots: Spot[], p: Point) => spots.map((s) => within(s, p)).lastIndexOf(true);

/** A line being drawn round the coin: how far out it went in each direction it has passed. */
export interface Line {
  reach: (number | null)[];
  last: { at: number; reach: number } | null;
}

export const newLine = (): Line => ({ reach: Array.from({ length: RAYS }, () => null), last: null });

/** The pen moves on to `p`. Returns where it really is: kept in the box, off the coin and within reach. */
export function pen(line: Line, coin: Point, p: Point): Point | null {
  const x = Math.min(0.985, Math.max(0.015, p.x)) - coin.x;
  const y = Math.min(0.985, Math.max(0.015, p.y)) - coin.y;
  const far = Math.hypot(x, y);
  // Right on the coin's middle there is no telling which side it is on.
  if (far < COIN_R / 3) return null;
  const reach = Math.min(FAR, Math.max(NEAR, far));
  const at = (Math.atan2(y, x) / TURN) * RAYS;
  const from = line.last ?? { at, reach };
  // The shorter way round from the last point, every direction in between with it.
  const by = ((((at - from.at) % RAYS) + RAYS * 1.5) % RAYS) - RAYS / 2;
  const steps = Math.max(1, Math.ceil(Math.abs(by) * 2));
  for (let k = 0; k <= steps; k++) {
    const i = ((Math.round(from.at + (by * k) / steps) % RAYS) + RAYS) % RAYS;
    line.reach[i] = from.reach + ((reach - from.reach) * k) / steps;
  }
  line.last = { at, reach };
  return { x: coin.x + (x / far) * reach, y: coin.y + (y / far) * reach };
}

const drawn = (line: Line) => line.reach.filter((r) => r != null).length;
/** All the way round. */
export const closed = (line: Line) => drawn(line) === RAYS;
/** Near enough: let go here and the rest is drawn straight. */
export const nearlyClosed = (line: Line) => drawn(line) >= RAYS * 0.8;

/** The finished circle: gaps bridged, and the step where its two ends meet smoothed. */
export function outline(line: Line): number[] {
  const known = line.reach.flatMap((r, i) => (r == null ? [] : [{ i, r }]));
  let out = line.reach.map((r, i) => {
    if (r != null) return r;
    const next = known.find((k) => k.i > i) ?? { ...known[0], i: known[0].i + RAYS };
    const prev = known.filter((k) => k.i < i).at(-1) ?? { ...known.at(-1)!, i: known.at(-1)!.i - RAYS };
    return prev.r + ((next.r - prev.r) * (i - prev.i)) / (next.i - prev.i);
  });
  for (let k = 0; k < 2; k++) out = out.map((r, i) => (out[(i + RAYS - 1) % RAYS] + 2 * r + out[(i + 1) % RAYS]) / 4);
  return out;
}

/** An even circle, for whoever can't draw one. */
export function evenCircle(coin: Point): number[] {
  const line = newLine();
  for (let i = 0; i <= RAYS; i++) pen(line, coin, { x: coin.x + Math.cos((i / RAYS) * TURN) * 0.1, y: coin.y + Math.sin((i / RAYS) * TURN) * 0.1 });
  return outline(line);
}

/** The points of a circle's edge. */
export const edge = (s: Pick<Spot, 'x' | 'y' | 'reach'>): Point[] =>
  s.reach.map((r, i) => ({ x: s.x + Math.cos((i / RAYS) * TURN) * r, y: s.y + Math.sin((i / RAYS) * TURN) * r }));

/** Full: circles cover all but this share of the floor. (Waiting for the last gap in a corner took up to 370 throws in a simulation.) */
const LEFT = 0.42;
const CELLS = 50;

export function full(spots: Spot[]) {
  let free = 0;
  for (let y = 0.5; y < CELLS; y++) for (let x = 0.5; x < CELLS; x++) if (!spots.some((s) => within(s, { x: x / CELLS, y: y / CELLS }))) free++;
  return free < LEFT * CELLS * CELLS;
}

const advance = (g: Game): Game => ({ ...g, turn: (g.turn + 1) % g.players, phase: 'flick', hit: null, reach: null });

/** The coin has stopped here. */
export function land(g: Game, p: Point): Game {
  if (g.phase !== 'flick') return g;
  const hit = topAt(g.spots, p);
  if (hit >= 0) return { ...g, coin: p, phase: 'do', hit, row: g.row + 1 };
  // Not a colour used just now.
  const color = pick(COLORS.filter((c) => !g.spots.slice(-3).some((s) => s.color === c)));
  return { ...g, coin: p, phase: 'draw', color, row: 0 };
}

/** The circle round the coin is drawn. */
export const circled = (g: Game, reach: number[]): Game => (g.phase === 'draw' ? { ...g, phase: 'write', reach } : g);

/** The player wrote the rule for the new circle. A full box ends the game. */
export function write(g: Game, rule: string): Game {
  const text = rule.trim().slice(0, MAX_RULE);
  if (g.phase !== 'write' || !g.coin || !g.reach || !text) return g;
  const spots = [...g.spots, { ...g.coin, reach: g.reach, color: g.color, rule: text }];
  return full(spots) ? { ...g, spots, phase: 'over', reach: null } : advance({ ...g, spots });
}

/** The rule was done. Too many in a row: whoever always throws the same way would never fill the box. */
export const done = (g: Game): Game => (g.phase !== 'do' ? g : g.row >= IN_A_ROW ? { ...g, phase: 'over', hit: null } : advance(g));
