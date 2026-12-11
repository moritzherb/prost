import { describe, expect, it } from 'vitest';
import { cleanGlass, MAX_SINK, MIN_SINK, newGlass, pass, pour, pourerOf } from './logic';

const ids = ['a', 'b', 'c'];

describe('Titanic', () => {
  it('draws the sink mark between 20% and 95%', () => {
    expect(newGlass(() => 0).sink).toBeCloseTo(MIN_SINK);
    expect(newGlass((n) => n - 1).sink).toBeCloseTo(MAX_SINK);
    for (let i = 0; i < 200; i++) {
      const s = newGlass().sink;
      expect(s).toBeGreaterThanOrEqual(MIN_SINK);
      expect(s).toBeLessThanOrEqual(MAX_SINK);
    }
  });

  it('passes the bottle round until a pour reaches the mark', () => {
    let g = { ...newGlass(), sink: 0.5 };
    g = pass(pour(g, 0.2, ids), true, ids);
    expect(pourerOf(g, ids)).toBe('b');
    g = pass(pour(g, 0.2, ids), true, ids);
    expect(pourerOf(g, ids)).toBe('c');
    g = pour(g, 0.2, ids);
    expect(g.sunk).toBe('c');
    expect(g.level).toBe(0.5);
    // Sunk: nothing more happens.
    expect(pour(g, 0.1, ids)).toBe(g);
    expect(pass(g, true, ids)).toBe(g);
  });

  it('a turn without a drop poured stays with the same player', () => {
    const g = newGlass();
    expect(pass(pour(g, 0, ids), false, ids)).toEqual(g);
  });

  it('a plain glass spills at the brim', () => {
    const g = newGlass(undefined, 'glass');
    expect(g.mode).toBe('glass');
    expect(g.sink).toBe(1);
    expect(pour(g, 0.5, ids).sunk).toBeNull();
    expect(pour(pour(g, 0.5, ids), 0.6, ids).sunk).toBe('a');
    expect(cleanGlass(JSON.parse(JSON.stringify(g)))).toEqual(g);
    expect(cleanGlass({ mode: 'glass', sink: 0.5, level: 0 }).sink).toBe(1);
  });

  it('cleans what storage gives back', () => {
    const g = { ...newGlass(), sink: 0.4, level: 0.1, turn: 2, pours: 5 };
    expect(cleanGlass(JSON.parse(JSON.stringify(g)))).toEqual(g);
    expect(cleanGlass({ sink: 2, level: 0 }).sink).toBeLessThanOrEqual(MAX_SINK);
    expect(cleanGlass({ sink: 0.3, level: 0.5 }).level).toBe(0);
  });
});
