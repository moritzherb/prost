import { fairIndex } from '../../lib/random';

/*
 * Spin the Bottle: a bottle on a board and a button. Where it stops is drawn first (a fair whole
 * degree), then the screen turns it there. The angle only grows, so it always turns the same way,
 * and it is kept, so a reload shows the bottle where it stopped.
 */

export interface Bottle {
  /** Where the neck points, in degrees clockwise from the top; never smaller than before. */
  deg: number;
  /** How many spins so far. */
  spins: number;
}

/** Random whole number 0…n − 1. */
export type Rnd = (n: number) => number;

export const newBottle = (): Bottle => ({ deg: 0, spins: 0 });

/** 4 to 6 whole turns, then on to a stop drawn evenly from all 360 degrees. */
export function spin(b: Bottle, rnd: Rnd = fairIndex): Bottle {
  const turns = 4 + rnd(3);
  const stop = rnd(360);
  const at = ((b.deg % 360) + 360) % 360;
  return { deg: b.deg + turns * 360 + ((stop - at + 360) % 360), spins: b.spins + 1 };
}

/** A bottle from storage, made safe. */
export function cleanBottle(raw: unknown): Bottle {
  const r = (raw ?? {}) as Partial<Bottle>;
  const deg = typeof r.deg === 'number' && Number.isFinite(r.deg) && r.deg >= 0 ? r.deg : 0;
  const spins = typeof r.spins === 'number' && Number.isInteger(r.spins) && r.spins >= 0 ? r.spins : 0;
  return { deg, spins };
}
