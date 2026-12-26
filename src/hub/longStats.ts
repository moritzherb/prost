import type { Played } from '../lib/stats';
import { findGame } from '../games/registry';

/*
 * Long-term stats (spec §5.2, Premium): worked out from the history of finished games on this
 * phone (lib/stats.ts). Only what was recorded: the history starts with the first game after this
 * version, so `since` says from when. Nothing about how much anyone drank.
 */

/** A night runs to 6 in the morning: a game at 1 a.m. still counts for the evening before. */
const NIGHT_SHIFT_MS = 6 * 3_600_000;
const DAY_MS = 86_400_000;

/** The night a game belongs to, as YYYY-MM-DD in local time. */
export function nightOf(at: number) {
  const d = new Date(at - NIGHT_SHIFT_MS);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export interface Trend {
  game: string;
  /** Played in the last 30 days, and in the 30 before. */
  now: number;
  before: number;
}

export interface LongStats {
  /** When the history starts (ms); null: nothing recorded yet. */
  since: number | null;
  total: number;
  /** Nights with at least one game. */
  nights: number;
  /** Different games played, of those in the app. */
  tried: number;
  /** The night with the most games. */
  bestNight: { night: string; games: number } | null;
  /** The weekday (0 Sunday … 6 Saturday) with the most games; null with no history. */
  weekday: number | null;
  /** Games played in the last 60 days, the most played first. */
  trends: Trend[];
  /** The newest games first. */
  recent: Played[];
}

export function longStats(history: Played[], now = Date.now(), recentCount = 20): LongStats {
  const sorted = [...history].sort((a, b) => a.at - b.at);
  const perNight = new Map<string, number>();
  const days = new Array(7).fill(0);
  const trends = new Map<string, Trend>();
  for (const e of sorted) {
    const night = nightOf(e.at);
    perNight.set(night, (perNight.get(night) ?? 0) + 1);
    days[new Date(e.at - NIGHT_SHIFT_MS).getDay()]++;
    const age = now - e.at;
    if (age < 0 || age >= 60 * DAY_MS) continue;
    const t = trends.get(e.g) ?? { game: e.g, now: 0, before: 0 };
    if (age < 30 * DAY_MS) t.now++;
    else t.before++;
    trends.set(e.g, t);
  }
  let bestNight: LongStats['bestNight'] = null;
  for (const [night, games] of perNight) if (!bestNight || games > bestNight.games) bestNight = { night, games };
  const top = Math.max(...days);
  return {
    since: sorted[0]?.at ?? null,
    total: sorted.length,
    nights: perNight.size,
    tried: new Set(sorted.map((e) => e.g).filter((g) => findGame(g))).size,
    bestNight,
    weekday: sorted.length ? days.indexOf(top) : null,
    trends: [...trends.values()].sort((a, b) => b.now - a.now || b.before - a.before || a.game.localeCompare(b.game)),
    recent: sorted.slice(-recentCount).reverse(),
  };
}
