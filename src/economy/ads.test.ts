import { describe, expect, it } from 'vitest';
import { cleanReward, cleanTicket, oddsText, wheelAngle } from './ads';

const ODDS = [
  { multiplier: 1, weight: 40 },
  { multiplier: 2, weight: 30 },
  { multiplier: 3, weight: 20 },
  { multiplier: 5, weight: 10 },
];

const T = '11111111-1111-4111-8111-111111111111';

describe('cleanReward', () => {
  it('reads what a game paid, the ad switch, the odds and its ticket', () => {
    expect(cleanReward({ session: T, coins: 10, day: 5, ads: true, odds: ODDS, ticket: null })).toEqual({ coins: 10, day: 5, ads: true, odds: ODDS, ticket: null });
    expect(cleanReward({ coins: 10, day: null, ads: true, odds: ODDS, ticket: { ticket: T, base: 10, multiplier: 3, bonus: 20, confirmed: true, refused: null, balance: 35 } })?.ticket).toEqual({
      ticket: T, base: 10, multiplier: 3, bonus: 20, confirmed: true, refused: null, balance: 35,
    });
  });

  it('gives nothing for a game that paid nothing, and drops what is broken', () => {
    expect(cleanReward(null)).toBeNull();
    expect(cleanReward({ coins: 0, ads: true })).toBeNull();
    expect(cleanReward({ coins: 5, day: -1, ads: 'yes', odds: [{ multiplier: 0, weight: 1 }, 7], ticket: { ticket: 'x' } })).toEqual({ coins: 5, day: null, ads: false, odds: [], ticket: null });
  });
});

describe('cleanTicket', () => {
  it('needs a ticket id, a positive base and a multiplier of at least 1', () => {
    expect(cleanTicket({ ticket: T, base: 10, multiplier: 1, bonus: 0 })).toMatchObject({ multiplier: 1, bonus: 0, confirmed: false, refused: null });
    expect(cleanTicket({ ticket: T, base: 0, multiplier: 2, bonus: 0 })).toBeNull();
    expect(cleanTicket({ ticket: T, base: 10, multiplier: 0, bonus: 0 })).toBeNull();
    expect(cleanTicket({ ticket: 'nope', base: 10, multiplier: 2, bonus: 10 })).toBeNull();
  });
});

describe('oddsText', () => {
  it('shows the approved odds', () => {
    expect(oddsText(ODDS)).toBe('x1 40 %, x2 30 %, x3 20 %, x5 10 %');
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
