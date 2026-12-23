import { describe, expect, it } from 'vitest';
import { CELLS, cellIndex, cleanGame, cleanRule, done, filled, MAX_RULE, newGame, rolled, write } from './logic';

describe('Double Trouble', () => {
  it('the first roll picks the row, the second the column', () => {
    let g = newGame(3, 1);
    expect(g).toMatchObject({ phase: 'row', current: 1, row: null, col: null });
    g = rolled(g, 3);
    expect(g).toMatchObject({ phase: 'col', row: 3 });
    g = rolled(g, 5);
    expect(g).toMatchObject({ phase: 'write', row: 3, col: 5 });
    expect(cellIndex(3, 5)).toBe(16);
    expect(cellIndex(1, 1)).toBe(0);
    expect(cellIndex(6, 6)).toBe(35);
  });

  it('an empty square: write a rule, then the next player is on', () => {
    let g = rolled(rolled(newGame(3, 2), 1), 1);
    g = write(g, 3, '  Everyone   left of you sips ');
    expect(g.cells[0]).toBe('Everyone left of you sips');
    expect(g).toMatchObject({ phase: 'row', current: 0, row: null, col: null });
    expect(filled(g)).toBe(1);
  });

  it('a square with a rule: do it, then the next player is on; nothing is written over', () => {
    let g = write(rolled(rolled(newGame(2, 0), 2), 4), 2, 'Sing');
    g = rolled(rolled(g, 2), 4);
    expect(g).toMatchObject({ phase: 'do', current: 1 });
    expect(write(g, 2, 'Other')).toBe(g);
    g = done(g, 2);
    expect(g).toMatchObject({ phase: 'row', current: 0 });
    expect(g.cells[cellIndex(2, 4)]).toBe('Sing');
  });

  it('refuses an empty rule, bad dice and moves out of order', () => {
    const g = rolled(rolled(newGame(2, 0), 6), 6);
    expect(write(g, 2, '   ')).toBe(g);
    expect(rolled(g, 3)).toBe(g); // must write first
    expect(done(g, 2)).toBe(g); // the square is empty: nothing to do
    const start = newGame(2, 0);
    expect(rolled(start, 0)).toBe(start);
    expect(rolled(start, 7)).toBe(start);
    expect(rolled(start, 2.5)).toBe(start);
    expect(write(start, 2, 'x')).toBe(start);
  });

  it('cuts a long rule', () => {
    expect(cleanRule('x'.repeat(MAX_RULE + 20))).toHaveLength(MAX_RULE);
    expect(cleanRule(42)).toBe('');
  });

  it('ends when all 36 squares have a rule', () => {
    let g = { ...newGame(2, 0), cells: Array(CELLS).fill('r') };
    g.cells[35] = null;
    g = write(rolled(rolled(g, 6), 6), 2, 'Last');
    expect(g.phase).toBe('over');
    expect(filled(g)).toBe(36);
    expect(rolled(g, 1)).toBe(g);
  });

  it('passes the turn round all players', () => {
    let g = newGame(3, 0);
    const seen: number[] = [];
    for (let i = 0; i < 4; i++) {
      seen.push(g.current);
      g = write(rolled(rolled(g, 1 + i), 1), 3, `Rule ${i}`);
    }
    expect(seen).toEqual([0, 1, 2, 0]);
  });

  it('reads a saved game back, and starts over when it is damaged', () => {
    const g = write(rolled(rolled(newGame(4, 0), 2), 2), 4, 'Dance');
    expect(cleanGame(JSON.parse(JSON.stringify(g)), 4)).toEqual(g);
    expect(cleanGame(null, 3)).toBe(null);
    expect(cleanGame({ cells: [1, 2] }, 3)).toBe(null);
    // Fewer players now: the turn stays on a seat that exists.
    expect(cleanGame({ ...g, current: 3 }, 2)?.current).toBe(1);
    // "Write" on a square that already has a rule: back to rolling.
    const bad = { ...g, phase: 'write', row: 2, col: 2 };
    expect(cleanGame(bad, 4)).toMatchObject({ phase: 'row', row: null, col: null });
    expect(cleanGame({ ...g, phase: 'col', row: 9 }, 4)?.phase).toBe('row');
  });
});
