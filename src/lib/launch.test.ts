import { describe, expect, it } from 'vitest';
import { swoosh } from './launch';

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
