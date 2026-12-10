import { fairIndex } from '../../lib/random';

/*
 * Spin the Bottle. The seats sit in a circle (seat i at i × 360 / N degrees, seat 0 at the top). A
 * spin picks who the bottle lands on first (a fair draw among everyone but the spinner), then works
 * out the angle that ends on that seat; the screen only animates to it. The angle only ever grows,
 * so the bottle always turns the same way, and every spin is kept, so a reload shows the same result.
 */

export interface Spin {
  /** 1, 2, 3…: which spin this is. */
  n: number;
  /** Who spun (a player's id). */
  by: string;
  /** Who it landed on. */
  target: string;
  /** Where the bottle's neck points afterwards, in degrees from the top, clockwise; never smaller than the last. */
  deg: number;
}

export interface Bottle {
  /** Player ids round the circle, in order. */
  seats: string[];
  /** How many spins the game has; null: free play, until someone ends it. */
  rounds: number | null;
  spins: Spin[];
  /** How many spins have finished turning (the last one may still be turning). */
  landed: number;
  /** Ended by hand (free play), or the last round landed. */
  over: boolean;
}

export const MIN_ROUNDS = 5;
export const MAX_ROUNDS = 50;
/** Whole turns before it slows onto the seat: enough to look like a real spin. */
const MIN_TURNS = 4;
const EXTRA_TURNS = 3;

/** Random whole number 0…n − 1. */
export type Rnd = (n: number) => number;

export function newBottle(seats: string[], rounds: number | null): Bottle {
  const r = rounds == null ? null : Math.min(MAX_ROUNDS, Math.max(MIN_ROUNDS, Math.round(rounds)));
  return { seats: [...new Set(seats)], rounds: r, spins: [], landed: 0, over: false };
}

/** The last spin, or null before the first. */
export const lastSpin = (b: Bottle) => b.spins[b.spins.length - 1] ?? null;
/** The bottle is still turning. */
export const turning = (b: Bottle) => b.spins.length > b.landed;

/** Who spins next: the one it last landed on, while they're still at the table; else the first seat. */
export function spinnerOf(b: Bottle): string | null {
  const last = lastSpin(b);
  if (last && b.seats.includes(last.target)) return last.target;
  return b.seats[0] ?? null;
}

/** Who a spin may land on now: everyone at the table but the spinner. */
export function eligible(b: Bottle): string[] {
  const s = spinnerOf(b);
  return b.seats.filter((id) => id !== s);
}

/** The angle of a seat (its middle), degrees from the top. */
export const seatAngle = (i: number, n: number) => (i * 360) / n;

export function canSpin(b: Bottle) {
  return !b.over && !turning(b) && eligible(b).length > 0 && (b.rounds == null || b.spins.length < b.rounds);
}

/**
 * The next spin: the target first (fair among the eligible), then an angle that ends on it, a few
 * whole turns on, off its middle by up to a third of a seat so it doesn't look mechanical.
 */
export function spin(b: Bottle, rnd: Rnd = fairIndex): Bottle {
  if (!canSpin(b)) return b;
  const by = spinnerOf(b)!;
  const pool = eligible(b);
  const target = pool[rnd(pool.length)];
  const n = b.seats.length;
  const prev = lastSpin(b)?.deg ?? 0;
  const slice = 360 / n;
  // Off the middle by −⅓ … +⅓ of a seat, in 21 steps.
  const off = ((rnd(21) - 10) / 10) * (slice / 3);
  const aim = seatAngle(b.seats.indexOf(target), n) + off;
  const ahead = (((aim - prev) % 360) + 360) % 360;
  const deg = prev + (MIN_TURNS + rnd(EXTRA_TURNS)) * 360 + ahead;
  return { ...b, spins: [...b.spins, { n: b.spins.length + 1, by, target, deg: Math.round(deg * 100) / 100 }] };
}

/** Spin `n` stopped turning. Safe to call again (or late, or for an old spin). */
export function land(b: Bottle, n: number): Bottle {
  if (n !== b.spins.length || b.landed >= n) return b;
  const over = b.rounds != null && n >= b.rounds;
  return { ...b, landed: n, over: b.over || over };
}

/** Ended by hand: the spin still turning counts as landed. */
export function finish(b: Bottle): Bottle {
  return b.over ? b : { ...b, landed: b.spins.length, over: true };
}

/**
 * Someone joined or left: the ones still here keep their order, newcomers sit at the end. Never
 * while the bottle turns (the seats it was aimed at must stay put); the caller tries again after.
 */
export function reseat(b: Bottle, ids: string[]): Bottle {
  if (turning(b)) return b;
  const here = new Set(ids);
  const kept = b.seats.filter((id) => here.has(id));
  const seats = [...kept, ...ids.filter((id) => !kept.includes(id))];
  if (seats.length === b.seats.length && seats.every((id, i) => id === b.seats[i])) return b;
  // The bottle points at an angle, not a person: with new seats it would point between them, so it
  // goes back to the top (the next spin starts from there).
  const last = lastSpin(b);
  const spins = last ? [...b.spins.slice(0, -1), { ...last, deg: Math.ceil(last.deg / 360) * 360 + seatAngle(Math.max(0, seats.indexOf(last.target)), seats.length) }] : b.spins;
  return { ...b, seats, spins };
}

/** How often the bottle landed on each player (only spins that finished turning). */
export function tally(b: Bottle): Record<string, number> {
  const out: Record<string, number> = {};
  for (const s of b.spins.slice(0, b.landed)) out[s.target] = (out[s.target] ?? 0) + 1;
  return out;
}

/** A guest's new state is only taken if it's exactly one spin by them, the one whose turn it is. */
export function validGuestSpin(cur: Bottle, next: Bottle, from: string): boolean {
  if (!canSpin(cur) || spinnerOf(cur) !== from) return false;
  if (next.spins.length !== cur.spins.length + 1 || next.landed !== cur.landed || next.over !== cur.over) return false;
  if (next.rounds !== cur.rounds || next.seats.join() !== cur.seats.join()) return false;
  if (JSON.stringify(next.spins.slice(0, -1)) !== JSON.stringify(cur.spins)) return false;
  const s = lastSpin(next)!;
  const prev = lastSpin(cur)?.deg ?? 0;
  return s.n === next.spins.length && s.by === from && eligible(cur).includes(s.target) && Number.isFinite(s.deg) && s.deg >= prev + MIN_TURNS * 360 && s.deg < prev + (MIN_TURNS + EXTRA_TURNS + 1) * 360;
}

/** A stored game, checked (damaged or old: null, start again). */
export function cleanBottle(raw: unknown): Bottle | null {
  const b = raw as Bottle | null;
  if (!b || typeof b !== 'object' || !Array.isArray(b.seats) || !Array.isArray(b.spins)) return null;
  if (!b.seats.every((s) => typeof s === 'string')) return null;
  const spins = b.spins.filter((s) => s && typeof s.target === 'string' && typeof s.by === 'string' && Number.isFinite(s.deg));
  if (spins.length !== b.spins.length) return null;
  const landed = Math.min(spins.length, Math.max(0, Math.floor(Number(b.landed) || 0)));
  const rounds = b.rounds == null ? null : Math.min(MAX_ROUNDS, Math.max(MIN_ROUNDS, Math.round(Number(b.rounds) || MIN_ROUNDS)));
  return { seats: b.seats, rounds, spins, landed, over: !!b.over };
}
