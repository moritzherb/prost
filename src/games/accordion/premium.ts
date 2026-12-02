import type { FeatureId } from '../../premium/catalog';
import { CLASSIC_ACC, type AccRules } from './logic';

/*
 * Accordion's Premium options (master spec 6.25): rule sets (only rank, only suit, longer moves),
 * difficulty (deck size, cards dealt at the start, how far moves reach), undo and history, daily and
 * weekly challenges and challenges of your own (on the screen). The classic game stays free.
 */

export { CLASSIC_ACC, type AccRules };
export const DECKS = [52, 40, 32];
export const START = { min: 1, max: 4 };

export function cleanAcc(raw: unknown): AccRules {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<keyof AccRules, unknown>>;
  const start = r.start;
  return {
    match: r.match === 'rank' || r.match === 'suit' ? r.match : 'both',
    reach: r.reach === 'easy' || r.reach === 'hard' || r.reach === 'far' ? r.reach : 'classic',
    deck: DECKS.includes(r.deck as number) ? (r.deck as number) : 52,
    start: typeof start === 'number' && Number.isInteger(start) && start >= START.min && start <= START.max ? start : 1,
  };
}

/** Rule sets (match, longer reach) with their feature; difficulty (deck, start, easy/hard reach) with its own. */
export function allowedAcc(raw: unknown, unlocked: (id: FeatureId) => boolean): AccRules {
  const r = cleanAcc(raw);
  const rules = unlocked('accordion.rules');
  const diff = unlocked('accordion.difficulty');
  const reach = r.reach === 'far' ? (rules ? 'far' : 'classic') : r.reach === 'classic' ? 'classic' : diff ? r.reach : 'classic';
  return { match: rules ? r.match : 'both', reach, deck: diff ? r.deck : 52, start: diff ? r.start : 1 };
}

export const isClassic = (r: AccRules) => JSON.stringify(r) === JSON.stringify(CLASSIC_ACC);
