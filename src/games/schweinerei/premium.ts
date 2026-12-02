import type { FeatureId } from '../../premium/catalog';
import { POSE_ODDS, type Bonus, type Pose, type Rules } from './logic';

/*
 * Schweinerei's Premium options (master spec 6.8): risk mode (points only, never more drinks),
 * custom challenges (your own bonus throws, and the points to win) saved, shared and loaded as
 * presets, and tournaments: best of 3, 5 or 7 games. The pigs' look is a cosmetic
 * (premium/cosmetics.ts THROW_LOOKS): same shape, same odds.
 */

export const TARGETS = { min: 50, max: 300, step: 10 };
export const MAX_BONUSES = 12;
const POSES = POSE_ODDS.map(([p]) => p);

function cleanBonus(raw: unknown): Bonus | null {
  const b = raw as Partial<Bonus> | null;
  if (!b || typeof b !== 'object' || !Array.isArray(b.poses)) return null;
  const poses = [...new Set(b.poses.filter((p): p is Pose => POSES.includes(p as Pose)))];
  const count = Math.round(Number(b.count));
  const points = Math.round(Number(b.points) / 5) * 5;
  if (!poses.length || !(count >= 1 && count <= 10) || !(points >= 5 && points <= 50)) return null;
  return { count, poses, points };
}

/** Rules as they may be played: a target in range, only sound bonus throws (none: the classic ones). */
export function cleanRules(raw: unknown): Rules {
  const r = raw as Partial<Rules> | null;
  if (!r || typeof r !== 'object') return {};
  const out: Rules = {};
  if (typeof r.target === 'number' && Number.isFinite(r.target)) out.target = Math.min(TARGETS.max, Math.max(TARGETS.min, Math.round(r.target / TARGETS.step) * TARGETS.step));
  out.risk = r.risk === true;
  const bonuses = (Array.isArray(r.bonuses) ? r.bonuses : []).map(cleanBonus).filter((b): b is Bonus => !!b).slice(0, MAX_BONUSES);
  if (bonuses.length) out.bonuses = bonuses;
  return out;
}

/** What may be played: risk mode with its feature, target and bonus throws with custom challenges; nothing without Premium. */
export function allowedRules(raw: unknown, unlocked: (id: FeatureId) => boolean): Rules {
  const r = cleanRules(raw);
  const out: Rules = {};
  if (r.risk && unlocked('schweinerei.risk')) out.risk = true;
  if (unlocked('schweinerei.challenges')) {
    if (r.target != null) out.target = r.target;
    if (r.bonuses) out.bonuses = r.bonuses;
  }
  return out;
}

/** Best of n games: whoever has won more than half of them, else nobody yet. */
export function tournamentWinner(wins: Record<string, number>, bestOf: number): string | null {
  const need = Math.floor(bestOf / 2) + 1;
  return Object.entries(wins).find(([, n]) => n >= need)?.[0] ?? null;
}
