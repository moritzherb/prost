import { describe, expect, it } from 'vitest';
import { addPlayers, again, applyAction, cleanGame, newGame, readCircle, readCross, type Pt } from './logic';

const crew = [
  { id: 'a', name: 'Anna', color: '#f00' },
  { id: 'b', name: 'Ben', color: '#0f0' },
  { id: 'c', name: 'Cem', color: '#00f' },
];
const first = () => 0;

describe('Cross Out game', () => {
  it('deals every number once and starts with someone calling', () => {
    const g = newGame({ numbers: 36, tiles: 9 }, crew, first);
    expect([...g.board].sort((x, y) => x - y)).toEqual(Array.from({ length: 36 }, (_, i) => i + 1));
    expect(g.caller).toBe('a');
    expect(g.phase).toBe('call');
  });

  it('only the caller calls, and only a number still on the board', () => {
    const g = newGame({ numbers: 36, tiles: 9 }, crew, first);
    expect(applyAction(g, 'b', { k: 'call', n: 5 })).toBe(g);
    expect(applyAction(g, 'a', { k: 'call', n: 37 })).toBe(g);
    const h = applyAction(g, 'a', { k: 'call', n: 5 });
    expect(h).toMatchObject({ phase: 'hunt', called: 5 });
  });

  it('crosses count only for the caller while the number is looked for', () => {
    const g = newGame({ numbers: 36, tiles: 9 }, crew, first);
    expect(applyAction(g, 'a', { k: 'cross', tiles: [0] })).toBe(g);
    const h = applyAction(g, 'a', { k: 'call', n: 5 });
    expect(applyAction(h, 'b', { k: 'cross', tiles: [0] })).toBe(h);
    const x = applyAction(h, 'a', { k: 'cross', tiles: [0, 1, 1, 99] });
    expect(x.players[0].crossed).toEqual([0, 1]);
  });

  it('the first right circle wins the turn; a late or wrong one changes nothing', () => {
    const g = applyAction(newGame({ numbers: 36, tiles: 9 }, crew, first), 'a', { k: 'call', n: 5 });
    expect(applyAction(g, 'b', { k: 'circle', n: 6 })).toBe(g);
    expect(applyAction(g, 'a', { k: 'circle', n: 5 })).toBe(g);
    const h = applyAction(g, 'b', { k: 'circle', n: 5 });
    expect(h).toMatchObject({ caller: 'b', phase: 'call', circled: [5], finder: 'b' });
    expect(applyAction(h, 'c', { k: 'circle', n: 5 })).toBe(h);
    expect(applyAction(h, 'b', { k: 'call', n: 5 })).toBe(h);
  });

  it('a damaged or unknown move changes nothing, also with the right number', () => {
    const g = applyAction(newGame({ numbers: 36, tiles: 9 }, crew, first), 'a', { k: 'call', n: 5 });
    for (const a of [undefined, null, {}, { k: 'zzz', n: 5 }]) expect(applyAction(g, 'b', a as never)).toBe(g);
  });
  it('crossing out the last tile wins', () => {
    let g = applyAction(newGame({ numbers: 36, tiles: 9 }, crew, first), 'a', { k: 'call', n: 5 });
    g = applyAction(g, 'a', { k: 'cross', tiles: [0, 1, 2, 3, 4, 5, 6, 7, 8] });
    expect(g.winners).toEqual(['a']);
    expect(applyAction(g, 'b', { k: 'circle', n: 5 })).toBe(g);
    expect(again(g, first)).toMatchObject({ caller: 'a', winners: [], circled: [] });
  });

  it('when the board runs out, most crossed tiles win', () => {
    let g = newGame({ numbers: 36, tiles: 9 }, crew.slice(0, 2), first);
    for (let n = 1; n <= 36; n++) {
      const caller = g.caller;
      g = applyAction(g, caller, { k: 'call', n });
      if (caller === 'a' && n === 1) g = applyAction(g, 'a', { k: 'cross', tiles: [0, 1] });
      g = applyAction(g, caller === 'a' ? 'b' : 'a', { k: 'circle', n });
    }
    expect(g.winners).toEqual(['a']);
  });

  it('skip passes the call to the next player still here', () => {
    const g = applyAction(newGame({ numbers: 36, tiles: 9 }, crew, first), 'a', { k: 'call', n: 5 });
    const h = applyAction(g, 'host', { k: 'skip' }, (id) => id !== 'b');
    expect(h).toMatchObject({ caller: 'c', phase: 'call', called: null });
  });

  it('adds latecomers and checks saved games', () => {
    const g = newGame({ numbers: 36, tiles: 9 }, crew.slice(0, 2), first);
    expect(addPlayers(g, crew).players.map((p) => p.id)).toEqual(['a', 'b', 'c']);
    expect(cleanGame(g)).toEqual(g);
    expect(cleanGame({ ...g, setup: { numbers: 7, tiles: 9 } })).toBeNull();
    expect(cleanGame(null)).toBeNull();
  });
});

const line = (x0: number, y0: number, x1: number, y1: number, n = 8): Pt[] => Array.from({ length: n + 1 }, (_, i) => ({ x: x0 + ((x1 - x0) * i) / n, y: y0 + ((y1 - y0) * i) / n }));
const ring = (cx: number, cy: number, r: number, turns = 1, n = 24): Pt[] => Array.from({ length: n + 1 }, (_, i) => ({ x: cx + r * Math.cos((2 * Math.PI * turns * i) / n), y: cy + r * Math.sin((2 * Math.PI * turns * i) / n) }));

describe('reading a cross', () => {
  // 3×3 grid of 100-unit tiles; tile 4 is the middle one (100…200).
  it('takes an X drawn corner to corner', () => {
    expect(readCross(line(115, 115, 185, 185), line(185, 115, 115, 185), 3, 100)).toEqual({ ok: true, tile: 4 });
  });
  it('refuses taps, dashes, one-way lines, scribbles and lines into the next tile', () => {
    expect(readCross(line(150, 150, 152, 152), line(152, 150, 150, 152), 3, 100).ok).toBe(false);
    expect(readCross(line(110, 150, 190, 150), line(150, 110, 150, 190), 3, 100)).toEqual({ ok: false, why: 'diagonal' });
    expect(readCross(line(115, 115, 185, 185), line(120, 120, 180, 180), 3, 100)).toEqual({ ok: false, why: 'diagonal' });
    expect(readCross(line(115, 115, 185, 185), line(185, 115, 60, 240), 3, 100)).toEqual({ ok: false, why: 'outside' });
  });
  it('takes a shaky, short, off-centre cross inside one tile', () => {
    const wobble = (a: Pt[]) => a.map((p, i) => ({ x: p.x + (i % 2 ? 4 : -3), y: p.y + (i % 3 ? -3 : 4) }));
    expect(readCross(wobble(line(125, 118, 178, 175)), wobble(line(170, 120, 122, 180)), 3, 100)).toEqual({ ok: true, tile: 4 });
    expect(readCross(line(112, 112, 160, 170), line(165, 115, 120, 160), 3, 100)).toEqual({ ok: true, tile: 4 });
  });
  it('refuses two lines that never meet', () => {
    expect(readCross(line(110, 110, 150, 160), line(190, 110, 160, 170), 3, 100)).toEqual({ ok: false, why: 'miss' });
  });
});

describe('reading a circle', () => {
  // 4×4 board of 50-unit cells.
  it('finds the one number a loop goes round', () => {
    expect(readCircle(ring(75, 75, 22), 4, 4, 50)).toEqual({ ok: true, cell: 5, cells: [5] });
    // Not a neat circle: a flattened, slightly open loop still counts.
    const loose = ring(75, 75, 22, 0.9).map((p) => ({ x: p.x * 1.3 - 22, y: p.y }));
    expect(readCircle(loose, 4, 4, 50)).toMatchObject({ ok: true });
  });
  it('refuses a tap, an open curve, and a loop round two numbers', () => {
    expect(readCircle(ring(75, 75, 5), 4, 4, 50)).toEqual({ ok: false, why: 'small' });
    expect(readCircle(ring(75, 75, 22, 0.5), 4, 4, 50)).toEqual({ ok: false, why: 'open' });
    expect(readCircle(ring(100, 100, 80), 4, 4, 50)).toEqual({ ok: false, why: 'many' });
  });
});
