import type { FeatureId } from '../../premium/catalog';
import { CLASSIC_HOUSE, type House } from './logic';

/*
 * Mäxchen's Premium options (master spec 6.7): house rules, playing for penalty points or lives
 * instead of sips, and tournaments of a set number of rounds. A lost round costs one point or one
 * life (a Mäxchen its cost in points, but still one life); nothing here asks for more drinking.
 */

export const DEFAULT_HOUSE = CLASSIC_HOUSE;
export type { House };

export type Scoring = { kind: 'sips' } | { kind: 'points'; limit: number } | { kind: 'lives'; lives: number } | { kind: 'tournament'; rounds: number };

export const LIMITS = { points: { min: 3, max: 30 }, lives: { min: 1, max: 10 }, rounds: { min: 3, max: 30 } };

export function cleanHouse(raw: unknown): House {
  const h = raw as Partial<House> | null;
  if (!h || typeof h !== 'object') return DEFAULT_HOUSE;
  return { blindShake: h.blindShake !== false, equalAllowed: h.equalAllowed === true, maexchenCost: h.maexchenCost === 1 ? 1 : 2 };
}

export const allowedHouse = (h: House, unlocked: (id: FeatureId) => boolean) => (unlocked('maexchen.house-rules') ? cleanHouse(h) : DEFAULT_HOUSE);

const clamp = (n: unknown, r: { min: number; max: number }, d: number) => (typeof n === 'number' && Number.isFinite(n) ? Math.min(r.max, Math.max(r.min, Math.round(n))) : d);

/** Scoring as it may be played: sips without Premium (or anything damaged). */
export function allowedScoring(raw: unknown, unlocked: (id: FeatureId) => boolean): Scoring {
  const s = raw as Partial<{ kind: string; limit: number; lives: number; rounds: number }> | null;
  if (!s || typeof s !== 'object') return { kind: 'sips' };
  if (s.kind === 'points' && unlocked('maexchen.scoring')) return { kind: 'points', limit: clamp(s.limit, LIMITS.points, 10) };
  if (s.kind === 'lives' && unlocked('maexchen.scoring')) return { kind: 'lives', lives: clamp(s.lives, LIMITS.lives, 3) };
  if (s.kind === 'tournament' && unlocked('maexchen.tournament')) return { kind: 'tournament', rounds: clamp(s.rounds, LIMITS.rounds, 10) };
  return { kind: 'sips' };
}

/** A lost round: its cost in penalty points (lives: always one). The tally counts points, or lives lost. */
export function loss(tally: Record<string, number>, loser: string, cost: number, s: Scoring): Record<string, number> {
  if (s.kind === 'sips') return tally;
  return { ...tally, [loser]: (tally[loser] ?? 0) + (s.kind === 'lives' ? 1 : cost) };
}

/** Where the game stands after `rounds` rounds: over or not, who won, who's out. */
export function standing(tally: Record<string, number>, ids: string[], s: Scoring, rounds: number): { over: boolean; winners: string[]; out: string[] } {
  const n = (id: string) => tally[id] ?? 0;
  const fewest = () => {
    const low = Math.min(...ids.map(n));
    return ids.filter((id) => n(id) === low);
  };
  if (s.kind === 'points') {
    const out = ids.filter((id) => n(id) >= s.limit);
    return out.length ? { over: true, winners: fewest(), out } : { over: false, winners: [], out: [] };
  }
  if (s.kind === 'lives') {
    const out = ids.filter((id) => n(id) >= s.lives);
    const alive = ids.filter((id) => !out.includes(id));
    return alive.length <= 1 ? { over: true, winners: alive, out } : { over: false, winners: [], out };
  }
  if (s.kind === 'tournament') return rounds >= s.rounds ? { over: true, winners: fewest(), out: [] } : { over: false, winners: [], out: [] };
  return { over: false, winners: [], out: [] };
}
