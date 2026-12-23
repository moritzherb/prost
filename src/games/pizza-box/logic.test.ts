import { describe, expect, it } from 'vitest';
import { along, circleAt, done, fits, full, land, MAX_SPEED, newGame, R, slide, START, write, type Game } from './logic';

/** Land on an empty spot and write a rule there. */
const place = (g: Game, x: number, y: number, rule = 'Drink') => write(land(g, { x, y }), rule);

describe('Pizza Box', () => {
  it('slides a flicked coin and lets it stop', () => {
    const { to, ms } = slide(START, { x: 0, y: -2 });
    expect(to.x).toBeCloseTo(0.5);
    expect(to.y).toBeLessThan(START.y);
    expect(ms).toBeGreaterThan(0);
    expect(along(START, to, ms, ms)).toEqual(to);
    expect(along(START, to, 0, ms)).toEqual(START);
    // A flick faster than the limit carries no further than the limit.
    expect(slide(START, { x: 0, y: -99 }).to).toEqual(slide(START, { x: 0, y: -MAX_SPEED }).to);
    expect(slide(START, { x: 0, y: 0 }).to).toEqual(START);
  });

  it('an empty spot gets a new circle and its rule; then the next player', () => {
    let g = land(newGame(3), { x: 0.5, y: 0.5 });
    expect(g.phase).toBe('write');
    expect(g.at).toEqual({ x: 0.5, y: 0.5 });
    expect(write(g, '   ')).toBe(g);
    g = write(g, ' Everyone drinks ');
    expect(g.spots).toEqual([{ x: 0.5, y: 0.5, rule: 'Everyone drinks' }]);
    expect(g.turn).toBe(1);
    expect(g.phase).toBe('flick');
  });

  it('a circle near the edge is pushed in so all of it is on the lid', () => {
    expect(circleAt({ x: 0.01, y: 0.99 })).toEqual({ x: R, y: 1 - R });
  });

  it('a coin whose centre is in a circle means doing that rule', () => {
    let g = place(newGame(2), 0.5, 0.5, 'Sing');
    g = land(g, { x: 0.5 + R * 0.9, y: 0.5 });
    expect(g.phase).toBe('do');
    expect(g.hit).toBe(0);
    g = done(g);
    expect(g.turn).toBe(0);
  });

  it('a coin off the box skips that player’s next turn', () => {
    let g = land(newGame(3), { x: 0.5, y: -0.2 });
    expect(g.last).toBe('off');
    expect(g.by).toBe(0);
    expect(g.turn).toBe(1);
    g = place(g, 0.2, 0.2);
    expect(g.turn).toBe(2);
    g = place(g, 0.8, 0.8);
    // Player 0 misses this turn: on to player 1.
    expect(g.turn).toBe(1);
    expect(g.skipped).toEqual([0]);
    expect(g.skip).toEqual([false, false, false]);
  });

  it('with two players a miss gives the other player two turns in a row', () => {
    let g = land(newGame(2), { x: 1.4, y: 0.5 });
    expect(g.turn).toBe(1);
    g = place(g, 0.3, 0.3);
    expect(g.turn).toBe(1);
  });

  it('a coin just next to a circle gets its circle moved a little to where it fits', () => {
    let g = place(newGame(2), 0.5, 0.5);
    g = land(g, { x: 0.5 + R * 1.5, y: 0.5 });
    expect(g.phase).toBe('write');
    expect(g.at!.x).toBeCloseTo(0.5 + 2 * R, 2);
    expect(g.at!.y).toBeCloseTo(0.5, 2);
    expect(fits(g.spots, g.at!)).toBe(true);
  });

  it('a spot with no room for a circle within one radius ends the turn', () => {
    // Four circles in a square; the gap in their middle is outside all of them but has no room.
    let g = newGame(2);
    for (const [x, y] of [[0.1, 0.1], [0.3, 0.1], [0.1, 0.3], [0.3, 0.3]]) g = place(g, x, y);
    g = land(g, { x: 0.2, y: 0.2 });
    expect(g.last).toBe('tight');
    expect(g.turn).toBe(1);
    expect(g.spots).toHaveLength(4);
  });

  it('takes the last gap wherever in it the coin stops, as long as the box counts as not full', () => {
    // Four circles round a gap with room for exactly one more, at 0.5 / 0.5.
    const spots = [[0.3, 0.5], [0.7, 0.5], [0.5, 0.3], [0.5, 0.7]].map(([x, y]) => ({ x, y, rule: 'Drink' }));
    expect(fits(spots, { x: 0.5, y: 0.5 })).toBe(true);
    const g = land({ ...newGame(2), spots }, { x: 0.504, y: 0.497 });
    expect(g.phase).toBe('write');
    expect(g.at!.x).toBeCloseTo(0.5);
    expect(g.at!.y).toBeCloseTo(0.5);
  });

  it('ends when no new circle fits', () => {
    expect(full([])).toBe(false);
    const grid: { x: number; y: number }[] = [];
    for (let y = R; y < 1; y += 2 * R) for (let x = R; x < 1; x += 2 * R) grid.push({ x, y });
    expect(full(grid)).toBe(true);
    let g = newGame(2);
    for (const p of grid.slice(0, -1)) g = place(g, p.x, p.y);
    expect(g.phase).toBe('flick');
    const last = grid[grid.length - 1];
    expect(fits(g.spots, last)).toBe(true);
    g = place(g, last.x, last.y);
    expect(g.phase).toBe('over');
  });
});
