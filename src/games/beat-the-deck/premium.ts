import type { FeatureId } from '../../premium/catalog';
import { CLASSIC_BTD, type BtdRules } from './logic';

/*
 * Beat the Deck's Premium options (master spec 6.24): 5, 9 or 12 places and the difficulty;
 * Survival, Time attack and Perfect run; daily and weekly challenges, challenges of your own and
 * personal records (on the screen, premium/solo.ts). The classic game stays free.
 */

export { CLASSIC_BTD, type BtdRules };
export const PLACE_COUNTS = [5, 9, 12];
export const TIME_LIMIT_S = 180;

export function cleanBtd(raw: unknown): BtdRules {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<keyof BtdRules, unknown>>;
  return {
    places: PLACE_COUNTS.includes(r.places as number) ? (r.places as number) : CLASSIC_BTD.places,
    level: r.level === 'easy' || r.level === 'hard' ? r.level : 'normal',
    mode: r.mode === 'survival' || r.mode === 'time' || r.mode === 'perfect' ? r.mode : 'classic',
  };
}

export function allowedBtd(raw: unknown, unlocked: (id: FeatureId) => boolean): BtdRules {
  const r = cleanBtd(raw);
  const diff = unlocked('beat-the-deck.difficulty');
  return { places: diff ? r.places : CLASSIC_BTD.places, level: diff ? r.level : 'normal', mode: r.mode !== 'classic' && unlocked('beat-the-deck.modes') ? r.mode : 'classic' };
}

export const isClassic = (r: BtdRules) => JSON.stringify(r) === JSON.stringify(CLASSIC_BTD);
