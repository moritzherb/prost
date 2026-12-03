import type { FeatureId } from '../../premium/catalog';
import { CLASSIC_PALACE, SPECIALS, type Effect, type PalaceRules } from './logic';

/*
 * Palace's Premium options (master spec 6.10): what the 2, 3, 7 and 10 do (or nothing), and the
 * Chaos and Hardcore modes; saved as presets. How the cards are dealt (the starting setup) stays
 * as it is: it is excluded by the spec.
 */

export { CLASSIC_PALACE, type PalaceRules };
export const EFFECTS: Effect[] = ['reset', 'copy', 'lower', 'burn', 'none'];

/** Rules as they may be played: known effects and modes only, the rest classic. */
export function cleanPalace(raw: unknown): PalaceRules {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<{ effects: Record<string, unknown>; mode: unknown }>;
  const given = r.effects && typeof r.effects === 'object' ? r.effects : {};
  const effects = Object.fromEntries(SPECIALS.map((v) => [v, EFFECTS.includes(given[v] as Effect) ? given[v] : CLASSIC_PALACE.effects[v]])) as PalaceRules['effects'];
  return { effects, mode: r.mode === 'chaos' || r.mode === 'hardcore' ? r.mode : 'classic' };
}

/** What may be played: effects with custom rules, modes with the modes; classic without Premium. */
export function allowedPalace(raw: unknown, unlocked: (id: FeatureId) => boolean): PalaceRules {
  const r = cleanPalace(raw);
  return { effects: unlocked('palace.rules') ? r.effects : CLASSIC_PALACE.effects, mode: r.mode !== 'classic' && unlocked('palace.modes') ? r.mode : 'classic' };
}

export const isClassic = (r: PalaceRules) => JSON.stringify(r) === JSON.stringify(CLASSIC_PALACE);
