import { cloudFail, signedIn } from '../net/cloud';
import { lastAnswer } from '../net/last';

/*
 * Daily and weekly challenges (docs/PHASE5_ECONOMY.md, "Corrections", E6; supabase/migrations/
 * 20261231000000_challenges.sql). The server counts verified games and pays once per period; the
 * app only shows progress and asks to claim.
 */

export type Metric = 'games' | 'tried' | 'long' | 'room' | 'wins';
export interface Challenge {
  id: string;
  period: 'daily' | 'weekly';
  metric: Metric;
  target: number;
  progress: number;
  coins: number;
  claimed: boolean;
  endsAt: number;
}

const METRICS: readonly string[] = ['games', 'tried', 'long', 'room', 'wins'];
const count = (x: unknown) => (typeof x === 'number' && Number.isInteger(x) && x >= 0 ? x : null);

/** challenges_mine(), checked: rows that aren't a known challenge are left out. */
export function cleanChallenges(raw: unknown): Challenge[] {
  const list = raw && typeof raw === 'object' ? (raw as { challenges?: unknown }).challenges : null;
  if (!Array.isArray(list)) return [];
  return list.flatMap((x): Challenge[] => {
    if (!x || typeof x !== 'object') return [];
    const r = x as Record<string, unknown>;
    const target = count(r.target);
    const progress = count(r.progress);
    const coins = count(r.coins);
    const endsAt = typeof r.ends_at === 'string' ? Date.parse(r.ends_at) : NaN;
    if (typeof r.id !== 'string' || (r.period !== 'daily' && r.period !== 'weekly') || !METRICS.includes(r.metric as string)) return [];
    if (!target || progress === null || coins === null || Number.isNaN(endsAt)) return [];
    return [{ id: r.id, period: r.period, metric: r.metric as Metric, target, progress: Math.min(progress, target), coins, claimed: r.claimed === true, endsAt }];
  });
}

export const lastChallenges = lastAnswer<Challenge[]>();
export async function fetchChallenges(): Promise<Challenge[]> {
  const { data, error } = await (await signedIn()).rpc('challenges_mine');
  if (error) cloudFail(error);
  return lastChallenges.set(cleanChallenges(data));
}

/** Claims a finished challenge; the server checks it and pays at most once a period. */
export async function claimChallenge(id: string): Promise<void> {
  const { error } = await (await signedIn()).rpc('challenge_claim', { p_challenge: id });
  if (error) cloudFail(error);
}
