import type { FeatureId } from '../../premium/catalog';
import { CLASSIC_ERS, SLAPS, type Combo, type ErsRules } from './logic';

/*
 * Egyptian Rat Screw's Premium options (master spec 6.19): slap rules on and off, combinations of
 * your own (a value, or two values on top of each other), Chaos and Survival, a tournament and
 * presets. The deck stays as it is: custom deck settings are excluded by the spec.
 */

export { CLASSIC_ERS, type ErsRules };
export const MAX_COMBOS = 6;
const isValue = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 2 && v <= 14;

export function cleanErs(raw: unknown): ErsRules {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<keyof ErsRules, unknown>>;
  const given = (r.slaps && typeof r.slaps === 'object' ? r.slaps : {}) as Record<string, unknown>;
  const slaps = Object.fromEntries(SLAPS.map((k) => [k, typeof given[k] === 'boolean' ? given[k] : true])) as ErsRules['slaps'];
  const custom = (Array.isArray(r.custom) ? r.custom : [])
    .map((c): Combo | null => {
      const x = c as Partial<{ kind: string; v: unknown; a: unknown; b: unknown }>;
      if (x?.kind === 'value' && isValue(x.v)) return { kind: 'value', v: x.v };
      if (x?.kind === 'pair' && isValue(x.a) && isValue(x.b)) return { kind: 'pair', a: x.a, b: x.b };
      return null;
    })
    .filter((c): c is Combo => !!c)
    .slice(0, MAX_COMBOS);
  return { slaps, custom, mode: r.mode === 'chaos' || r.mode === 'survival' ? r.mode : 'classic' };
}

export function allowedErs(raw: unknown, unlocked: (id: FeatureId) => boolean): ErsRules {
  const r = cleanErs(raw);
  const rules = unlocked('rat-screw.rules');
  return { slaps: rules ? r.slaps : CLASSIC_ERS.slaps, custom: rules ? r.custom : [], mode: r.mode !== 'classic' && unlocked('rat-screw.modes') ? r.mode : 'classic' };
}

export const isClassic = (r: ErsRules) => JSON.stringify(r) === JSON.stringify(CLASSIC_ERS);
