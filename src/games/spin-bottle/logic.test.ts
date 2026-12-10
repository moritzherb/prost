import { describe, expect, it } from 'vitest';
import { fairIndex } from '../../lib/random';
import { canSpin, cleanBottle, eligible, finish, land, newBottle, reseat, seatAngle, spin, spinnerOf, tally, validGuestSpin } from './logic';

const seats = ['a', 'b', 'c', 'd'];
/** Where the neck points, folded into 0…360. */
const pointsAt = (deg: number, n: number) => {
  const a = ((deg % 360) + 360) % 360;
  // The nearest seat.
  let best = 0;
  for (let i = 0; i < n; i++) {
    const d = Math.min(Math.abs(a - seatAngle(i, n)), 360 - Math.abs(a - seatAngle(i, n)));
    const bd = Math.min(Math.abs(a - seatAngle(best, n)), 360 - Math.abs(a - seatAngle(best, n)));
    if (d < bd) best = i;
  }
  return best;
};

describe('spin the bottle', () => {
  it('never lands on the spinner, and the bottle ends on the picked seat', () => {
    let b = newBottle(seats, null);
    for (let i = 0; i < 200; i++) {
      const by = spinnerOf(b);
      b = spin(b);
      const s = b.spins[b.spins.length - 1];
      expect(s.by).toBe(by);
      expect(s.target).not.toBe(by);
      expect(seats[pointsAt(s.deg, seats.length)]).toBe(s.target);
      b = land(b, s.n);
    }
  });

  it('turns the same way, several whole turns every time', () => {
    let b = newBottle(seats, null);
    let prev = 0;
    for (let i = 0; i < 50; i++) {
      b = land(spin(b), i + 1);
      const d = b.spins[i].deg;
      expect(d - prev).toBeGreaterThanOrEqual(4 * 360);
      prev = d;
    }
  });

  it('is fair: every eligible player comes up about equally often', () => {
    // The spinner is always "a" here (a fresh game each time), so b, c, d share the draws.
    const count: Record<string, number> = {};
    const N = 6000;
    for (let i = 0; i < N; i++) {
      const t = spin(newBottle(seats, null)).spins[0].target;
      count[t] = (count[t] ?? 0) + 1;
    }
    expect(Object.keys(count).sort()).toEqual(['b', 'c', 'd']);
    for (const k of ['b', 'c', 'd']) expect(Math.abs(count[k] - N / 3)).toBeLessThan(N * 0.04);
  });

  it('fairIndex stays in range and covers every value', () => {
    const seen = new Set<number>();
    for (let i = 0; i < 2000; i++) {
      const v = fairIndex(7);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(7);
      seen.add(v);
    }
    expect(seen.size).toBe(7);
    expect(fairIndex(1)).toBe(0);
  });

  it('only one spin at a time, and landing twice changes nothing', () => {
    const b = spin(newBottle(seats, null));
    expect(canSpin(b)).toBe(false);
    expect(spin(b)).toBe(b);
    const l = land(b, 1);
    expect(land(l, 1)).toBe(l);
    expect(land(l, 0)).toBe(l);
    expect(canSpin(l)).toBe(true);
  });

  it('rounds end the game after the last one lands', () => {
    let b = newBottle(seats, 5);
    for (let i = 1; i <= 5; i++) b = land(spin(b), i);
    expect(b.over).toBe(true);
    expect(canSpin(b)).toBe(false);
    expect(Object.values(tally(b)).reduce((a, n) => a + n, 0)).toBe(5);
  });

  it('free play ends by hand', () => {
    const b = finish(spin(newBottle(seats, null)));
    expect(b.over).toBe(true);
    expect(b.landed).toBe(1);
  });

  it('players who left are never picked; newcomers can be', () => {
    let b = land(spin(newBottle(seats, null), () => 0), 1); // a spins, lands on b
    b = reseat(b, ['a', 'b', 'd', 'e']);
    expect(b.seats).toEqual(['a', 'b', 'd', 'e']);
    expect(spinnerOf(b)).toBe('b');
    expect(eligible(b).sort()).toEqual(['a', 'd', 'e']);
    for (let i = 0; i < 100; i++) expect(spin(b).spins[1].target).not.toBe('c');
    // The bottle was moved onto the seat it landed on, not between two.
    expect(b.seats[pointsAt(b.spins[0].deg, 4)]).toBe('b');
  });

  it('does not reseat while the bottle turns', () => {
    const b = spin(newBottle(seats, null));
    expect(reseat(b, ['a', 'b'])).toBe(b);
  });

  it('takes a guest spin only from the spinner, made from the current state', () => {
    const b = newBottle(seats, null);
    const good = spin(b);
    expect(validGuestSpin(b, good, 'a')).toBe(true);
    expect(validGuestSpin(b, good, 'b')).toBe(false);
    // Landing it themselves, or picking the spinner, or a short spin: refused.
    expect(validGuestSpin(b, land(good, 1), 'a')).toBe(false);
    const self = { ...good, spins: [{ ...good.spins[0], target: 'a' }] };
    expect(validGuestSpin(b, self, 'a')).toBe(false);
    const short = { ...good, spins: [{ ...good.spins[0], deg: 10 }] };
    expect(validGuestSpin(b, short, 'a')).toBe(false);
    // A second spin while the first still turns: refused.
    expect(validGuestSpin(good, spin(land(good, 1)), 'a')).toBe(false);
  });

  it('cleans stored games', () => {
    const b = land(spin(newBottle(seats, 5)), 1);
    expect(cleanBottle(JSON.parse(JSON.stringify(b)))).toEqual(b);
    expect(cleanBottle(null)).toBeNull();
    expect(cleanBottle({ seats: [1], spins: [] })).toBeNull();
    expect(cleanBottle({ ...b, landed: 9 })!.landed).toBe(1);
  });
});
