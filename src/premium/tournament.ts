import type { PresetSpec } from './presets';
/*
 * A tournament over several games (or rounds) of one room card game: each game adds points per
 * seat, and after the set number the best total wins (most for Palace and President, fewest
 * losses for Arschloch). Premium; which games count is the game's business.
 */
export interface Tour {
  games: number;
  played: number;
  /** By seat. */
  score: number[];
}

export const TOUR_GAMES = [3, 5, 7];

export const newTour = (games: number, players: number): Tour => ({ games, played: 0, score: Array<number>(players).fill(0) });
export const tourOver = (t: Tour) => t.played >= t.games;
export const addGame = (t: Tour, points: number[]): Tour => (tourOver(t) ? t : { ...t, played: t.played + 1, score: t.score.map((s, i) => s + (points[i] ?? 0)) });

/** The seats in the lead (ties share it). */
export function leaders(t: Tour, best: 'high' | 'low') {
  const top = best === 'high' ? Math.max(...t.score) : Math.min(...t.score);
  return t.score.flatMap((s, i) => (s === top ? [i] : []));
}

/** A tournament as it may be played, or null. */
export function cleanTour(raw: unknown, players: number): Tour | null {
  const r = raw as Partial<Tour> | null;
  if (!r || typeof r !== 'object' || !TOUR_GAMES.includes(r.games as number)) return null;
  // Scores may be negative (4er's Jacks round, Spellbound's missed bids), never anything but whole numbers.
  if (!Array.isArray(r.score) || r.score.length !== players || !r.score.every((n) => Number.isInteger(n))) return null;
  if (!Number.isInteger(r.played) || (r.played as number) < 0 || (r.played as number) > (r.games as number)) return null;
  return { games: r.games as number, played: r.played as number, score: [...r.score] };
}

/*
 * A rules preset saves the tournament length beside the rules ({...rules, tour}); an older app's
 * rule check drops the extra key, so the preset still loads there.
 */
type WithTour<T> = T & { tour?: number };
/** The spec of a rules preset that also keeps the tournament length (0: none; missing in older presets). */
export const withTour = <T extends object>(spec: PresetSpec<T> & { game: string; kind: string }) => ({
  ...spec,
  data: (raw: unknown): WithTour<T> | null => {
    const rules = spec.data(raw);
    if (!rules) return null;
    const tour = (raw as { tour?: unknown }).tour;
    return tour === 0 || TOUR_GAMES.includes(tour as number) ? { ...rules, tour: tour as number } : rules;
  },
});
/** A picked preset: its rules, and its tournament length (undefined: leave the one picked now). */
export const splitTour = <T extends object>(data: WithTour<T>) => {
  const { tour, ...rules } = data;
  return { rules: rules as T, tour };
};
export const joinTour = <T extends object>(rules: T, tour: number): WithTour<T> => ({ ...rules, tour });
