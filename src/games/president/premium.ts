import type { FeatureId } from '../../premium/catalog';
import { CLASSIC_PRESIDENT, type PresidentRules } from './logic';

/*
 * President's Premium options (master spec 6.11): how many cards change hands at the start of a
 * round (or none), the Chaos (revolution) and Reverse modes; saved as presets. The ranks themselves stay as they are: a custom ranking system is
 * excluded by the spec.
 */

export { CLASSIC_PRESIDENT, type PresidentRules };
export const EXCHANGE = { min: 0, max: 3 };

export function cleanPresident(raw: unknown): PresidentRules {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<keyof PresidentRules, unknown>>;
  const n = r.exchange;
  return {
    exchange: typeof n === 'number' && Number.isFinite(n) ? Math.min(EXCHANGE.max, Math.max(EXCHANGE.min, Math.round(n))) : CLASSIC_PRESIDENT.exchange,
    mode: r.mode === 'chaos' || r.mode === 'reverse' ? r.mode : 'classic',
  };
}

export function allowedPresident(raw: unknown, unlocked: (id: FeatureId) => boolean): PresidentRules {
  const r = cleanPresident(raw);
  return {
    exchange: unlocked('president.rules') ? r.exchange : CLASSIC_PRESIDENT.exchange,
    mode: r.mode !== 'classic' && unlocked('president.modes') ? r.mode : 'classic',
  };
}

export const isClassic = (r: PresidentRules) => JSON.stringify(r) === JSON.stringify(CLASSIC_PRESIDENT);
