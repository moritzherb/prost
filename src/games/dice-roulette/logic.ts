import { fairIndex } from '../../lib/random';

/*
 * Dice Roulette: six cups, numbered 1 to 6, all empty to start. In turn, each player rolls the die.
 * The cup with that number empty: the player fills it (with whatever they like). Full: they drink it,
 * and it's empty again. The roll is drawn first (a fair draw); the screen only shows the die tumbling.
 */

export const CUPS = 6;

export interface Roll {
  /** The cup rolled, 0…5 (shown as 1…6). */
  n: number;
  /** Who rolled (a player's id). */
  by: string;
  /** True: it was empty and got filled; false: it was full and got drunk. */
  filled: boolean;
}

export interface Roulette {
  /** Full or empty, cup by cup. */
  cups: boolean[];
  /** Whose roll it is: an index into the players, in order. */
  turn: number;
  rolls: number;
  last: Roll | null;
}

export type Rnd = (n: number) => number;

export const newRoulette = (): Roulette => ({ cups: Array(CUPS).fill(false), turn: 0, rolls: 0, last: null });

/** Whose roll it is now, out of these players. */
export const rollerOf = (r: Roulette, ids: string[]) => ids[r.turn % Math.max(1, ids.length)] ?? '';

/** The player up rolls: the cup flips (empty to full, or full to empty), and the next player is up. */
export function roll(r: Roulette, ids: string[], rnd: Rnd = fairIndex): Roulette {
  const n = rnd(CUPS);
  const filled = !r.cups[n];
  return {
    cups: r.cups.map((c, i) => (i === n ? !c : c)),
    turn: (r.turn + 1) % Math.max(1, ids.length),
    rolls: r.rolls + 1,
    last: { n, by: rollerOf(r, ids), filled },
  };
}

/** A game from storage, made safe (damaged: a fresh one). */
export function cleanRoulette(raw: unknown): Roulette {
  if (!raw || typeof raw !== 'object') return newRoulette();
  const r = raw as Partial<Roulette>;
  const cups = Array.isArray(r.cups) && r.cups.length === CUPS ? r.cups.map((c) => c === true) : Array(CUPS).fill(false);
  const int = (x: unknown) => (typeof x === 'number' && Number.isInteger(x) && x >= 0 ? x : 0);
  const l = r.last as Partial<Roll> | null | undefined;
  const last = l && typeof l === 'object' && Number.isInteger(l.n) && l.n! >= 0 && l.n! < CUPS && typeof l.by === 'string' ? { n: l.n!, by: l.by, filled: l.filled === true } : null;
  return { cups, turn: int(r.turn), rolls: int(r.rolls), last };
}
