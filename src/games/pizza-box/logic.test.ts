import { describe, expect, it } from 'vitest';
import { circled, closed, COLORS, done, edge, evenCircle, FAR, full, land, NEAR, nearlyClosed, newGame, newLine, outline, pen, RAYS, START, within, write, type Game, type Line } from './logic';
import { LOW, toss } from './toss';

const coin = { x: 0.5, y: 0.5 };
/** A line round the coin from `a` to `b` (whole turns), `r` away. */
function drawn(a: number, b: number, r: (turn: number) => number, at = coin): Line {
  const line = newLine();
  for (let k = 0; k <= 40; k++) {
    const t = a + ((b - a) * k) / 40;
    pen(line, at, { x: at.x + Math.cos(t * 2 * Math.PI) * r(t), y: at.y + Math.sin(t * 2 * Math.PI) * r(t) });
  }
  return line;
}
/** Land on an empty spot, draw an even circle and write a rule in it. */
const place = (g: Game, x: number, y: number, rule = 'Drink') => write(circled(land(g, { x, y }), evenCircle()), rule);

describe('Pizza Box', () => {
  it('an empty spot: draw a circle, write its rule; then the next player', () => {
    let g = land(newGame(3), coin);
    expect(g.phase).toBe('draw');
    expect(COLORS).toContain(g.color);
    // No rule before the circle, no second circle.
    expect(write(g, 'Drink')).toBe(g);
    const { color } = g;
    const reach = outline(drawn(0, 1, () => 0.12));
    g = circled(g, reach);
    expect(g.phase).toBe('write');
    expect(circled(g, evenCircle())).toBe(g);
    expect(write(g, '   ')).toBe(g);
    g = write(g, ' Everyone drinks ');
    expect(g.spots).toEqual([{ ...coin, reach, color, rule: 'Everyone drinks' }]);
    expect(g.turn).toBe(1);
    expect(g.phase).toBe('flick');
  });

  it('a coin whose middle is in a circle means doing its rule', () => {
    let g = place(newGame(2), 0.5, 0.5, 'Sing');
    g = land(g, { x: 0.59, y: 0.5 });
    expect(g.phase).toBe('do');
    expect(g.hit).toBe(0);
    g = done(g);
    expect(g.turn).toBe(0);
    expect(land(g, { x: 0.61, y: 0.5 }).phase).toBe('draw');
  });

  it('what counts is the line as it was drawn, not a round circle', () => {
    // Far out to the right, close to the coin on the left.
    const reach = outline(drawn(0, 1, (t) => (Math.cos(t * 2 * Math.PI) > 0 ? 0.18 : 0.09)));
    expect(within({ ...coin, reach }, { x: 0.65, y: 0.5 })).toBe(true);
    expect(within({ ...coin, reach }, { x: 0.35, y: 0.5 })).toBe(false);
  });

  it('where two circles overlap the older one keeps its place', () => {
    let g = place(newGame(2), 0.4, 0.5, 'Old');
    g = write(circled(land(g, { x: 0.55, y: 0.5 }), Array.from({ length: RAYS }, () => FAR)), 'New');
    expect(g.spots.every((s) => within(s, { x: 0.45, y: 0.5 }))).toBe(true);
    expect(land(g, { x: 0.45, y: 0.5 }).hit).toBe(0);
  });

  it('the pen goes round the coin, not over it and not across the box', () => {
    const line = newLine();
    expect(pen(line, coin, { x: 0.53, y: 0.5 })!.x).toBeCloseTo(0.5 + NEAR);
    expect(pen(line, coin, { x: 0.99, y: 0.5 })!.x).toBeCloseTo(0.5 + FAR);
    expect(pen(line, coin, coin)).toBe(null);
    // At the edge of the box it stops there.
    for (const p of edge({ x: LOW, y: LOW, reach: outline(drawn(0, 1, () => 0.4, { x: LOW, y: LOW })) })) {
      expect(p.x).toBeGreaterThan(0);
      expect(p.y).toBeGreaterThan(0);
    }
  });

  it('a line has to go nearly all the way round; the last bit is closed for you', () => {
    expect(nearlyClosed(drawn(0, 0.5, () => 0.12))).toBe(false);
    const most = drawn(0.1, 0.95, () => 0.12);
    expect(closed(most)).toBe(false);
    expect(nearlyClosed(most)).toBe(true);
    expect(outline(most).every((r) => Math.abs(r - 0.12) < 0.001)).toBe(true);
    // Either way round, and over the point where the directions start again.
    expect(closed(drawn(0.3, 1.3, () => 0.12))).toBe(true);
    expect(closed(drawn(0.3, -0.7, () => 0.12))).toBe(true);
    // Back and forth over the same side is no circle.
    const line = drawn(0, 0.3, () => 0.12);
    for (let k = 0; k < 200; k++) pen(line, coin, { x: 0.6, y: 0.5 + 0.05 * (k % 2) });
    expect(nearlyClosed(line)).toBe(false);
  });

  it('two circles in a row never have the same colour', () => {
    let g = newGame(2);
    for (let i = 0; i < 40; i++) {
      const before = g.spots.at(-1)?.color;
      const at = { x: 0.1 + 0.8 * Math.random(), y: 0.1 + 0.8 * Math.random() };
      const next = land(g, at);
      if (next.phase !== 'draw') continue;
      expect(next.color).not.toBe(before);
      g = write(circled(next, evenCircle()), 'Drink');
      if (g.phase === 'over') g = newGame(2);
    }
  });

  it('thrown and drawn like that, every game ends, after a sensible number of throws', () => {
    const throws: number[] = [];
    for (let k = 0; k < 40; k++) {
      let g = newGame(4);
      let n = 0;
      while (g.phase !== 'over') {
        n++;
        const v = { x: (Math.random() - 0.5) * 1.6, y: -0.6 - Math.random() * 3.4 };
        g = land(g, toss(START, v).to);
        if (g.phase === 'do') g = done(g);
        else g = write(circled(g, Array.from({ length: RAYS }, () => 0.095 + Math.random() * 0.03)), 'Drink');
        expect(n).toBeLessThan(400);
      }
      throws.push(n);
      expect(full(g.spots)).toBe(true);
    }
    throws.sort((a, b) => a - b);
    expect(throws[20]).toBeGreaterThan(20);
    expect(throws[20]).toBeLessThan(90);
  });
});
