import type { FeatureId } from '../../premium/catalog';
import { TOUR_GAMES } from '../../premium/tournament';
import { CLASSIC_PRESIDENT, type PresidentRules } from './logic';

/*
 * President's Premium options (master spec 6.11): how many cards change hands at the start of a
 * round (or none), the Chaos (revolution) and Reverse modes, and a tournament over 3, 5 or 7
 * rounds; saved as presets. The ranks themselves stay as they are: a custom ranking system is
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
    rounds: TOUR_GAMES.includes(r.rounds as number) ? (r.rounds as number) : 0,
  };
}

export function allowedPresident(raw: unknown, unlocked: (id: FeatureId) => boolean): PresidentRules {
  const r = cleanPresident(raw);
  return {
    exchange: unlocked('president.rules') ? r.exchange : CLASSIC_PRESIDENT.exchange,
    mode: r.mode !== 'classic' && unlocked('president.modes') ? r.mode : 'classic',
    rounds: unlocked('president.tournament') ? r.rounds : 0,
  };
}

export const isClassic = (r: PresidentRules) => JSON.stringify(r) === JSON.stringify(CLASSIC_PRESIDENT);
