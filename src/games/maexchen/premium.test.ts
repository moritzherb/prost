import { describe, expect, it } from 'vitest';
import { announce, newRound, peek, reveal, shake, type Round } from './logic';
import { allowedHouse, cleanHouse, DEFAULT_HOUSE, loss, standing, type Scoring } from './premium';

const fixed = (a: number, b: number) => {
  const q = [(a - 0.5) / 6, (b - 0.5) / 6];
  return () => q.shift() ?? 0;
};

describe('house rules', () => {
  it('classic for everyone without Premium; cleaned with it', () => {
    expect(allowedHouse({ blindShake: false, equalAllowed: true, maexchenCost: 1 }, () => false)).toEqual(DEFAULT_HOUSE);
    expect(cleanHouse({ blindShake: false, equalAllowed: true, maexchenCost: 9 })).toEqual({ blindShake: false, equalAllowed: true, maexchenCost: 2 });
    expect(cleanHouse('junk')).toEqual(DEFAULT_HOUSE);
  });
  it('no blind shake: after looking, the cup can’t be shaken again', () => {
    let r: Round = newRound(0);
    r = peek(shake(r, fixed(3, 1)));
    const again = shake(r, fixed(6, 6), { blindShake: false, equalAllowed: false, maexchenCost: 2 });
    expect(again).toBe(r);
  });
  it('equal values allowed: announcing the same value is fine', () => {
    const house = { blindShake: true, equalAllowed: true, maexchenCost: 2 as const };
    let r: Round = { ...newRound(0), phase: 'look', claim: { by: 1, value: 42, blind: false } };
    r = announce(r, 42, house);
    expect(r.phase).toBe('pass');
    expect(announce({ ...newRound(0), phase: 'look', claim: { by: 1, value: 42, blind: false } }, 42).phase).toBe('look');
  });
  it('a Mäxchen costs 1 or 2 (never more)', () => {
    const r: Round = { ...newRound(0), dice: [2, 1], phase: 'pass', claim: { by: 0, value: 21, blind: false } };
    expect(reveal(r, 3).verdict?.sips).toBe(2);
    expect(reveal(r, 3, { blindShake: true, equalAllowed: false, maexchenCost: 1 }).verdict?.sips).toBe(1);
  });
});

describe('points, lives and tournaments', () => {
  const ids = ['a', 'b', 'c'];
  it('points: penalty points add up; reaching the limit ends it, the fewest win', () => {
    const s: Scoring = { kind: 'points', limit: 3 };
    let tally = loss({}, 'a', 2, s);
    tally = loss(tally, 'b', 1, s);
    expect(standing(tally, ids, s, 2)).toEqual({ over: false, winners: [], out: [] });
    tally = loss(tally, 'a', 1, s);
    expect(standing(tally, ids, s, 3)).toEqual({ over: true, winners: ['c'], out: ['a'] });
  });
  it('lives: a lost round costs one; the last one standing wins', () => {
    const s: Scoring = { kind: 'lives', lives: 1 };
    let tally = loss({}, 'a', 2, s);
    expect(tally.a).toBe(1); // a Mäxchen still costs one life only
    expect(standing(tally, ids, s, 1)).toEqual({ over: false, winners: [], out: ['a'] });
    tally = loss(tally, 'b', 1, s);
    expect(standing(tally, ids, s, 2)).toEqual({ over: true, winners: ['c'], out: ['a', 'b'] });
  });
  it('tournament: after its rounds the fewest penalty points win (ties share)', () => {
    const s: Scoring = { kind: 'tournament', rounds: 3 };
    let tally = loss({}, 'a', 1, s);
    tally = loss(tally, 'b', 2, s);
    expect(standing(tally, ids, s, 2).over).toBe(false);
    tally = loss(tally, 'a', 1, s);
    expect(standing(tally, ids, s, 3)).toEqual({ over: true, winners: ['c'], out: [] });
  });
  it('sips: never over', () => {
    expect(standing(loss({}, 'a', 2, { kind: 'sips' }), ids, { kind: 'sips' }, 50).over).toBe(false);
  });
});
