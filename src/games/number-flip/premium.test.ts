import { describe, expect, it } from 'vitest';
import { allowedSetup, cleanChallenge, standings, teamsOf, teamTotals, type NfSetup } from './premium';

const all = () => true;
const none = () => false;
const base: NfSetup = { mode: 'classic', size: 9, level: 'normal', rounds: 5 };

describe('allowedSetup', () => {
  it('keeps the free setup for everyone: 1–9 and 1–12, Normal and Hard, Classic', () => {
    expect(allowedSetup({ ...base, size: 12, level: 'hard' }, none)).toEqual({ ...base, size: 12, level: 'hard' });
  });
  it('turns Premium settings back into free ones when locked', () => {
    const locked = allowedSetup({ mode: 'challenge', size: 7, level: 'hard', rounds: 13, timeLimit: 90, teams: true, scoring: 'wins', challenge: 'c1' }, none);
    expect(locked).toEqual({ mode: 'classic', size: 9, level: 'hard', rounds: 5, timeLimit: 45, teams: false, scoring: 'total', challenge: undefined });
  });
  it('keeps them with Premium, within their limits', () => {
    expect(allowedSetup({ ...base, mode: 'tournament', size: 6, rounds: 20, scoring: 'wins', teams: true }, all)).toMatchObject({ mode: 'tournament', size: 6, rounds: 20, scoring: 'wins', teams: true });
    expect(allowedSetup({ ...base, size: 5 as never, rounds: 99, timeLimit: 3 }, all)).toMatchObject({ size: 9, rounds: 20, timeLimit: 15 });
  });
  it('asks per feature', () => {
    const asked = new Set<string>();
    allowedSetup({ ...base, mode: 'time', size: 10, teams: true, timeLimit: 60 }, (id) => (asked.add(id), true));
    expect([...asked].sort()).toEqual(['number-flip.advanced', 'number-flip.teams', 'number-flip.time-attack']);
  });
});

describe('teams (2 v 2)', () => {
  it('pairs the 1st and 3rd against the 2nd and 4th', () => {
    expect(teamsOf(['a', 'b', 'c', 'd'])).toEqual([['a', 'c'], ['b', 'd']]);
    expect(teamsOf(['a', 'b', 'c'])).toBeNull();
  });
  it('adds up each team; the lower total wins', () => {
    expect(teamTotals({ a: 3, b: 10, c: 4, d: 0 }, [['a', 'c'], ['b', 'd']])).toEqual([7, 10]);
  });
});

describe('tournament standings', () => {
  const rounds = [
    { a: 5, b: 3, c: 9 },
    { a: 2, b: 8, c: 9 },
    { a: 4, b: 1, c: 0 },
  ];
  it('total: lowest sum first', () => {
    expect(standings(rounds, 'total').map((s) => [s.id, s.value])).toEqual([['a', 11], ['b', 12], ['c', 18]]);
  });
  it('wins: most round wins first, ties by total', () => {
    expect(standings(rounds, 'wins').map((s) => [s.id, s.value])).toEqual([['a', 1], ['b', 1], ['c', 1]]);
    expect(standings([{ a: 1, b: 2 }, { a: 1, b: 2 }, { a: 5, b: 0 }], 'wins').map((s) => s.id)).toEqual(['a', 'b']);
  });
  it('ranks teams by their combined numbers', () => {
    const r = standings([{ a: 1, b: 9, c: 2, d: 0 }], 'total', [['a', 'c'], ['b', 'd']]);
    expect(r.map((s) => [s.id, s.value])).toEqual([['team-1', 3], ['team-2', 9]]);
  });
});

describe('challenges', () => {
  it('keeps a valid challenge', () => {
    expect(cleanChallenge({ size: 10, level: 'hard', rolls: [[1, 6], [3, 3]] })).toEqual({ size: 10, level: 'hard', rolls: [[1, 6], [3, 3]] });
  });
  it('refuses bad dice, sizes and lengths', () => {
    expect(cleanChallenge({ size: 13, level: 'normal', rolls: [[1, 2]] })).toBeNull();
    expect(cleanChallenge({ size: 9, level: 'easy', rolls: [[1, 2]] })).toBeNull();
    expect(cleanChallenge({ size: 9, level: 'normal', rolls: [[0, 7]] })).toBeNull();
    expect(cleanChallenge({ size: 9, level: 'normal', rolls: [] })).toBeNull();
    expect(cleanChallenge({ size: 9, level: 'normal', rolls: Array.from({ length: 61 }, () => [1, 1]) })).toBeNull();
    expect(cleanChallenge('x')).toBeNull();
  });
});

describe('teams only where they can be played', () => {
  it('needs 4 players, the long box and a mode with rounds of boxes', async () => {
    const { teamsActive } = await import('./premium');
    const on = { ...base, teams: true };
    expect(teamsActive(on, 4)).toBe(true);
    expect(teamsActive(on, 3)).toBe(false);
    expect(teamsActive({ ...on, square: true }, 4)).toBe(false);
    expect(teamsActive({ ...on, mode: 'survival' }, 4)).toBe(false);
    expect(teamsActive({ ...on, mode: 'challenge' }, 4)).toBe(false);
    expect(teamsActive(base, 4)).toBe(false);
  });
});

describe('best on a challenge', () => {
  it('belongs to that exact challenge: changing its dice starts a new best', async () => {
    const { challengeKey } = await import('./premium');
    const c = { size: 9, level: 'normal' as const, rolls: [[1, 2]] as [number, number][] };
    expect(challengeKey('c1', c)).toBe(challengeKey('c1', { ...c }));
    expect(challengeKey('c1', c)).not.toBe(challengeKey('c1', { ...c, rolls: [[2, 2]] }));
    expect(challengeKey('c1', c)).not.toBe(challengeKey('c2', c));
  });
});
