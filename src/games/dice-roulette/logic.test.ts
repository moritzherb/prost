import { describe, expect, it } from 'vitest';
import { cleanRoulette, isClean, newRoulette, roll, rollerOf } from './logic';

const ids = ['a', 'b', 'c'];

describe('Dice Roulette', () => {
  it('fills an empty cup, then drinks it when it comes up again', () => {
    let r = newRoulette();
    r = roll(r, ids, () => 3);
    expect(r.cups[3]).toBe(true);
    expect(r.last).toEqual({ n: 3, by: 'a', filled: true });
    r = roll(r, ids, () => 3);
    expect(r.cups[3]).toBe(false);
    expect(r.last).toEqual({ n: 3, by: 'b', filled: false });
  });

  it('goes round the players in order', () => {
    let r = newRoulette();
    const seen: string[] = [];
    for (let i = 0; i < 4; i++) {
      seen.push(rollerOf(r, ids));
      r = roll(r, ids, () => i % 6);
    }
    expect(seen).toEqual(['a', 'b', 'c', 'a']);
    expect(r.rolls).toBe(4);
  });

  it('rolls every number about as often', () => {
    const counts = Array(6).fill(0);
    let r = newRoulette();
    for (let i = 0; i < 6000; i++) {
      r = roll(r, ids);
      counts[r.last!.n]++;
    }
    for (const c of counts) expect(Math.abs(c - 1000)).toBeLessThan(150);
  });

  it('clean table: all cups start full, empty ones are skipped, the last one ends it', () => {
    let r = newRoulette('clean', 'wine');
    expect(r.cups.every(Boolean)).toBe(true);
    for (let i = 0; i < 6; i++) {
      expect(isClean(r)).toBe(false);
      r = roll(r, ids, () => i);
    }
    expect(isClean(r)).toBe(true);
    expect(roll(r, ids, () => 0)).toBe(r);
    let s = roll(newRoulette('clean'), ids, () => 2);
    s = roll(s, ids, () => 2);
    expect(s.last).toEqual({ n: 2, by: 'b', filled: false, skipped: true });
    expect(s.cups[2]).toBe(false);
    expect(cleanRoulette(JSON.parse(JSON.stringify(s)))).toEqual(s);
  });

  it('cleans what storage gives back', () => {
    expect(cleanRoulette(null)).toEqual(newRoulette());
    expect(cleanRoulette({ cups: [true], turn: -1, last: { n: 9, by: 'a' } })).toEqual(newRoulette());
    const r = roll(newRoulette(), ids, () => 1);
    expect(cleanRoulette(JSON.parse(JSON.stringify(r)))).toEqual(r);
  });
});
