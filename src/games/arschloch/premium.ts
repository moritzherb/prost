import type { FeatureId } from '../../premium/catalog';
import { CLASSIC_ARSCH, LOWEST, ACE, type ArschRules } from './logic';

/*
 * Arschloch's Premium options (master spec 6.12): which value (and how many of it) makes the
 * Arschloch instead of four Jacks, what four of a kind hand out (never more than 3), and the
 * Double Trouble and No Mercy modes; saved as presets. With any of them, a pile taken up costs at
 * most 10 sips.
 */

export { CLASSIC_ARSCH, type ArschRules };
export const LIMITS = { count: [3, 4], quadSips: { min: 0, max: 3 } };

export function cleanArsch(raw: unknown): ArschRules {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<keyof ArschRules, unknown>>;
  const loser = typeof r.loser === 'number' ? r.loser : NaN;
  const quad = typeof r.quadSips === 'number' ? r.quadSips : NaN;
  return {
    loser: Number.isInteger(loser) && loser >= LOWEST && loser <= ACE ? loser : CLASSIC_ARSCH.loser,
    count: LIMITS.count.includes(r.count as number) ? (r.count as number) : CLASSIC_ARSCH.count,
    quadSips: Number.isFinite(quad) ? Math.min(LIMITS.quadSips.max, Math.max(LIMITS.quadSips.min, Math.round(quad))) : CLASSIC_ARSCH.quadSips,
    mode: r.mode === 'double' || r.mode === 'nomercy' ? r.mode : 'classic',
  };
}

export function allowedArsch(raw: unknown, unlocked: (id: FeatureId) => boolean): ArschRules {
  const r = cleanArsch(raw);
  return { ...(unlocked('arschloch.rules') ? r : CLASSIC_ARSCH), mode: r.mode !== 'classic' && unlocked('arschloch.modes') ? r.mode : 'classic' };
}

export const isClassic = (r: ArschRules) => JSON.stringify(r) === JSON.stringify(CLASSIC_ARSCH);
