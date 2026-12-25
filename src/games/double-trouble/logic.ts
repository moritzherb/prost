/*
 * Rows (id double-trouble; approved rules): a 6 × 6 board, both sides numbered 1 to 6. On your turn roll a
 * die twice: the first roll picks the row, the second the column. An empty square: you write a rule
 * of your own into it. A square with a rule: do what it says. The game ends when all 36 squares
 * have a rule.
 */

export const SIZE = 6;
export const CELLS = SIZE * SIZE;
export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 10;
/** The longest rule anyone can write (characters). */
export const MAX_RULE = 140;

export type Phase = 'row' | 'col' | 'write' | 'do' | 'over';

export interface Game {
  /** The rules, row by row: index (row − 1) × 6 + (column − 1). */
  cells: (string | null)[];
  current: number;
  phase: Phase;
  /** The row rolled first, then the column. */
  row: number | null;
  col: number | null;
}

export const cellIndex = (row: number, col: number) => (row - 1) * SIZE + (col - 1);

const isDie = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 1 && (v as number) <= SIZE;

export function newGame(players: number, starter: number): Game {
  if (!Number.isInteger(players) || players < 1) throw new Error('no players');
  return { cells: Array(CELLS).fill(null), current: Number.isInteger(starter) && starter >= 0 && starter < players ? starter : 0, phase: 'row', row: null, col: null };
}

export const filled = (g: Game) => g.cells.filter((c) => c != null).length;

/** A rule as it is kept: spaces tidied, at most MAX_RULE characters; empty means none. */
export function cleanRule(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/\s+/g, ' ').trim().slice(0, MAX_RULE).trim();
}

const TINTS = ['orange', 'blue', 'mint', 'pink', 'lilac', 'yellow', 'red', 'indigo', 'teal'];

/** The colour of a square with a rule: any of them, but always the same one for the same square and rule. */
export function tint(index: number, rule: string): string {
  let h = index * 7 + 1;
  for (const c of rule) h = (h * 31 + c.codePointAt(0)!) % 9973;
  return `var(--c-${TINTS[h % TINTS.length]})`;
}

/** A die rolled: first the row, then the column, which leads to the square. */
export function rolled(g: Game, value: number): Game {
  if (!isDie(value)) return g;
  if (g.phase === 'row') return { ...g, phase: 'col', row: value, col: null };
  if (g.phase !== 'col' || g.row == null) return g;
  return { ...g, col: value, phase: g.cells[cellIndex(g.row, value)] == null ? 'write' : 'do' };
}

/** The rule for the empty square just rolled. An empty rule changes nothing. */
export function write(g: Game, players: number, text: string): Game {
  const rule = cleanRule(text);
  if (g.phase !== 'write' || g.row == null || g.col == null || !rule) return g;
  const cells = g.cells.slice();
  cells[cellIndex(g.row, g.col)] = rule;
  const next = { ...g, cells };
  return cells.every((c) => c != null) ? { ...next, phase: 'over' } : pass(next, players);
}

/** The rule on the square was done: the next player's turn. */
export const done = (g: Game, players: number): Game => (g.phase === 'do' ? pass(g, players) : g);

const pass = (g: Game, players: number): Game => ({ ...g, current: (g.current + 1) % Math.max(1, players), phase: 'row', row: null, col: null });

/** A game as saved on the phone, checked: anything damaged starts a new one. */
export function cleanGame(raw: unknown, players: number): Game | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Partial<Game>;
  if (!Array.isArray(r.cells) || r.cells.length !== CELLS) return null;
  const cells = r.cells.map((c) => cleanRule(c) || null);
  const phase: Phase = cells.every((c) => c != null) ? 'over' : r.phase === 'col' && isDie(r.row) ? 'col' : (r.phase === 'write' || r.phase === 'do') && isDie(r.row) && isDie(r.col) ? r.phase : 'row';
  const row = phase === 'col' || phase === 'write' || phase === 'do' ? (r.row as number) : null;
  const col = phase === 'write' || phase === 'do' ? (r.col as number) : null;
  // A square rolled as empty must still be empty (and one with a rule still have it).
  if (row != null && col != null && (phase === 'write') !== (cells[cellIndex(row, col)] == null)) return { cells, current: 0, phase: 'row', row: null, col: null };
  const current = Number.isInteger(r.current) && (r.current as number) >= 0 ? (r.current as number) % Math.max(1, players) : 0;
  return { cells, current, phase, row, col };
}
