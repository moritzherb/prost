import { describe, expect, it } from 'vitest';
import { START } from './logic';
import { HIGH, LOW, STEP, toss } from './toss';

const on = (p: { x: number; y: number }) => p.x >= LOW && p.x <= HIGH && p.y >= LOW && p.y <= HIGH;

describe('Pizza Box: the throw', () => {
  it('always comes to rest on the box, however hard and wherever it is thrown', () => {
    for (let i = 0; i < 3000; i++) {
      const from = { x: Math.random() * 1.4 - 0.2, y: Math.random() * 2 - 0.4 };
      const v = { x: (Math.random() - 0.5) * 60, y: (Math.random() - 0.5) * 60 };
      const { to, frames, ms } = toss(from, v);
      expect(on(to)).toBe(true);
      expect(frames.at(-1)).toMatchObject(to);
      expect(ms).toBeCloseTo((frames.length - 1) * STEP * 1000);
      expect(ms).toBeLessThan(4000);
      // Flat in the end, one side or the other.
      expect(Math.abs(Math.sin((frames.at(-1)!.tilt / 180) * Math.PI))).toBeLessThan(1e-9);
    }
  });

  it('never jumps: from one picture to the next it moves and turns only a little', () => {
    for (let i = 0; i < 300; i++) {
      const { frames } = toss(START, { x: (Math.random() - 0.5) * 6, y: -Math.random() * 8 });
      for (let k = 1; k < frames.length; k++) {
        const [a, b] = [frames[k - 1], frames[k]];
        expect(Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z)).toBeLessThan(0.09);
        expect(Math.abs(b.tilt - a.tilt)).toBeLessThan(50);
        expect(Math.abs(b.heading - a.heading)).toBeLessThan(56);
        expect(b.z).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it('a harder throw goes further', () => {
    const mean = (vy: number) => {
      let y = 0;
      for (let i = 0; i < 800; i++) y += toss(START, { x: 0, y: vy }).to.y / 800;
      return y;
    };
    const [soft, middle] = [mean(-1), mean(-2.2)];
    expect(soft).toBeGreaterThan(0.6);
    expect(middle).toBeLessThan(soft - 0.2);
  });

  it('let go without a swing it still hops off somewhere, so no one can lay it down on a spot', () => {
    const at = { x: 0.5, y: 0.5 };
    let moved = 0;
    for (let i = 0; i < 400; i++) {
      const { to } = toss(at, { x: 0, y: 0 });
      if (Math.hypot(to.x - at.x, to.y - at.y) > 0.12) moved++;
    }
    expect(moved).toBeGreaterThan(300);
  });
});
