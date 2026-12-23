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
  /** In "Things to do" (Premium): the prompt for the one it stopped on (an index in PROMPTS), else null. */
  prompt: number | null;
}

/** Random whole number 0…n − 1. */
export type Rnd = (n: number) => number;

export const newBottle = (): Bottle => ({ deg: 0, spins: 0, prompt: null });

/**
 * 4 to 6 whole turns, then on to a stop drawn evenly from all 360 degrees. With `prompts` (how many
 * there are, in "Things to do"), a prompt for whoever it stops on: never the one just given.
 */
export function spin(b: Bottle, rnd: Rnd = fairIndex, prompts = 0): Bottle {
  const turns = 4 + rnd(3);
  const stop = rnd(360);
  const at = ((b.deg % 360) + 360) % 360;
  let prompt: number | null = null;
  if (prompts > 1) {
    prompt = rnd(prompts - (b.prompt == null ? 0 : 1));
    if (b.prompt != null && prompt >= b.prompt) prompt++;
  } else if (prompts === 1) prompt = 0;
  return { deg: b.deg + turns * 360 + ((stop - at + 360) % 360), spins: b.spins + 1, prompt };
}

/** A bottle from storage, made safe. */
export function cleanBottle(raw: unknown): Bottle {
  const r = (raw ?? {}) as Partial<Bottle>;
  const deg = typeof r.deg === 'number' && Number.isFinite(r.deg) && r.deg >= 0 ? r.deg : 0;
  const spins = typeof r.spins === 'number' && Number.isInteger(r.spins) && r.spins >= 0 ? r.spins : 0;
  const prompt = typeof r.prompt === 'number' && Number.isInteger(r.prompt) && r.prompt >= 0 ? r.prompt : null;
  return { deg, spins, prompt };
}
