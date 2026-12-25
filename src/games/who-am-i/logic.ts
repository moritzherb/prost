import { shuffle } from '../../lib/random';
import { seatOf, type Seat } from '../hands/seats';

/*
 * Who am I?: the rules
 * - Everyone writes a name for one other player: somebody everybody knows.
 * - Once all have written, every phone gets the names of all the others, never its own player's.
 * - The table asks: yes or no questions in turn, out loud. Who guessed who they are says so, and their
 *   phone shows their name too.
 * - Over once everybody knows, or when the host shows all names. Nobody wins.
 */

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 12;
export const MAX_NAME = 30;

/** The whole game: only on the host's phone (net/hosted.ts). */
export interface State {
  phase: 'write' | 'guess' | 'over';
  seats: Seat[];
  /** Per seat: the seat it writes for. */
  writesFor: number[];
  /** Per seat: who that player is; null until it's written. */
  names: (string | null)[];
  /** Per seat: guessed it. */
  guessed: boolean[];
}

export type Action = { k: 'start'; seats: Seat[] } | { k: 'write'; name: string } | { k: 'guessed' } | { k: 'show' } | { k: 'again' };

function newGame(seats: Seat[]): State {
  // Round in a ring, in a drawn order: everyone writes once, gets one name and never writes their own.
  const ring = shuffle(seats.map((_, i) => i));
  const writesFor = seats.map((_, i) => ring[(ring.indexOf(i) + 1) % ring.length]);
  return { phase: 'write', seats, writesFor, names: seats.map(() => null), guessed: seats.map(() => false) };
}

/** A name as it's kept: one line, no spaces around it. */
export const tidy = (name: unknown) => (typeof name === 'string' ? name.replace(/\s+/g, ' ').trim().slice(0, MAX_NAME).trim() : '');

/** The game after an action from phone `from`, or null when it isn't allowed. */
export function apply(s: State | null, a: Action, from: string, host: boolean): State | null {
  if (a?.k === 'start') return host && !s && a.seats.length >= MIN_PLAYERS && a.seats.length <= MAX_PLAYERS ? newGame(a.seats) : null;
  if (!s) return null;
  if (a?.k === 'show') return host && s.phase === 'guess' ? { ...s, phase: 'over' } : null;
  if (a?.k === 'again') return host && s.phase === 'over' ? newGame(s.seats) : null;
  const me = seatOf(s.seats, from);
  if (me < 0) return null;
  if (a?.k === 'write' && s.phase === 'write') {
    const name = tidy(a.name);
    if (!name) return null;
    const names = s.names.map((x, i) => (i === s.writesFor[me] ? name : x));
    return { ...s, names, phase: names.every(Boolean) ? 'guess' : 'write' };
  }
  if (a?.k === 'guessed' && s.phase === 'guess') {
    const guessed = s.guessed.map((x, i) => x || i === me);
    return { ...s, guessed, phase: guessed.every(Boolean) ? 'over' : 'guess' };
  }
  return null;
}

/** What one phone is sent. */
export interface View {
  phase: State['phase'];
  seats: Seat[];
  /** This phone's seat, -1 when it only watches. */
  me: number;
  /** The seat this phone writes for (-1: none), and the name it wrote. */
  writesFor: number;
  mine: string | null;
  /** Per seat: has written. */
  wrote: boolean[];
  /** Per seat: who that player is, as far as this phone may know. */
  names: (string | null)[];
  guessed: boolean[];
}

export function viewFor(s: State | null, id: string): View | null {
  if (!s) return null;
  const me = seatOf(s.seats, id);
  const target = me < 0 ? -1 : s.writesFor[me];
  return {
    phase: s.phase,
    seats: s.seats,
    me,
    writesFor: target,
    mine: me < 0 ? null : s.names[target],
    wrote: s.writesFor.map((to) => s.names[to] != null),
    names: s.names.map((x, i) => (s.phase === 'over' || (s.phase === 'guess' && (i !== me || s.guessed[i])) ? x : null)),
    guessed: s.guessed,
  };
}
