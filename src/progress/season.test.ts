import { describe, expect, it } from 'vitest';
import { claimable, cleanSeason, liquid, reached, toNext, weekOf } from './season';

const raw = {
  id: 's1',
  name: 'Season one',
  starts_at: '2027-01-01T00:00:00Z',
  ends_at: '2027-02-26T00:00:00Z',
  levels: [
    { xp: 10, free: { item: 'a' }, premium: { item: 'b' } },
    { xp: 30, free: null, premium: { item: 'c' } },
    { xp: 60, free: { item: 'd' }, premium: null },
  ],
  xp: 35,
  bank: 120,
  claims: [{ level: 0, track: 'free' }, { level: 9, track: 'odd' }],
  premium: false,
};

describe('season pass', () => {
  it('reads the server season and refuses a malformed one', () => {
    const s = cleanSeason(raw)!;
    expect(s).toMatchObject({ id: 's1', xp: 35, bank: 120, premium: false });
    expect([...s.claims]).toEqual(['0:free']);
    expect(cleanSeason(null)).toBeNull();
    expect(cleanSeason({ ...raw, ends_at: raw.starts_at })).toBeNull();
    expect(cleanSeason({ ...raw, levels: [{ xp: -1 }] })).toBeNull();
    expect(cleanSeason({ ...raw, levels: [{ xp: 5, free: { item: 'Bad Id' } }] })?.levels[0].free).toBeNull();
  });

  it('opens only reached, unclaimed rewards; premium ones retroactively once unlocked', () => {
    const s = cleanSeason(raw)!;
    expect(reached(s)).toBe(2);
    expect(claimable(s, false)).toEqual([]);
    expect(claimable(s, true).map((c) => `${c.level}:${c.track}`)).toEqual(['0:premium', '1:premium']);
  });

  it('knows how far it is to the next level, from the last one reached', () => {
    const s = cleanSeason(raw)!;
    expect(toNext(s)).toEqual({ have: 5, need: 30 });
    expect(toNext({ ...s, xp: 4 })).toEqual({ have: 4, need: 10 });
    expect(toNext({ ...s, xp: 60 })).toBeNull();
  });

  it('counts the weeks of an 8-week season', () => {
    const s = cleanSeason(raw)!;
    expect(weekOf(s, Date.parse('2027-01-01T12:00:00Z'))).toEqual({ week: 1, weeks: 8 });
    expect(weekOf(s, Date.parse('2027-02-25T12:00:00Z'))).toEqual({ week: 8, weeks: 8 });
    expect(weekOf(s, Date.parse('2026-12-01T00:00:00Z')).week).toBe(1);
  });

  it('fills the pipes to each reached node and between nodes with the XP', () => {
    const at = (xp: number) => liquid(cleanSeason({ ...raw, xp })!);
    expect(at(0)).toBe(0);
    expect(at(5)).toBe(0.25);
    expect(at(10)).toBe(0.5);
    expect(at(20)).toBe(1);
    expect(at(30)).toBe(1.5);
    expect(at(59)).toBeCloseTo(2.467, 2);
    expect(at(60)).toBe(3);
    expect(at(999)).toBe(3);
  });

  it('keeps a reward\'s rarity only when it is one of the three', () => {
    const s = cleanSeason({ ...raw, levels: [{ xp: 10, free: { item: 'a', rarity: 'rare' }, premium: { item: 'b', rarity: 'mythic' } }] })!;
    expect(s.levels[0].free).toEqual({ item: 'a', rarity: 'rare' });
    expect(s.levels[0].premium).toEqual({ item: 'b' });
  });
});
