/**
 * Mega Tic Tac Toe: nine small boards in a big one. Where you play in a small board sends the
 * other player to the small board in that same place. Win a small board and it's yours (a big X or
 * O); full without a winner, it's nobody's. Sent to a board that's decided: play anywhere still
 * open. Three small boards in a row win the game.
 */

export type Mark = 'X' | 'O';
export type Owner = Mark | 'draw' | null;

export const LINES = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
  [0, 4, 8],
  [2, 4, 6],
] as const;

/** How a game is played (Premium may change it, premium.ts). */
export interface TttRules {
  /** Three boards in a row (classic); the most boards once all are decided; a line, or else the most boards. */
  win: 'line' | 'most' | 'line-most';
  /** Ultimate Challenge: a drawn small board counts for both players in a line. */
  ultimate: boolean;
  /** Blitz: seconds per move (0: no clock). Time up: a legal move is made for the player. */
  blitz: number;
  /** One game, best of 3 or 5, or a tournament of 3, 5 or 7 games (points). */
  match: 'single' | 'best3' | 'best5' | 'tour3' | 'tour5' | 'tour7';
}
export const CLASSIC_TTT: TttRules = { win: 'line', ultimate: false, blitz: 0, match: 'single' };

export interface Game {
  /** cells[board][cell], both 0–8, row by row. */
  cells: (Mark | null)[][];
  /** Who has each small board. */
  boards: Owner[];
  /** The winning line of each small board that was won. */
  lines: (number[] | null)[];
  /** Where the next mark must go (null: any open board). */
  next: number | null;
  turn: Mark;
  /** 'draw': every board decided and no three in a row. */
  winner: Mark | 'draw' | null;
  /** The big winning line (boards). */
  line: number[] | null;
  last: { board: number; cell: number } | null;
  moves: number;
  /** The rules played (absent: the classic ones). */
  rules?: TttRules;
}

export function newGame(first: Mark = 'X'): Game {
  return {
    cells: Array.from({ length: 9 }, () => Array<Mark | null>(9).fill(null)),
    boards: Array<Owner>(9).fill(null),
    lines: Array<number[] | null>(9).fill(null),
    next: null,
    turn: first,
    winner: null,
    line: null,
    last: null,
    moves: 0,
  };
}

/** Three of one mark in a row: that line (`draws`: a drawn board counts for anyone). */
export function lineOf(marks: (Owner | Mark | null)[], mark: Mark, draws = false): number[] | null {
  for (const l of LINES) if (l.every((i) => marks[i] === mark || (draws && marks[i] === 'draw'))) return [...l];
  return null;
}

/** Who has more small boards (a tie: a draw). */
const most = (boards: Owner[]): Mark | 'draw' => {
  const x = boards.filter((o) => o === 'X').length;
  const o = boards.filter((b) => b === 'O').length;
  return x > o ? 'X' : o > x ? 'O' : 'draw';
};

/** May the player whose turn it is put a mark here? */
export function canPlay(g: Game, board: number, cell: number) {
  return !g.winner && g.boards[board] == null && g.cells[board][cell] == null && (g.next == null || g.next === board);
}

/** The boards a mark may go in right now. */
export const playable = (g: Game) => (g.winner ? [] : g.next != null ? [g.next] : g.boards.flatMap((o, i) => (o == null ? [i] : [])));

export const other = (m: Mark): Mark => (m === 'X' ? 'O' : 'X');

/** A mark goes down: the small board may be won or full, the big one may be won. */
export function play(g: Game, board: number, cell: number): Game {
  if (!canPlay(g, board, cell)) return g;
  const mark = g.turn;
  const cells = g.cells.map((b, i) => (i === board ? b.map((c, j) => (j === cell ? mark : c)) : b));
  const boards = [...g.boards];
  const lines = [...g.lines];
  const won = lineOf(cells[board], mark);
  if (won) {
    boards[board] = mark;
    lines[board] = won;
  } else if (cells[board].every((c) => c != null)) boards[board] = 'draw';
  const r = g.rules;
  // Ultimate Challenge: a drawn board counts for both; three draws alone win nothing. A board that
  // just became a draw can complete the other side's line too.
  const lineFor = (m: Mark) => LINES.find((l) => l.every((i) => boards[i] === m || (!!r?.ultimate && boards[i] === 'draw')) && l.some((i) => boards[i] === m)) ?? null;
  const theirs = r?.ultimate && boards[board] === 'draw' ? lineFor(other(mark)) : null;
  const mine = lineFor(mark);
  const found = r?.win === 'most' ? null : mine ? ([mark, mine] as const) : theirs ? ([other(mark), theirs] as const) : null;
  const line = found ? [...found[1]] : null;
  const done = boards.every((o) => o != null);
  const atEnd = r?.win === 'most' || r?.win === 'line-most' ? most(boards) : 'draw';
  return {
    ...(r ? { rules: r } : {}),
    cells,
    boards,
    lines,
    // Sent to the board in the place just played; decided already: anywhere.
    next: boards[cell] == null ? cell : null,
    turn: other(mark),
    winner: found ? found[0] : done ? atEnd : null,
    line,
    last: { board, cell },
    moves: g.moves + 1,
  };
}

/** A start position (a challenge): the marks as given, each small board won or full counted, X or O to move. */
export function fromPosition(cells: (Mark | null)[][], turn: Mark, rules?: TttRules): Game {
  const boards: Owner[] = cells.map((b) => (lineOf(b, 'X') ? 'X' : lineOf(b, 'O') ? 'O' : b.every((c) => c != null) ? 'draw' : null));
  const lines = cells.map((b, i) => (boards[i] === 'X' || boards[i] === 'O' ? lineOf(b, boards[i] as Mark) : null));
  return { ...newGame(turn), ...(rules ? { rules } : {}), cells: cells.map((b) => [...b]), boards, lines, moves: cells.flat().filter(Boolean).length };
}

/** Blitz, time up: a legal move for the player whose turn it is (`rand`: where among them). */
export function randomMove(g: Game, rand = Math.random) {
  const open = playable(g).flatMap((board) => g.cells[board].flatMap((c, cell) => (c == null ? [{ board, cell }] : [])));
  return open[Math.floor(rand() * open.length)];
}
