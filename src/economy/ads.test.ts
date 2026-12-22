import { describe, expect, it } from 'vitest';
import { cleanCoinOffer, cleanCoinTicket, cleanReward, cleanTicket, cleanWaiting, oddsText, wheelAngle } from './ads';

const ODDS = [
  { multiplier: 2, weight: 50 },
  { multiplier: 3, weight: 30 },
  { multiplier: 5, weight: 20 },
];

const T = '11111111-1111-4111-8111-111111111111';

describe('cleanReward', () => {
  it('reads what a game paid, the ad switch, the odds and its ticket', () => {
    expect(cleanReward({ session: T, coins: 10, day: 5, ads: true, odds: ODDS, ticket: null })).toEqual({ coins: 10, day: 5, waiting: false, ads: true, odds: ODDS, ticket: null });
    expect(cleanReward({ coins: 0, day: 5, waiting: true })).toEqual({ coins: 0, day: 5, waiting: true, ads: false, odds: [], ticket: null });
    expect(cleanReward({ coins: 10, day: null, ads: true, odds: ODDS, ticket: { ticket: T, base: 10, multiplier: 3, bonus: 20, confirmed: true, refused: null, balance: 35 } })?.ticket).toEqual({
      ticket: T, base: 10, multiplier: 3, bonus: 20, confirmed: true, refused: null, balance: 35,
    });
  });

  it('gives nothing for a game that paid nothing, and drops what is broken', () => {
    expect(cleanReward(null)).toBeNull();
    expect(cleanReward({ coins: 0, ads: true })).toBeNull();
    expect(cleanReward({ coins: 5, day: -1, ads: 'yes', odds: [{ multiplier: 0, weight: 1 }, 7], ticket: { ticket: 'x' } })).toEqual({ coins: 5, day: null, waiting: false, ads: false, odds: [], ticket: null });
  });

  it('never shows an x1 slice, even if a server sent one', () => {
    expect(cleanReward({ coins: 10, ads: true, odds: [{ multiplier: 1, weight: 40 }, ...ODDS] })?.odds).toEqual(ODDS);
  });
});

describe('cleanWaiting', () => {
  it('reads the balance and the rewards, and drops broken ones', () => {
    const w = cleanWaiting({ balance: 40, rewards: [{ session: T, coins: 10, day: null, waiting: true, ads: false, odds: [], ticket: null }, { session: 'x', coins: 10 }, { session: T, coins: 0 }, null] });
    expect(w).toEqual({ balance: 40, rewards: [{ session: T, coins: 10, day: null, waiting: true, ads: false, odds: [], ticket: null }] });
  });
  it('is nothing for an answer that is none', () => {
    expect(cleanWaiting(null)).toBeNull();
    expect(cleanWaiting({ rewards: [] })).toBeNull();
    expect(cleanWaiting({ balance: 1 })).toBeNull();
  });
});

describe('cleanTicket', () => {
  it('needs a ticket id, a positive base and a multiplier of at least 2 (no x1)', () => {
    expect(cleanTicket({ ticket: T, base: 10, multiplier: 2, bonus: 10 })).toMatchObject({ multiplier: 2, bonus: 10, confirmed: false, refused: null });
    expect(cleanTicket({ ticket: T, base: 10, multiplier: 1, bonus: 0 })).toBeNull();
    expect(cleanTicket({ ticket: T, base: 0, multiplier: 2, bonus: 0 })).toBeNull();
    expect(cleanTicket({ ticket: T, base: 10, multiplier: 0, bonus: 0 })).toBeNull();
    expect(cleanTicket({ ticket: 'nope', base: 10, multiplier: 2, bonus: 10 })).toBeNull();
  });
});

describe('oddsText', () => {
  it('shows the approved odds', () => {
    expect(oddsText(ODDS)).toBe('x2 50 %, x3 30 %, x5 20 %');
  });
});

describe('wheelAngle', () => {
  it('stops each result under the pointer, in the middle of its slice', () => {
    // Slices clockwise from the top: x2 0-180, x3 180-288, x5 288-360 degrees.
    const under = (m: number) => (360 - (wheelAngle(ODDS, m) % 360)) % 360;
    expect(under(2)).toBeCloseTo(90);
    expect(under(3)).toBeCloseTo(234);
    expect(under(5)).toBeCloseTo(324);
    expect(wheelAngle(ODDS, 5)).toBeGreaterThan(5 * 360);
  });
});

describe('standalone coins ad', () => {
  const offer = { enabled: true, verified: true, coins: 20, limit: 3, left: 2, resets_at: '2026-12-22T00:00:00+00:00' };

  it('reads the offer: amount, ads left today and the UTC reset', () => {
    expect(cleanCoinOffer(offer)).toEqual({ enabled: true, verified: true, coins: 20, limit: 3, left: 2, resetsAt: offer.resets_at });
    // Guests and unconfirmed accounts: only a server that says verified opens the button.
    expect(cleanCoinOffer({ ...offer, verified: false })?.verified).toBe(false);
    expect(cleanCoinOffer({ ...offer, verified: undefined })?.verified).toBe(false);
    // Without the owner's amount the offer is off.
    expect(cleanCoinOffer({ ...offer, coins: null })).toMatchObject({ enabled: false, coins: null });
    expect(cleanCoinOffer({ ...offer, left: 9 })?.left).toBe(3);
    expect(cleanCoinOffer({ ...offer, left: -1 })?.left).toBe(0);
    expect(cleanCoinOffer({ ...offer, resets_at: 'soon' })).toBeNull();
    expect(cleanCoinOffer(null)).toBeNull();
  });

  it('reads a ticket and its outcome', () => {
    expect(cleanCoinTicket({ ticket: T, coins: 20, confirmed: true, refused: 'limit', balance: 40 })).toEqual({ ticket: T, coins: 20, confirmed: true, refused: 'limit', balance: 40 });
    expect(cleanCoinTicket({ ticket: T, coins: 0 })).toBeNull();
    expect(cleanCoinTicket({ ticket: 'x', coins: 20 })).toBeNull();
    expect(cleanCoinTicket({ ticket: T, coins: 5, confirmed: true, refused: 'unverified', balance: 0 })?.refused).toBe('unverified');
  });
});
