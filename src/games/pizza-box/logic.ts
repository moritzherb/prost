// Pizza Box: flick a coin onto the lid of a pizza box. Approved rules (docs/PHASE3_PLAN.md, Q3):
// the lid is a fixed square; a coin that stops on an empty part of it gets a circle of one fixed
// size there, and the player writes a rule in it; a coin whose centre stops inside a circle means
// doing that rule; a coin that misses the box or slides off it skips the player's next turn; the
// box is full when no new circle fits anywhere, and the game ends.
//
// Coordinates: the lid is the square 0..1 on both axes, y down. The coin starts below it.

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 10;
export const MAX_RULE = 140;
/** Radius of every circle drawn on the lid. */
export const R = 0.1;
/** Where the coin waits before a flick (centred, below the lid). */
export const START = { x: 0.5, y: 1.16 };
/** Slowing down of a sliding coin, in lid widths per second². */
export const DECEL = 2.6;
/** The fastest flick counted, in lid widths per second. */
export const MAX_SPEED = 4;

export interface Point {
  x: number;
  y: number;
}

export interface Spot extends Point {
  rule: string;
}

export type Phase = 'flick' | 'write' | 'do' | 'over';

export interface Game {
  spots: Spot[];
  /** Whose turn it is (a crew index). */
  turn: number;
  /** Players who miss their next turn. */
  skip: boolean[];
  phase: Phase;
  /** Where the coin stopped last. */
  coin: Point | null;
  /** The circle hit ('do'), or where the new one goes ('write'). */
  hit: number | null;
  at: Point | null;
  /** What the last flick did when it ended the turn: off the box, or too close to a circle for a new one. */
  last: 'off' | 'tight' | null;
  /** Players skipped on the way to this turn (their names are shown once). */
  skipped: number[];
  /** Who flicked last. */
  by: number | null;
}

export function newGame(players: number, starter = 0): Game {
  return { spots: [], turn: starter, skip: Array.from({ length: players }, () => false), phase: 'flick', coin: null, hit: null, at: null, last: null, skipped: [], by: null };
}

/** How far a flick carries: it slows evenly and stops. Speed is clamped to MAX_SPEED. */
export function slide(from: Point, v: Point): { to: Point; ms: number } {
  const speed = Math.hypot(v.x, v.y);
  if (speed < 0.05) return { to: from, ms: 0 };
  const s = Math.min(speed, MAX_SPEED);
  const dist = (s * s) / (2 * DECEL);
  return { to: { x: from.x + (v.x / speed) * dist, y: from.y + (v.y / speed) * dist }, ms: (s / DECEL) * 1000 };
}

/** Where on the way a slide is after `t` of its `ms` (for drawing it): slowing evenly. */
export function along(from: Point, to: Point, t: number, ms: number): Point {
  const k = ms <= 0 ? 1 : Math.min(1, t / ms);
  const e = 1 - (1 - k) * (1 - k);
  return { x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * e };
}

export const onLid = (p: Point) => p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1;

/** Where a new circle round this point goes: pushed in from the edges so all of it is on the lid. */
export const circleAt = (p: Point): Point => ({ x: Math.min(1 - R, Math.max(R, p.x)), y: Math.min(1 - R, Math.max(R, p.y)) });

const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

/** Does a circle there stay clear of every other circle? */
export const fits = (spots: Point[], c: Point) => spots.every((s) => dist(s, c) >= 2 * R - 1e-9);

/** Every place looked at for a circle's centre: a fine grid over the lid. */
const STEPS = Math.round((1 - 2 * R) / 0.01);
const GRID: Point[] = Array.from({ length: (STEPS + 1) ** 2 }, (_, i) => ({ x: R + (i % (STEPS + 1)) * 0.01, y: R + Math.floor(i / (STEPS + 1)) * 0.01 }));

/**
 * Where a new circle for a coin stopped at `p` goes: round the coin if there's room, otherwise the
 * nearest place within one radius where it fits (the circle is drawn a little to the side), or null
 * when there is none: the coin is too close to other circles.
 */
export function spotFor(spots: Point[], p: Point): Point | null {
  const c = circleAt(p);
  if (fits(spots, c)) return c;
  // The same grid as full() below: as long as that finds room, a coin next to it gets it.
  let best: Point | null = null;
  let bestD = R + 1e-9;
  for (const q of GRID) {
    const d = dist(q, c);
    if (d < bestD && fits(spots, q)) {
      best = q;
      bestD = d;
    }
  }
  return best;
}

/** No new circle fits anywhere on the lid (on the grid). */
export const full = (spots: Point[]) => !GRID.some((p) => fits(spots, p));

/** The next player, passing over anyone who has to miss a turn (that miss is then used up). */
function advance(g: Game): Game {
  const n = g.skip.length;
  const skip = [...g.skip];
  const skipped: number[] = [];
  let i = (g.turn + 1) % n;
  for (let k = 0; k < n && skip[i]; k++) {
    skip[i] = false;
    skipped.push(i);
    i = (i + 1) % n;
  }
  return { ...g, skip, skipped, turn: i, phase: 'flick', hit: null, at: null };
}

/** The coin has stopped here. */
export function land(g: Game, p: Point): Game {
  if (g.phase !== 'flick') return g;
  const base = { ...g, coin: p, last: null, skipped: [], by: g.turn };
  if (!onLid(p)) {
    const skip = [...g.skip];
    skip[g.turn] = true;
    return advance({ ...base, skip, last: 'off' });
  }
  const hit = g.spots.findIndex((s) => dist(s, p) < R);
  if (hit >= 0) return { ...base, phase: 'do', hit };
  const c = spotFor(g.spots, p);
  if (!c) return advance({ ...base, last: 'tight' });
  return { ...base, phase: 'write', at: c };
}

/** The player wrote the rule for the new circle. A full lid ends the game. */
export function write(g: Game, rule: string): Game {
  const text = rule.trim().slice(0, MAX_RULE);
  if (g.phase !== 'write' || !g.at || !text) return g;
  const spots = [...g.spots, { ...g.at, rule: text }];
  return full(spots) ? { ...g, spots, phase: 'over', hit: null, at: null } : advance({ ...g, spots });
}

/** The rule was done. */
export const done = (g: Game) => (g.phase === 'do' ? advance(g) : g);
