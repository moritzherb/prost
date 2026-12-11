import { fairIndex } from '../../lib/random';

/*
 * Titanic: an empty shot glass floats in a full pint. In turn, players pour into the shot glass, as
 * much or as little as they like (at least a drop). The one whose pour sinks it chugs the whole glass.
 * How much it takes to sink is drawn when the glass is set up and never shown: between 20% and 95%
 * of the shot glass.
 */

export const MIN_SINK = 0.2;
export const MAX_SINK = 0.95;
/** The other way to play: a plain glass filled to the brim, and the pour that spills it loses. */
export type Mode = 'shot' | 'glass';
/** In a plain glass nobody may skip a turn with a drop: a pour is at least this much (a tap on the button). */
export const MIN_POUR = 0.01;

/** How fast the glass fills while the button is held: a whole glass in about 4.5 s. */
export const RATE = 0.22;
/** In a plain glass the pour slows down from here up to the brim, so the last stretch can be poured by feel. */
const SLOW_FROM = 0.7;
const SLOWEST = 0.15;

/** How the pour speed changes with the level: constant in the small glass, slowing near the brim in the plain one. */
export const speedAt = (level: number, mode: Mode) => (mode === 'glass' && level > SLOW_FROM ? 1 - ((1 - SLOWEST) * (level - SLOW_FROM)) / (1 - SLOW_FROM) : 1);

/** The level after pouring for `seconds` more from `level`. */
export const advance = (level: number, seconds: number, mode: Mode) => Math.min(1, level + seconds * RATE * speedAt(level, mode));

export interface Glass {
  /** How full the shot glass is, 0…1. */
  level: number;
  /** The level it sinks at (hidden). */
  sink: number;
  /** A small glass floating in a pint, or a plain glass that mustn't spill. */
  mode: Mode;
  /** Whose pour it is: an index into the players, in order. */
  turn: number;
  pours: number;
  /** Who sank it (a player's id), or null while it floats. */
  sunk: string | null;
}

export type Rnd = (n: number) => number;

export function newGlass(rnd: Rnd = fairIndex, mode: Mode = 'shot'): Glass {
  // A plain glass spills at the brim, which everyone can see; the small one sinks at a hidden mark.
  const sink = mode === 'glass' ? 1 : MIN_SINK + rnd(Math.round((MAX_SINK - MIN_SINK) * 1000) + 1) / 1000;
  return { level: 0, sink, mode, turn: 0, pours: 0, sunk: null };
}

/** Whose pour it is now, out of these players. */
export const pourerOf = (g: Glass, ids: string[]) => ids[g.turn % Math.max(1, ids.length)] ?? '';

/** The player up pours this much more; at the hidden mark the glass sinks with them. */
export function pour(g: Glass, amount: number, ids: string[]): Glass {
  if (g.sunk || !(amount > 0)) return g;
  const level = Math.min(1, g.level + amount);
  if (level >= g.sink) return { ...g, level: g.sink, sunk: pourerOf(g, ids) };
  return { ...g, level };
}

/** The pour is done (it floated): the next player is up. A turn without a drop poured doesn't count. */
export function pass(g: Glass, poured: boolean, ids: string[]): Glass {
  if (g.sunk || !poured) return g;
  return { ...g, turn: (g.turn + 1) % Math.max(1, ids.length), pours: g.pours + 1 };
}

/** A glass from storage, made safe (damaged: a fresh one). */
export function cleanGlass(raw: unknown): Glass {
  if (!raw || typeof raw !== 'object') return newGlass();
  const r = raw as Partial<Glass>;
  const num = (x: unknown, lo: number, hi: number) => typeof x === 'number' && Number.isFinite(x) && x >= lo && x <= hi;
  const int = (x: unknown) => (typeof x === 'number' && Number.isInteger(x) && x >= 0 ? x : 0);
  const mode: Mode = r.mode === 'glass' ? 'glass' : 'shot';
  if (!num(r.sink, MIN_SINK, mode === 'glass' ? 1 : MAX_SINK) || (mode === 'glass' && r.sink !== 1) || !num(r.level, 0, 1) || r.level! > r.sink!) return newGlass(undefined, mode);
  return { level: r.level!, sink: r.sink!, mode, turn: int(r.turn), pours: int(r.pours), sunk: typeof r.sunk === 'string' ? r.sunk : null };
}
