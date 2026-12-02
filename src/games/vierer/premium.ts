import type { FeatureId } from '../../premium/catalog';
import { CLASSIC_VIERER, POINTS, type FlowKind, type ViererRules } from './logic';

/*
 * 4er's Premium options (master spec 6.26): points of your own, Classic/Hardcore/Strategic, a
 * round sequence of your own (any order, repeats, each a fresh deal), 2 v 2 teams, a tournament
 * and presets of the whole configuration. The classic game stays free and unchanged.
 */

export { CLASSIC_VIERER, type ViererRules };
export const FLOW_MAX = 12;
const KINDS: FlowKind[] = ['queens', 'king', 'tricks', 'jacks'];
const LIMIT = { queen: [0, 50], king: [0, 100], trick: [0, 20], first: [-100, 0], second: [-100, 0] } as const;

export function cleanVierer(raw: unknown): ViererRules {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<keyof ViererRules, unknown>>;
  const p = (r.points && typeof r.points === 'object' ? r.points : {}) as Record<string, unknown>;
  const points = Object.fromEntries(
    (Object.keys(LIMIT) as (keyof typeof LIMIT)[]).map((k) => {
      const v = p[k];
      return [k, typeof v === 'number' && Number.isInteger(v) ? Math.min(LIMIT[k][1], Math.max(LIMIT[k][0], v)) : POINTS[k]];
    }),
  ) as typeof POINTS;
  return {
    points,
    set: r.set === 'hardcore' || r.set === 'strategic' ? r.set : 'classic',
    flow: (Array.isArray(r.flow) ? r.flow : []).filter((k): k is FlowKind => KINDS.includes(k as FlowKind)).slice(0, FLOW_MAX),
    teams: r.teams === true,
  };
}

/** Each part with its feature; classic without Premium. */
export function allowedVierer(raw: unknown, unlocked: (id: FeatureId) => boolean): ViererRules {
  const r = cleanVierer(raw);
  return {
    points: unlocked('vierer.scoring') ? r.points : POINTS,
    set: unlocked('vierer.sets') ? r.set : 'classic',
    flow: unlocked('vierer.flow') ? r.flow : [],
    teams: unlocked('vierer.teams') && r.teams,
  };
}

export const isClassic = (r: ViererRules) => JSON.stringify(r) === JSON.stringify(CLASSIC_VIERER);
