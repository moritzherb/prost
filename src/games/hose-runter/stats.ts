import { load, save } from '../../lib/storage';
import type { Seat } from './logic';

/*
 * Long-term Pants Down stats, kept on this phone only (Premium shows them, master spec Q19).
 * Every phone counts the games it saw end; the numbers for "you" only count games this phone
 * played in. Cloud sync is Phase 4 (docs/PREMIUM_AUDIT_PHASE3.md).
 */

export interface PlayerStats {
  /** The name they had in their latest game. */
  name: string;
  games: number;
  wins: number;
  lost: number;
}

export interface HoseStats {
  games: number;
  wins: number;
  /** Lives lost in all those games. */
  lost: number;
  /** Fewest lives lost in a game you won. */
  best: number | null;
  /** Everyone this phone played with or watched, by their phone's id. */
  players: Record<string, PlayerStats>;
  /** The game counted last, so a reload or a second end screen doesn't count it again. */
  last: string | null;
}

export const EMPTY_STATS: HoseStats = { games: 0, wins: 0, lost: 0, best: null, players: {}, last: null };
const KEY = 'hose-runter:stats';

const count = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0);

export function cleanStats(raw: unknown): HoseStats {
  if (!raw || typeof raw !== 'object') return EMPTY_STATS;
  const r = raw as Partial<HoseStats>;
  const players: Record<string, PlayerStats> = {};
  if (r.players && typeof r.players === 'object') {
    for (const [id, p] of Object.entries(r.players)) {
      if (!p || typeof p !== 'object') continue;
      players[id] = { name: typeof p.name === 'string' ? p.name : '', games: count(p.games), wins: count(p.wins), lost: count(p.lost) };
    }
  }
  return {
    games: count(r.games),
    wins: Math.min(count(r.wins), count(r.games)),
    lost: count(r.lost),
    best: typeof r.best === 'number' && r.best >= 0 ? Math.floor(r.best) : null,
    players,
    last: typeof r.last === 'string' ? r.last : null,
  };
}

/** Adds one finished game. `key` names the game: the same key twice counts once. */
export function addGame(stats: HoseStats, seats: Seat[], winnerId: string | null, myId: string, key: string): HoseStats {
  if (stats.last === key) return stats;
  const players = { ...stats.players };
  for (const s of seats) {
    const p = players[s.id] ?? { name: s.name, games: 0, wins: 0, lost: 0 };
    players[s.id] = { name: s.name, games: p.games + 1, wins: p.wins + (s.id === winnerId ? 1 : 0), lost: p.lost + (s.lost ?? 0) };
  }
  const me = seats.find((s) => s.id === myId);
  if (!me) return { ...stats, players, last: key };
  const won = me.id === winnerId;
  const lost = me.lost ?? 0;
  return {
    games: stats.games + 1,
    wins: stats.wins + (won ? 1 : 0),
    lost: stats.lost + lost,
    best: won && (stats.best == null || lost < stats.best) ? lost : stats.best,
    players,
    last: key,
  };
}

export const loadStats = () => cleanStats(load<unknown>(KEY, null));

export function recordGame(seats: Seat[], winnerId: string | null, myId: string, key: string) {
  const before = loadStats();
  const after = addGame(before, seats, winnerId, myId, key);
  if (after !== before) save(KEY, after);
}

/** What the stats screen shows: losses, win rate (%), average lives lost (one decimal), players by games played. */
export function summary(s: HoseStats, myId: string) {
  return {
    games: s.games,
    wins: s.wins,
    losses: s.games - s.wins,
    rate: s.games ? Math.round((s.wins / s.games) * 100) : 0,
    lost: s.lost,
    average: s.games ? Math.round((s.lost / s.games) * 10) / 10 : 0,
    best: s.best,
    players: Object.entries(s.players)
      .filter(([id]) => id !== myId)
      .map(([id, p]) => ({ id, ...p }))
      .sort((a, b) => b.games - a.games || b.wins - a.wins || a.name.localeCompare(b.name)),
  };
}
