import { describe, expect, it } from 'vitest';
import { canPlay, fromPosition, newGame, play, randomMove, type Game, type Mark, type TttRules } from './logic';
import { allowedTtt, CLASSIC_TTT, cleanTtt, cleanPosition } from './premium';

/** Boards owned as given (X, O, draw or open), the rest of the game classic. */
function boards(owners: (Mark | 'draw' | null)[], rules?: TttRules): Game {
  return { ...newGame(), ...(rules ? { rules } : {}), boards: owners };
}

describe('Mega Tic Tac Toe Premium', () => {
  it('Ultimate Challenge: a drawn board counts for both players in a line', () => {
    const rules = { ...CLASSIC_TTT, ultimate: true };
    const g = boards(['X', 'draw', null, null, null, null, null, null, null], rules);
    // X wins board 2 (cells 0, 1, 2), completing X, draw, X along the top.
    let h: Game = { ...g, cells: g.cells.map((b, i) => (i === 2 ? ['X', 'X', null, null, null, null, null, null, null] : b)), turn: 'X', next: 2 };
    h = play(h, 2, 2);
    expect(h.winner).toBe('X');
    const classic = play({ ...h, ...boards(['X', 'draw', null, null, null, null, null, null, null]), cells: h.cells.map((b, i) => (i === 2 ? ['X', 'X', null, null, null, null, null, null, null] : b)), turn: 'X', next: 2, winner: null, rules: undefined }, 2, 2);
    expect(classic.winner).toBeNull();
  });

  it('most boards wins: a line doesn’t end it; at the end the most boards win', () => {
    const rules = { ...CLASSIC_TTT, win: 'most' as const };
    const before = boards(['X', 'X', null, 'O', 'O', 'draw', 'O', 'X', 'draw'], rules);
    const g = play({ ...before, cells: before.cells.map((b, i) => (i === 2 ? ['X', 'X', null, 'O', 'O', 'X', 'O', 'X', 'O'] : b)), turn: 'X', next: 2 }, 2, 2);
    // X has the top row, but the game only ends with every board decided: X 4, O 3.
    expect(g.boards[2]).toBe('X');
    expect(g.winner).toBe('X');
    expect(play({ ...before, cells: before.cells.map((b, i) => (i === 2 ? ['X', 'X', null, 'O', 'O', 'X', 'O', 'X', 'O'] : b)), turn: 'X', next: 2, rules: { ...rules, win: 'line' } }, 2, 2).winner).toBe('X');
  });

  it('a start position: boards already won or full count, play goes on from there', () => {
    const cells = newGame().cells.map((b, i) => (i === 0 ? ['O', 'O', 'O', null, null, null, null, null, null] : i === 4 ? ['X', null, null, null, null, null, null, null, null] : b)) as (Mark | null)[][];
    const g = fromPosition(cells, 'X');
    expect(g.boards[0]).toBe('O');
    expect(g.moves).toBe(4);
    expect(canPlay(g, 3, 0)).toBe(true);
    expect(cleanPosition({ cells, turn: 'X' })).toEqual({ cells, turn: 'X' });
    // A position that's already won, or nonsense, can't be a challenge.
    const done = newGame().cells.map((b, i) => (i < 3 ? ['X', 'X', 'X', null, null, null, null, null, null] : b)) as (Mark | null)[][];
    expect(cleanPosition({ cells: done, turn: 'O' })).toBeNull();
    expect(cleanPosition({ cells: [['Z']], turn: 'X' })).toBeNull();
  });

  it('blitz: time up, a legal move is made for the player', () => {
    const g = { ...newGame(), next: 4 };
    const m = randomMove(g, () => 0.5);
    expect(m.board).toBe(4);
    expect(canPlay(g, m.board, m.cell)).toBe(true);
  });

  it('only real values; without Premium the classic game', () => {
    expect(cleanTtt({ win: 'x', ultimate: 'yes', blitz: 99, match: 'z' })).toEqual(CLASSIC_TTT);
    const r = { win: 'most', ultimate: true, blitz: 10, match: 'best3' };
    expect(allowedTtt(r, () => false)).toEqual(CLASSIC_TTT);
    expect(allowedTtt(r, (id) => id === 'mega-ttt.board')).toEqual({ ...CLASSIC_TTT, win: 'most' });
    expect(allowedTtt(r, () => true)).toEqual(r);
  });

  it('Ultimate: a real line counts even when three drawn boards come first; a draw can complete the other side’s line', () => {
    const rules = { ...CLASSIC_TTT, ultimate: true };
    const g = boards(['draw', 'draw', 'draw', 'X', 'X', null, null, null, null], rules);
    const h = play({ ...g, cells: g.cells.map((b, i) => (i === 5 ? ['X', 'X', null, null, null, null, null, null, null] : b)), turn: 'X', next: 5 }, 5, 2);
    expect(h.winner).toBe('X');
    // X fills board 2 without a winner (a draw): O already has 0 and 1, so the draw completes O's row.
    const k = boards(['O', 'O', null, null, null, null, null, null, null], rules);
    const full = ['X', 'O', 'X', 'X', 'O', 'O', 'O', 'X', null] as (Mark | null)[];
    const m = play({ ...k, cells: k.cells.map((b, i) => (i === 2 ? full : b)), turn: 'X', next: 2 }, 2, 8);
    expect(m.boards[2]).toBe('draw');
    expect(m.winner).toBe('O');
  });
});
