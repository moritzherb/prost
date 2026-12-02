import type { FeatureId } from '../../premium/catalog';
import { CLASSIC_SPEED, type SpeedRules } from './logic';

/*
 * Speed's Premium options (master spec 6.9): hand limit and starting cards (speed.rules), Best of
 * 3/5, Sudden Death and Team Relay (speed.modes), the whole match saved as presets. The classic
 * duel stays free. Checked again whenever a game is dealt.
 */

export { CLASSIC_SPEED, SUDDEN_PILE, type SpeedRules } from './logic';
export const HAND = { min: 3, max: 7 };
export const PILE = { min: 10, max: 20 };
const MODES = ['classic', 'sudden', 'relay'] as const;
const BEST = [1, 3, 5] as const;

const clamp = (n: unknown, r: { min: number; max: number }, fallback: number) => (typeof n === 'number' && Number.isFinite(n) ? Math.min(r.max, Math.max(r.min, Math.round(n))) : fallback);

export function cleanSpeed(raw: unknown): SpeedRules {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<keyof SpeedRules, unknown>>;
  return {
    hand: clamp(r.hand, HAND, CLASSIC_SPEED.hand),
    pile: clamp(r.pile, PILE, CLASSIC_SPEED.pile),
    mode: MODES.includes(r.mode as SpeedRules['mode']) ? (r.mode as SpeedRules['mode']) : 'classic',
    best: BEST.includes(r.best as SpeedRules['best']) ? (r.best as SpeedRules['best']) : 1,
  };
}

export function allowedSpeed(raw: unknown, unlocked: (id: FeatureId) => boolean): SpeedRules {
  const r = cleanSpeed(raw);
  const rules = unlocked('speed.rules');
  const modes = unlocked('speed.modes');
  return { hand: rules ? r.hand : CLASSIC_SPEED.hand, pile: rules ? r.pile : CLASSIC_SPEED.pile, mode: modes ? r.mode : 'classic', best: modes ? r.best : 1 };
}

export const isClassic = (r: SpeedRules) => JSON.stringify(r) === JSON.stringify(CLASSIC_SPEED);

/** A match over several games: who has won how many (seat 0 / 1, or team 1 / 2), and the game in play (from 0). */
export interface Series {
  best: number;
  wins: [number, number];
  duel: number;
}

/** Best of 3/5 or a relay (always at least best of 3); Sudden Death and a single game: none. */
export function newSeries(r: SpeedRules): Series | null {
  if (r.mode === 'sudden') return null;
  const best = r.mode === 'relay' ? Math.max(3, r.best) : r.best;
  return best > 1 ? { best, wins: [0, 0], duel: 0 } : null;
}

export const addDuel = (s: Series, winner: 0 | 1): Series => ({ ...s, wins: winner === 0 ? [s.wins[0] + 1, s.wins[1]] : [s.wins[0], s.wins[1] + 1], duel: s.duel + 1 });

/** The side that has won the majority, or null while the match goes on. */
export const seriesWinner = (s: Series): 0 | 1 | null => (s.wins[0] * 2 > s.best ? 0 : s.wins[1] * 2 > s.best ? 1 : null);

/** Team Relay: who plays duel `n` (from 0), the next player of each team in turn. */
export const duelSeats = <T,>(teams: [T[], T[]], n: number): [T, T] => [teams[0][n % teams[0].length], teams[1][n % teams[1].length]];

/** A series as a peer sent it (only whole numbers that fit), or null. */
export function cleanSeries(raw: unknown): Series | null {
  const s = raw as Partial<Series> | null;
  if (!s || typeof s !== 'object' || ![3, 5].includes(s.best as number) || !Array.isArray(s.wins) || s.wins.length !== 2) return null;
  const ok = (n: unknown) => Number.isInteger(n) && (n as number) >= 0 && (n as number) <= 5;
  if (!s.wins.every(ok) || !ok(s.duel)) return null;
  return { best: s.best as number, wins: [s.wins[0], s.wins[1]], duel: s.duel as number };
}
