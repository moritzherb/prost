import { describe, expect, it } from 'vitest';
import { swoosh } from './launch';
import { stand } from './tween';

describe('splash glide curve', () => {
  it('starts on the icon and ends in the middle', () => {
    expect(swoosh(0)).toBe(0);
    expect(swoosh(1)).toBe(1);
    expect(swoosh(-1)).toBe(0);
    expect(swoosh(2)).toBe(1);
  });

  it('only ever moves forward and slows into the arrival', () => {
    let prev = 0;
    let prevStep = Infinity;
    for (let i = 1; i <= 20; i++) {
      const v = swoosh(i / 20);
      const step = v - prev;
      expect(step).toBeGreaterThanOrEqual(0);
      expect(step).toBeLessThanOrEqual(prevStep);
      prev = v;
      prevStep = step;
    }
    // The last stretch is soft: under 1% of the way in the final 5% of the time.
    expect(1 - swoosh(0.95)).toBeLessThan(0.01);
  });
});

describe('splash picture size', () => {
  /** How big a transform draws, and how big an iPhone takes it to be when it draws the layer (it leaves out the depth). */
  const sizes = (css: string) => {
    const depth = Number(/perspective\((.+?)px\)/.exec(css)![1]);
    const z = Number(/translateZ\((.+?)px\)/.exec(css)![1]);
    return { drawn: depth / (depth - z), flat: /scale/.test(css) ? 0 : 1 };
  };

  it('is as small as asked, yet drawn at its full size: an iPhone enlarges the drawing it starts with', () => {
    for (const k of [0.2, 0.5, 1, 1.035]) {
      const { drawn, flat } = sizes(stand(k));
      expect(drawn).toBeCloseTo(k, 6);
      expect(flat).toBe(1);
    }
  });
});
