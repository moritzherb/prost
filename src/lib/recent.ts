import { load, save } from './storage';

const KEY = 'recent-games';
const KEEP = 3;

/** The games played last, newest first (ids). */
export function recentGames(): string[] {
  const list = load<unknown>(KEY, []);
  return Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string').slice(0, KEEP) : [];
}

/** Remember that a game was just started. */
export function markPlayed(id: string) {
  save(KEY, [id, ...recentGames().filter((x) => x !== id)].slice(0, KEEP));
}

/** How many games the search suggests before anything is typed: a full row. */
export const SUGGESTED = 4;

/** The games the search suggests: the ones played last, then the others in their order, a full row. */
export function suggested(recent: string[], others: string[]): string[] {
  return [...new Set([...recent, ...others])].slice(0, SUGGESTED);
}
