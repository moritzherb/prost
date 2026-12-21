import { describe, expect, it } from 'vitest';
import { ACHIEVEMENTS, achievements, cleanAchievements, wornTitle } from './achievements';

describe('achievements', () => {
  it('unlocks nothing without the server, whatever this phone recorded', () => {
    const list = achievements(null, 27);
    expect(list.every((a) => !a.done && a.now === 0)).toBe(true);
  });

  it('keeps the nine existing ids and shows all 30 (games-10000 added by owner decision)', () => {
    const ids = ACHIEVEMENTS.map((a) => a.id);
    expect(ids).toHaveLength(30);
    expect(new Set(ids).size).toBe(30);
    expect(ids).toContain('games-10000');
    for (const id of ['first-game', 'games-10', 'games-50', 'games-100', 'tried-5', 'tried-15', 'tried-all', 'big-crew', 'nights-10']) expect(ids).toContain(id);
  });

  it('shows the server\'s unlocks and counters only', () => {
    const server = cleanAchievements({ unlocked: ['first-game', 'games-10', 42], linked: false, stats: { games: 13, tried: 4, days: 3, crew: -2, people: 'x' } });
    const by = Object.fromEntries(achievements(server, 27).map((a) => [a.id, a]));
    expect(by['first-game'].done).toBe(true);
    expect(by['games-10']).toMatchObject({ done: true, now: 10, target: 10 });
    expect(by['games-50']).toMatchObject({ done: false, now: 13, target: 50 });
    expect(by['tried-5']).toMatchObject({ done: false, now: 4 });
    expect(by['nights-10']).toMatchObject({ now: 3, done: false });
    expect(by['crew-6'].now).toBe(0);
    // A counter at the target is not an unlock: only the server's list is.
    expect(achievements(cleanAchievements({ unlocked: [], stats: { games: 500 } }), 27).find((a) => a.id === 'games-250')).toMatchObject({ done: false, now: 250 });
  });

  it('marks the strong ones as needing a linked account until the server says it is linked', () => {
    const strong = (linked: boolean) => achievements(cleanAchievements({ unlocked: [], linked, stats: {} }), 27).filter((a) => a.needsLink).map((a) => a.id);
    expect(strong(false).sort()).toEqual(['big-crew', 'people-25', 'wins-50']);
    expect(strong(true)).toEqual([]);
  });

  it('fills the Completionist bar with full-length games of the games old enough, not any game tried', () => {
    const at = (stats: Record<string, number>) => achievements(cleanAchievements({ unlocked: [], stats }), 33).find((a) => a.id === 'tried-all');
    expect(at({ tried: 30, full_tried: 12, full_needed: 31 })).toMatchObject({ now: 12, target: 31 });
    // An older server without the two counters: nothing counted against the games on the phone.
    expect(at({ tried: 30 })).toMatchObject({ now: 0, target: 33 });
  });

  it('rejects an answer that is not one', () => {
    expect(cleanAchievements(null)).toBeNull();
    expect(cleanAchievements({ unlocked: 'all' })).toBeNull();
  });

  it('wears only an unlocked title', () => {
    const list = achievements(cleanAchievements({ unlocked: ['first-game'], stats: {} }), 27);
    expect(wornTitle('first-game', list)?.title).toBe('Rookie');
    expect(wornTitle('games-100', list)).toBeNull();
    expect(wornTitle(42, list)).toBeNull();
  });

  it('shows the server\'s reward per achievement (XP, Dice Coins or nothing) and the verified account', () => {
    const server = cleanAchievements({
      unlocked: [],
      verified: true,
      rewards: { 'first-game': { xp: 75, coins: null }, 'verified-account': { xp: null, coins: 100 }, 'games-10': { xp: null, coins: null }, 'games-50': { xp: -5, coins: 1.5 } },
      stats: { games: 600 },
    });
    const list = achievements(server, 27);
    const at = (id: string) => list.find((a) => a.id === id);
    expect(at('first-game')?.reward).toEqual({ xp: 75, coins: null });
    expect(at('verified-account')).toMatchObject({ reward: { xp: null, coins: 100 }, now: 1, target: 1 });
    expect(at('games-10')?.reward).toBeNull();
    expect(at('games-50')?.reward).toBeNull();
    expect(at('games-500')).toMatchObject({ now: 500, target: 500, done: false });
    expect(at('games-1000')).toMatchObject({ now: 600, target: 1000 });
    // Nothing from the server: no reward shown, and not verified.
    expect(achievements(null, 27).find((a) => a.id === 'verified-account')).toMatchObject({ reward: null, now: 0 });
  });
});
