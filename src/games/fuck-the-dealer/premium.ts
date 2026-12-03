import type { FeatureId } from '../../premium/catalog';
import { CLASSIC_FTD, FIRST_TRY_SIPS, SECOND_TRY_SIPS, SURVIVAL_LIVES, VALUES, type FtdRules, type Game } from './logic';

/*
 * Fuck the Dealer's Premium options (master spec 6.5): your own value order, misses before the deck
 * moves on, what a right guess saves up (never more than the classic 6 and 3), Reverse Dealer and
 * Survival, points instead of sips, house rules for right and wrong guesses, all saved as presets.
 */

export { CLASSIC_FTD };
export const LIMITS = { misses: { min: 1, max: 6 }, first: { min: 0, max: FIRST_TRY_SIPS }, second: { min: 0, max: SECOND_TRY_SIPS } };

const clamp = (n: unknown, r: { min: number; max: number }, d: number) => (typeof n === 'number' && Number.isFinite(n) ? Math.min(r.max, Math.max(r.min, Math.round(n))) : d);
const text = (v: unknown) => (typeof v === 'string' ? v.trim().slice(0, 120) : '');

/** Rules as they may be played (an order must hold every value once). */
export function cleanFtd(raw: unknown): FtdRules {
  const r = raw as Partial<FtdRules> | null;
  if (!r || typeof r !== 'object') return CLASSIC_FTD;
  const order = Array.isArray(r.order) && r.order.length === VALUES.length && VALUES.every((v) => r.order!.includes(v)) ? [...r.order] : CLASSIC_FTD.order;
  return {
    order,
    misses: clamp(r.misses, LIMITS.misses, CLASSIC_FTD.misses),
    first: clamp(r.first, LIMITS.first, CLASSIC_FTD.first),
    second: clamp(r.second, LIMITS.second, CLASSIC_FTD.second),
    mode: r.mode === 'reverse' || r.mode === 'survival' ? r.mode : 'classic',
    scoring: r.scoring === 'points' ? 'points' : 'sips',
    onRight: text(r.onRight),
    onWrong: text(r.onWrong),
  };
}

/** What may be played: modes with their feature, the rest with custom rules; classic without Premium. */
export function allowedFtd(raw: unknown, unlocked: (id: FeatureId) => boolean): FtdRules {
  const r = cleanFtd(raw);
  const custom = unlocked('fuck-the-dealer.rules');
  return {
    ...(custom ? r : CLASSIC_FTD),
    mode: r.mode !== 'classic' && unlocked('fuck-the-dealer.modes') ? r.mode : 'classic',
  };
}

/** Survival: a player's lives left. */
export const lives = (g: Game, player: number) => g.lives?.[player] ?? SURVIVAL_LIVES;
