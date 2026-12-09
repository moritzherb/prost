import { describe, expect, it } from 'vitest';
import { cleanActive, cleanNight, cleanNights, duplicate, MAX_GAMES, move, newNight, nextDate, followEdit } from './gameNights';

describe('game night plans', () => {
  it('keeps what a stored plan can keep', () => {
    const n = cleanNight({ id: 'a', name: '  Friday  ', games: ['kings-cup', 'nope', 'speed', 3], minutes: 9999, repeat: 'yearly', date: '2026-13-40', time: '25:00' });
    expect(n).toEqual({ id: 'a', name: 'Friday', games: ['kings-cup', 'speed'], minutes: 600, repeat: 'none', date: null, time: null });
    expect(cleanNight({ name: 'no id' })).toBeNull();
    expect(cleanNight({ id: 'b', games: Array(30).fill('speed') })!.games).toHaveLength(MAX_GAMES);
  });

  it('drops damaged and repeated plans', () => {
    expect(cleanNights([{ id: 'a' }, null, { id: 'a' }, 'x', { id: 'b' }]).map((n) => n.id)).toEqual(['a', 'b']);
    expect(cleanNights('nope')).toEqual([]);
  });

  it('keeps the running night only while it fits its plan', () => {
    const nights = [{ ...newNight('a'), games: ['speed', 'trash'] }];
    expect(cleanActive({ id: 'a', at: 1 }, nights)).toEqual({ id: 'a', at: 1 });
    expect(cleanActive({ id: 'a', at: 2 }, nights)).toBeNull();
    expect(cleanActive({ id: 'gone', at: 0 }, nights)).toBeNull();
  });

  it('moves a game one place, never off the ends', () => {
    expect(move(['a', 'b', 'c'], 1, -1)).toEqual(['b', 'a', 'c']);
    expect(move(['a', 'b', 'c'], 2, 1)).toEqual(['a', 'b', 'c']);
  });

  it('duplicates under a new id without sharing the game list', () => {
    const a = { ...newNight('a'), games: ['speed'] };
    const b = duplicate(a, 'b', 'Copy');
    b.games.push('trash');
    expect(a.games).toEqual(['speed']);
    expect(b).toMatchObject({ id: 'b', name: 'Copy' });
  });

  it('finds the next night', () => {
    expect(nextDate({ date: '2026-12-10', repeat: 'none' }, '2026-12-08')).toBe('2026-12-10');
    expect(nextDate({ date: '2026-12-01', repeat: 'none' }, '2026-12-08')).toBeNull();
    expect(nextDate({ date: '2026-12-01', repeat: 'weekly' }, '2026-12-08')).toBe('2026-12-08');
    expect(nextDate({ date: '2026-12-01', repeat: 'weekly' }, '2026-12-09')).toBe('2026-12-15');
    expect(nextDate({ date: '2026-12-01', repeat: 'fortnightly' }, '2026-12-09')).toBe('2026-12-15');
    expect(nextDate({ date: '2026-01-31', repeat: 'monthly' }, '2026-02-02')).toBe('2026-02-28');
    expect(nextDate({ date: '2026-01-31', repeat: 'monthly' }, '2026-03-01')).toBe('2026-03-31');
    expect(nextDate({ date: null, repeat: 'weekly' }, '2026-12-08')).toBeNull();
  });
});

describe('editing the night being played', () => {
  const a = { id: 'n', at: 2 };
  it('stays on the game that was up', () => {
    expect(followEdit(a, ['x', 'y', 'z', 'w'], ['y', 'z', 'w'])).toEqual({ id: 'n', at: 1 });
    expect(followEdit(a, ['x', 'y', 'z', 'w'], ['z', 'x', 'y', 'w'])).toEqual({ id: 'n', at: 0 });
    expect(followEdit(a, ['x', 'y', 'z', 'z'], ['x', 'y', 'z', 'z'])).toEqual({ id: 'n', at: 2 });
  });
  it('keeps the step when that game is gone, and ends a night with no games left', () => {
    expect(followEdit(a, ['x', 'y', 'z', 'w'], ['x', 'y', 'w'])).toEqual({ id: 'n', at: 2 });
    expect(followEdit(a, ['x', 'y', 'z'], ['x'])).toEqual({ id: 'n', at: 0 });
    expect(followEdit(a, ['x', 'y', 'z'], [])).toBeNull();
  });
});
