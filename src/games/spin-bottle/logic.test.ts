import { describe, expect, it } from 'vitest';
import { cleanBottle, newBottle, spin } from './logic';

describe('Spin the Bottle', () => {
  it('turns 4 to 6 whole turns forward and stops on the drawn degree', () => {
    const draws = [2, 123];
    const b = spin({ deg: 400, spins: 3, prompt: null }, () => draws.shift()!);
    expect(b.spins).toBe(4);
    expect(b.deg % 360).toBe(123);
    expect(b.deg - 400).toBeGreaterThanOrEqual(6 * 360 - 360);
    expect(b.deg).toBeGreaterThan(400);
  });

  it('stops evenly all round the board', () => {
    const buckets = new Array(8).fill(0);
    let b = newBottle();
    const N = 8000;
    for (let i = 0; i < N; i++) {
      b = spin(b);
      buckets[Math.floor((b.deg % 360) / 45)]++;
    }
    for (const n of buckets) expect(Math.abs(n - N / 8)).toBeLessThan(N / 8 * 0.12);
  });

  it('cleans what storage gives back', () => {
    expect(cleanBottle(null)).toEqual({ deg: 0, spins: 0, prompt: null });
    expect(cleanBottle({ deg: -5, spins: 1.5 })).toEqual({ deg: 0, spins: 0, prompt: null });
    expect(cleanBottle({ deg: 720, spins: 2 })).toEqual({ deg: 720, spins: 2, prompt: null });
    expect(cleanBottle({ deg: 720, spins: 2, prompt: 4 })).toEqual({ deg: 720, spins: 2, prompt: 4 });
    expect(cleanBottle({ deg: 720, spins: 2, prompt: -1 })).toEqual({ deg: 720, spins: 2, prompt: null });
  });

  it('gives no prompt when just spinning (the original mode)', () => {
    expect(spin(newBottle()).prompt).toBeNull();
  });

  it('in Things to do gives a prompt, never the same one twice in a row', () => {
    let b = spin(newBottle(), undefined, 5);
    expect(b.prompt).not.toBeNull();
    for (let i = 0; i < 500; i++) {
      const next = spin(b, undefined, 5);
      expect(next.prompt).not.toBe(b.prompt);
      expect(next.prompt).toBeGreaterThanOrEqual(0);
      expect(next.prompt).toBeLessThan(5);
      b = next;
    }
    // Every prompt comes up.
    const seen = new Set<number>();
    for (let i = 0; i < 200; i++) seen.add((b = spin(b, undefined, 5)).prompt!);
    expect(seen.size).toBe(5);
  });
});
