import type { FeatureId } from '../../premium/catalog';
import { DEFAULT_RULES, TEAM_TARGET, type Rules } from './logic';

/*
 * 5000's Premium settings (master spec 6.6): the target, the entry threshold and the penalty for a
 * first roll without points; rule sets saved, shared and loaded as presets; team mode, always to
 * 5,000. Custom scoring is excluded (the spec rejected it): what dice are worth never changes.
 */

export { DEFAULT_RULES, TEAM_TARGET };

const LIMITS = {
  target: { min: 1000, max: 20000, step: 500 },
  entry: { min: 0, max: 1000, step: 50 },
  penalty: { min: 0, max: 1000, step: 50 },
} as const;
export { LIMITS };

const fit = (v: unknown, l: { min: number; max: number; step: number }, fallback: number) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(l.max, Math.max(l.min, Math.round(v / l.step) * l.step)) : fallback;

/** Rules as they may be played: in range, in steps the dice can score (all scores are 50s). */
export function cleanRules(raw: unknown): Rules {
  const r = raw as Partial<Rules> | null;
  if (!r || typeof r !== 'object') return DEFAULT_RULES;
  return { target: fit(r.target, LIMITS.target, DEFAULT_RULES.target), entry: fit(r.entry, LIMITS.entry, DEFAULT_RULES.entry), penalty: fit(r.penalty, LIMITS.penalty, DEFAULT_RULES.penalty) };
}

/** The classic rules without Premium. */
export const allowedRules = (r: Rules, unlocked: (id: FeatureId) => boolean) => (unlocked('five-thousand.rules') ? cleanRules(r) : DEFAULT_RULES);

/** Team counts that split this many players into equal teams of two or more (unequal teams would give one team more turns). */
export const teamCounts = (players: number) => Array.from({ length: Math.floor(players / 2) - 1 }, (_, i) => i + 2).filter((n) => players % n === 0);

/** Team mode: seats take turns team by team (seat i plays for team i mod n); equal teams of two or more only. */
export function teamSeats(players: number, teams: number): number[] | null {
  if (teams < 2 || players < teams * 2 || players % teams !== 0) return null;
  return Array.from({ length: players }, (_, i) => i % teams);
}
