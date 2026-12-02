import type { FeatureId } from '../../premium/catalog';
import { CLASSIC_TTT, fromPosition, lineOf, type Mark, type TttRules } from './logic';

/*
 * Mega Tic Tac Toe's Premium options (master spec 6.23): Blitz (a clock per move), best of 3 or 5,
 * Ultimate Challenge (drawn boards count for both), win conditions and time limits, a tournament,
 * start positions of your own (saved, shared), and board designs. The board stays 3×3 of 3×3:
 * the only size the sending rule is fair and playable on here (see the open issues).
 */

export { CLASSIC_TTT, type TttRules };
export const BLITZ = [5, 10, 20];
const MATCHES = ['single', 'best3', 'best5', 'tour3', 'tour5', 'tour7'] as const;

export function cleanTtt(raw: unknown): TttRules {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<keyof TttRules, unknown>>;
  return {
    win: r.win === 'most' || r.win === 'line-most' ? r.win : 'line',
    ultimate: r.ultimate === true,
    blitz: BLITZ.includes(r.blitz as number) ? (r.blitz as number) : 0,
    match: MATCHES.includes(r.match as never) ? (r.match as TttRules['match']) : 'single',
  };
}

/** Board settings (win), modes (Blitz, best of, Ultimate) and the tournament, each with its feature. */
export function allowedTtt(raw: unknown, unlocked: (id: FeatureId) => boolean): TttRules {
  const r = cleanTtt(raw);
  const modes = unlocked('mega-ttt.modes');
  const tour = r.match.startsWith('tour');
  return {
    win: unlocked('mega-ttt.board') ? r.win : 'line',
    ultimate: modes && r.ultimate,
    blitz: modes ? r.blitz : 0,
    match: r.match === 'single' ? 'single' : tour ? (unlocked('mega-ttt.tournament') ? r.match : 'single') : modes ? r.match : 'single',
  };
}

export const isClassic = (r: TttRules) => JSON.stringify(r) === JSON.stringify(CLASSIC_TTT);

/** How many games a match has (1, best of 3/5, a tournament of 3/5/7), and whether it ends early (best of). */
export const matchGames = (m: TttRules['match']) => ({ single: 1, best3: 3, best5: 5, tour3: 3, tour5: 5, tour7: 7 })[m];

export interface Position {
  cells: (Mark | null)[][];
  turn: Mark;
}

/** A start position as it may be played: 9 boards of 9 cells, X/O/empty, not already over. */
export function cleanPosition(raw: unknown): Position | null {
  const r = raw as Partial<Position> | null;
  if (!r || !Array.isArray(r.cells) || r.cells.length !== 9) return null;
  const ok = (c: unknown) => c === 'X' || c === 'O' || c === null;
  if (!r.cells.every((b) => Array.isArray(b) && b.length === 9 && b.every(ok))) return null;
  const turn = r.turn === 'O' ? 'O' : 'X';
  const g = fromPosition(r.cells as (Mark | null)[][], turn);
  // Already decided (a line of boards, or nothing open): not a start position.
  const over = !!lineOf(g.boards, 'X') || !!lineOf(g.boards, 'O') || g.boards.every((o) => o != null);
  return over ? null : { cells: g.cells, turn };
}
