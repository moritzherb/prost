import { findGame } from '../games/registry';

/*
 * Game Night plans (spec §9, Premium): games in an order, a time budget (a planning estimate, not
 * a promise), maybe a day it comes round again. Kept on this phone; the plan running now too.
 */

export type Repeat = 'none' | 'weekly' | 'fortnightly' | 'monthly';
export const REPEATS: Repeat[] = ['none', 'weekly', 'fortnightly', 'monthly'];

export interface GameNight {
  id: string;
  name: string;
  /** Game ids, in the order they're played. */
  games: string[];
  /** How long the night is meant to take, in minutes. */
  minutes: number;
  repeat: Repeat;
  /** The first (or only) night: YYYY-MM-DD. */
  date: string | null;
  /** HH:MM, or none. */
  time: string | null;
  /** Shot-o-Clock runs through the night (src/shot). */
  shot?: boolean;
}

/** The night being played: which plan, and how far it's got. */
export interface ActiveNight {
  id: string;
  /** The game up now (an index into the plan's games). */
  at: number;
  /** When it was started (ms): tells one night of a plan from the next (Shot-o-Clock's schedule is per night). */
  since?: number;
}

export const MAX_NIGHTS = 20;
export const MAX_GAMES = 12;
export const NAME_MAX = 40;
export const MIN_MINUTES = 15;
export const MAX_MINUTES = 600;

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** One stored plan made usable (an old or damaged one: what can be kept, else null). */
export function cleanNight(raw: unknown): GameNight | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== 'string' || !r.id) return null;
  const games = Array.isArray(r.games) ? r.games.filter((g): g is string => typeof g === 'string' && !!findGame(g)).slice(0, MAX_GAMES) : [];
  const minutes = Math.round(Number(r.minutes));
  return {
    id: r.id.slice(0, 40),
    name: typeof r.name === 'string' ? r.name.trim().slice(0, NAME_MAX) : '',
    games,
    minutes: Number.isFinite(minutes) ? Math.min(MAX_MINUTES, Math.max(MIN_MINUTES, minutes)) : 120,
    repeat: REPEATS.includes(r.repeat as Repeat) ? (r.repeat as Repeat) : 'none',
    date: typeof r.date === 'string' && DATE.test(r.date) && !Number.isNaN(Date.parse(r.date)) ? r.date : null,
    time: typeof r.time === 'string' && TIME.test(r.time) ? r.time : null,
    ...(r.shot === true ? { shot: true } : {}),
  };
}

export function cleanNights(raw: unknown): GameNight[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: GameNight[] = [];
  for (const n of raw.map(cleanNight)) {
    if (!n || seen.has(n.id)) continue;
    seen.add(n.id);
    out.push(n);
  }
  return out.slice(0, MAX_NIGHTS);
}

export function cleanActive(raw: unknown, nights: GameNight[]): ActiveNight | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const night = nights.find((n) => n.id === r.id);
  const at = Number(r.at);
  if (!night || !Number.isInteger(at) || at < 0 || at >= night.games.length) return null;
  const since = Number(r.since);
  return { id: night.id, at, ...(Number.isFinite(since) && since > 0 ? { since } : {}) };
}

export const newNight = (id: string): GameNight => ({ id, name: '', games: [], minutes: 120, repeat: 'none', date: null, time: null });

/** A copy under a new id, its name marked as the copy. */
export const duplicate = (n: GameNight, id: string, copyName: string): GameNight => ({ ...n, id, name: copyName.slice(0, NAME_MAX), games: [...n.games] });

/** The game at `from` moved one place up (-1) or down (+1). */
export function move(games: string[], from: number, by: -1 | 1): string[] {
  const to = from + by;
  if (from < 0 || from >= games.length || to < 0 || to >= games.length) return games;
  const next = [...games];
  [next[from], next[to]] = [next[to], next[from]];
  return next;
}

const pad = (n: number) => String(n).padStart(2, '0');
const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/**
 * The next night on or after `today` (YYYY-MM-DD), following its repeat; null when it has none
 * or a one-off night is over. Monthly keeps the day of the month (the last day where a month is shorter).
 */
export function nextDate(n: Pick<GameNight, 'date' | 'repeat'>, today: string): string | null {
  if (!n.date) return null;
  if (n.date >= today) return n.date;
  if (n.repeat === 'none') return null;
  const [y, m, d] = n.date.split('-').map(Number);
  const now = new Date(`${today}T12:00:00`);
  if (n.repeat === 'monthly') {
    for (let k = 1; k < 2400; k++) {
      const month = new Date(y, m - 1 + k, 1, 12);
      const last = new Date(month.getFullYear(), month.getMonth() + 1, 0, 12).getDate();
      const at = new Date(month.getFullYear(), month.getMonth(), Math.min(d, last), 12);
      if (at >= now) return ymd(at);
    }
    return null;
  }
  const step = n.repeat === 'weekly' ? 7 : 14;
  const start = new Date(y, m - 1, d, 12);
  const days = Math.round((now.getTime() - start.getTime()) / 86_400_000);
  const at = new Date(start);
  at.setDate(start.getDate() + Math.ceil(days / step) * step);
  return ymd(at);
}

export const todayString = (now = new Date()) => ymd(now);

/**
 * The night being played was edited: stay on the game that was up (its new place), else on the
 * same step as far as the night still goes. A night left without games ends (null).
 */
export function followEdit(active: ActiveNight, before: string[], after: string[]): ActiveNight | null {
  if (!after.length) return null;
  const current = before[active.at];
  const same = after.indexOf(current, Math.min(active.at, after.length - 1));
  const at = same >= 0 ? same : after.indexOf(current) >= 0 ? after.indexOf(current) : Math.min(active.at, after.length - 1);
  return { ...active, at };
}
