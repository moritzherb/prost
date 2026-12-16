import { describe, expect, it } from 'vitest';
import { cleanOffer, wheelAngle } from './ads';

const ODDS = [
  { multiplier: 1, weight: 40 },
  { multiplier: 2, weight: 30 },
  { multiplier: 3, weight: 20 },
  { multiplier: 5, weight: 10 },
];

describe('cleanOffer', () => {
  it('reads the server offer', () => {
    expect(
      cleanOffer({ coins: 20, wheel: true, left: 2, next_at: '2026-12-16T10:30:00Z', multiplier: { value: 3, expires_at: '2026-12-17T10:00:00Z' }, odds: ODDS }),
    ).toEqual({ coins: 20, wheel: true, left: 2, nextAt: Date.parse('2026-12-16T10:30:00Z'), multiplier: { value: 3, expiresAt: Date.parse('2026-12-17T10:00:00Z') }, odds: ODDS });
  });

  it('reads everything off as off, and drops what is broken', () => {
    expect(cleanOffer({ coins: null, wheel: false, left: null, next_at: null, multiplier: null, odds: null })).toEqual({
      coins: null, wheel: false, left: null, nextAt: null, multiplier: null, odds: [],
    });
    expect(cleanOffer({ coins: -5, wheel: 'yes', multiplier: { value: 1, expires_at: 'x' }, odds: [{ multiplier: 0, weight: 1 }, 7] })).toMatchObject({ coins: null, wheel: false, multiplier: null, odds: [] });
    expect(cleanOffer(null)).toBeNull();
  });
});

describe('wheelAngle', () => {
  it('stops each result under the pointer, in the middle of its slice', () => {
    // Slices clockwise from the top: x1 0-144, x2 144-252, x3 252-324, x5 324-360 degrees.
    const under = (m: number) => (360 - (wheelAngle(ODDS, m) % 360)) % 360;
    expect(under(1)).toBeCloseTo(72);
    expect(under(2)).toBeCloseTo(198);
    expect(under(3)).toBeCloseTo(288);
    expect(under(5)).toBeCloseTo(342);
    expect(wheelAngle(ODDS, 5)).toBeGreaterThan(5 * 360);
  });
});
