import { fairIndex } from '../../lib/random';

/*
 * Dice Roulette: six cups, numbered 1 to 6, all empty to start. In turn, each player rolls the die.
 * The cup with that number empty: the player fills it (with whatever they like) and the next player is
 * up. Full: they drink it, it's empty again, and they roll again, until they hit an empty cup. (Clean
 * table: no filling, so every roll passes the die on.) The roll is drawn first (a fair draw); the screen
 * only shows the die tumbling.
 */

export const CUPS = 6;

/** Classic: fill empty cups, drink full ones, no end. Clean table: all full, empty them all. */
export type Mode = 'classic' | 'clean';
export type GlassKind = 'tumbler' | 'beer' | 'wine' | 'water';
export const GLASS_KINDS: readonly GlassKind[] = ['tumbler', 'beer', 'wine', 'water'];

export interface Roll {
  /** The cup rolled, 0…5 (shown as 1…6). */
  n: number;
  /** Who rolled (a player's id). */
  by: string;
  /** True: it was empty and got filled; false: it was full and got drunk. */
  filled: boolean;
  /** Clean table only: the cup was already empty, nothing happens. */
  skipped?: boolean;
}

export interface Roulette {
  mode: Mode;
  glass: GlassKind;
  /** Full or empty, cup by cup. */
  cups: boolean[];
  /** Whose roll it is: an index into the players, in order. */
  turn: number;
  rolls: number;
  last: Roll | null;
}

export type Rnd = (n: number) => number;

export const newRoulette = (mode: Mode = 'classic', glass: GlassKind = 'tumbler'): Roulette => ({ mode, glass, cups: Array(CUPS).fill(mode === 'clean'), turn: 0, rolls: 0, last: null });

/** Clean table: every cup is empty, the game is over. */
export const isClean = (r: Roulette) => r.mode === 'clean' && r.rolls > 0 && r.cups.every((c) => !c);

/** A fresh game with the same mode and glasses. */
export const again = (r: Roulette) => newRoulette(r.mode, r.glass);

/** Whose roll it is now, out of these players. */
export const rollerOf = (r: Roulette, ids: string[]) => ids[r.turn % Math.max(1, ids.length)] ?? '';

/** The player up rolls: the cup flips (empty to full, or full to empty). Filling one passes the die on; drinking one (classic) keeps it. */
export function roll(r: Roulette, ids: string[], rnd: Rnd = fairIndex): Roulette {
  if (isClean(r)) return r;
  const n = rnd(CUPS);
  const filled = !r.cups[n];
  const skipped = r.mode === 'clean' && filled;
  return {
    ...r,
    cups: r.cups.map((c, i) => (i === n && !skipped ? !c : c)),
    turn: !filled && !skipped && r.mode === 'classic' ? r.turn : (r.turn + 1) % Math.max(1, ids.length),
    rolls: r.rolls + 1,
    last: skipped ? { n, by: rollerOf(r, ids), filled: false, skipped: true } : { n, by: rollerOf(r, ids), filled },
  };
}

/** A game from storage, made safe (damaged: a fresh one). */
export function cleanRoulette(raw: unknown): Roulette {
  if (!raw || typeof raw !== 'object') return newRoulette();
  const r = raw as Partial<Roulette>;
  const mode: Mode = r.mode === 'clean' ? 'clean' : 'classic';
  const glass: GlassKind = GLASS_KINDS.includes(r.glass as GlassKind) ? (r.glass as GlassKind) : 'tumbler';
  const cups = Array.isArray(r.cups) && r.cups.length === CUPS ? r.cups.map((c) => c === true) : Array(CUPS).fill(mode === 'clean');
  const int = (x: unknown) => (typeof x === 'number' && Number.isInteger(x) && x >= 0 ? x : 0);
  const l = r.last as Partial<Roll> | null | undefined;
  const last = l && typeof l === 'object' && Number.isInteger(l.n) && l.n! >= 0 && l.n! < CUPS && typeof l.by === 'string' ? { n: l.n!, by: l.by, filled: l.filled === true, ...(l.skipped === true ? { skipped: true } : {}) } : null;
  return { mode, glass, cups, turn: int(r.turn), rolls: int(r.rolls), last };
}
