import type { FeatureId } from '../../premium/catalog';
import { POSE_ODDS, type Bonus, type Pose, type Rules } from './logic';

/*
 * Schweinerei's Premium options (master spec 6.8): risk mode (points only, never more drinks),
 * custom challenges (your own bonus throws) saved, shared and loaded as
 * presets. The pigs' look is a cosmetic
 * (premium/cosmetics.ts THROW_LOOKS): same shape, same odds.
 */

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

/** Rules as they may be played: only sound bonus throws (none: the classic ones). A target in an old preset is dropped: a game lasts the rounds picked at the start. */
export function cleanRules(raw: unknown): Rules {
  const r = raw as Partial<Rules> | null;
  if (!r || typeof r !== 'object') return {};
  const out: Rules = {};
  out.risk = r.risk === true;
  const bonuses = (Array.isArray(r.bonuses) ? r.bonuses : []).map(cleanBonus).filter((b): b is Bonus => !!b).slice(0, MAX_BONUSES);
  if (bonuses.length) out.bonuses = bonuses;
  return out;
}

/** What may be played: risk mode with its feature, bonus throws with custom challenges; nothing without Premium. */
export function allowedRules(raw: unknown, unlocked: (id: FeatureId) => boolean): Rules {
  const r = cleanRules(raw);
  const out: Rules = {};
  if (r.risk && unlocked('schweinerei.risk')) out.risk = true;
  if (unlocked('schweinerei.challenges') && r.bonuses) out.bonuses = r.bonuses;
  return out;
}
