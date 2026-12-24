import { readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ACHIEVEMENTS } from '../achievements';
import { MIN_ACCOUNT_AGE_MS, PROPOSED_ACHIEVEMENTS, TIERS, achievementXp, verifiedParticipants, type AccountInfo, type SeatReport } from './achievementsProposal';
import { GAME_PROFILES, MODELS, PLAYERS, RETIRED, SEASON_WEEKS, fastest, fastestFrom, gameDay, mostIn, gameXp, levelAt, levelTable, maxDay, model, seasonTotal, seasonWeek, simulate, underCap } from './economy';
import { renderGenerated } from './render';
import { SEASON_ASSETS } from './assets';
import { COSMETICS } from '../../premium/cosmetics';

const profile = (id: string) => GAME_PROFILES.find((g) => g.id === id)!;
const A = MODELS[0];

describe('season economy proposal', () => {
  it('has a profile for every game in the registry, and only those', async () => {
    const { GAMES } = await import('../../games/registry');
    expect(GAME_PROFILES.map((g) => g.id).sort()).toEqual([...GAMES.map((g) => g.id), ...RETIRED].sort());
    for (const g of GAME_PROFILES) expect(g.floor).toBeLessThan(g.full);
    // Loads every game: give it time on a busy machine.
  }, 30_000);

  it.each(MODELS)('model $id: every level needs more XP than the one before', (m) => {
    const rows = levelTable(m);
    expect(rows).toHaveLength(m.levels);
    for (let i = 1; i < rows.length; i++) {
      expect(rows[i].need).toBeGreaterThan(rows[i - 1].need);
      expect(rows[i].increase).toBe(rows[i].need - rows[i - 1].need);
      expect(rows[i].cumulative).toBe(rows[i - 1].cumulative + rows[i].need);
    }
    // Closed form of the arithmetic curve.
    expect(seasonTotal(m)).toBe(m.levels * m.curve.first + (m.curve.step * m.levels * (m.levels - 1)) / 2);
    expect(levelAt(m, seasonTotal(m))).toBe(m.levels);
    expect(levelAt(m, seasonTotal(m) - 1)).toBe(m.levels - 1);
  });

  it.each(MODELS)('model $id: free track ends on a legendary; premium has more rares and legendaries', (m) => {
    const count = (t: Record<number, string>, r: string) => Object.values(t).filter((x) => x === r).length;
    expect(m.free[m.levels]).toBe('legendary');
    expect(count(m.free, 'legendary')).toBe(1);
    expect(count(m.free, 'rare')).toBeGreaterThanOrEqual(2);
    expect(count(m.premium, 'rare')).toBeGreaterThan(count(m.free, 'rare'));
    expect(count(m.premium, 'legendary')).toBeGreaterThanOrEqual(4);
    for (const l of [...Object.keys(m.free), ...Object.keys(m.premium)].map(Number)) expect(l >= 1 && l <= m.levels).toBe(true);
  });

  it.each(MODELS)('model $id: nobody can finish in under four weeks, from any start day', (m) => {
    // The owner rejected a 10-day season. Any 10 days touch at most three season weeks
    // (the last day of one, a whole one, the first two of the next), and three weeks' limits stay under the season.
    expect(3 * m.weeklyLimit).toBeLessThan(seasonTotal(m));
    expect(mostIn(m, 10)).toBeLessThanOrEqual(3 * m.weeklyLimit);
    expect(mostIn(m, 10)).toBeLessThan(0.6 * seasonTotal(m));
    // One evening: under a fifth of the season.
    expect(maxDay(m)).toBeLessThan(seasonTotal(m) / 5);
    for (let day = 0; day < SEASON_WEEKS * 7; day++) {
      const f = fastestFrom(m, day);
      if (f.days !== null) expect(f.days).toBeGreaterThanOrEqual(28);
    }
    expect(fastest(m).days).toBeGreaterThanOrEqual(28);
    expect(fastest(m, false).days).toBeGreaterThanOrEqual(fastest(m).days!);
  });

  it('model A keeps the approved numbers', () => {
    const a = model('A');
    expect([a.levels, seasonTotal(a), a.dailyCap, a.weeklyLimit, a.achievementWeekly]).toEqual([40, 9480, 1000, 1800, 600]);
    // Weeks start on the player's own first game day, so every start day takes as long as day 1.
    expect(fastestFrom(a, 0).days).toBe(36);
    expect(fastest(a).days).toBe(36);
    expect(mostIn(a, 10)).toBe(5200);
    expect(Object.entries(a.free).filter(([, r]) => r !== 'common')).toEqual([['16', 'rare'], ['24', 'rare'], ['40', 'legendary']]);
    expect(Object.keys(a.premium)).toHaveLength(24);
    expect(Object.values(a.premium).filter((r) => r === 'rare')).toHaveLength(8);
    expect(Object.values(a.premium).filter((r) => r === 'legendary')).toHaveLength(5);
  });

  it.each(MODELS)('model $id: no week ever adds more than the weekly limit, achievements included', (m) => {
    for (const p of PLAYERS) {
      const s = simulate(m, p, achievementXp(m));
      s.weeks.forEach((w, i) => expect(w.total - (i ? s.weeks[i - 1].total : 0)).toBeLessThanOrEqual(m.weeklyLimit));
      expect(s.weeks.at(-1)!.achievementXp).toBeLessThanOrEqual(SEASON_WEEKS * m.achievementWeekly);
    }
  });

  it('a skipped, rushed or abandoned game earns nothing', () => {
    expect(gameXp(A, profile('speed'), { minutes: 1, completed: true }).xp).toBe(0);
    expect(gameXp(A, profile('spellbound'), { minutes: 40, completed: false }).xp).toBe(0);
    expect(gameXp(A, profile('who-drinks'), { minutes: 4.9, completed: true }).xp).toBe(0);
  });

  it('short games are worth less than long ones, but not nothing', () => {
    const short = gameXp(A, profile('accordion'), { minutes: 6, completed: true }).xp;
    const medium = gameXp(A, profile('trash'), { minutes: 15, completed: true }).xp;
    const long = gameXp(A, profile('vierer'), { minutes: 35, completed: true }).xp;
    expect(short).toBeGreaterThan(0);
    expect(short).toBeLessThan(medium);
    expect(medium).toBeLessThan(long);
    // Staying longer than the full length adds nothing.
    expect(gameXp(A, profile('vierer'), { minutes: 300, completed: true }).xp).toBe(long);
  });

  it('a cut-short game earns between half and all of its XP', () => {
    const x = gameXp(A, profile('maexchen'), { minutes: 7, completed: true });
    expect(x.time).toBeCloseTo(0.75);
    expect(x.xp).toBe(75);
  });

  it('the win bonus needs at least two other verified players, and stays small', () => {
    const p = profile('trash');
    const lost = gameXp(A, p, { minutes: 15, completed: true, won: false, verifiedOthers: 3 }).xp;
    expect(gameXp(A, p, { minutes: 15, completed: true, won: true, verifiedOthers: 3 }).xp).toBe(Math.round(lost * 1.25));
    expect(gameXp(A, p, { minutes: 15, completed: true, won: true, verifiedOthers: 1 }).xp).toBe(lost);
    // One-phone games have no winner that maps to an account.
    expect(gameXp(A, profile('maexchen'), { minutes: 15, completed: true, won: true, verifiedOthers: 5 }).bonus).toBe(0);
    for (const m of MODELS) expect(m.winBonus).toBeLessThanOrEqual(0.3);
  });

  it('repeating the same game earns less from the repeat limit on, and the cap stops the rest', () => {
    const p = profile('trash');
    expect(gameXp(A, p, { minutes: 15, completed: true, nthToday: A.repeat.from - 1 }).xp).toBe(100);
    expect(gameXp(A, p, { minutes: 15, completed: true, nthToday: A.repeat.from }).xp).toBe(50);
    expect(underCap(A, A.dailyCap - 30, 100)).toBe(30);
    expect(underCap(A, A.dailyCap, 100)).toBe(0);
  });

  it('catch-up (model B) only helps the week’s first games', () => {
    const B = MODELS[1];
    const p = profile('trash');
    expect(gameXp(B, p, { minutes: 15, completed: true, nthThisWeek: 1 }).xp).toBe(150);
    expect(gameXp(B, p, { minutes: 15, completed: true, nthThisWeek: 5 }).xp).toBe(100);
  });

  it('the game day resets at 10:00 UTC, whatever the time zone or daylight saving', () => {
    const at = (iso: string) => Date.parse(iso);
    // A Saturday night in Berlin, winter (UTC+1) and summer (UTC+2): one game day each.
    expect(gameDay(at('2026-12-12T19:00:00Z'))).toBe(gameDay(at('2026-12-13T03:00:00Z')));
    expect(gameDay(at('2026-07-11T18:00:00Z'))).toBe(gameDay(at('2026-07-12T02:00:00Z')));
    expect(gameDay(at('2026-12-13T09:59:59Z'))).toBe(gameDay(at('2026-12-13T10:00:00Z')) - 1);
    // The night the clocks go back (Europe, 2026-10-25) is still one game day.
    expect(gameDay(at('2026-10-24T22:00:00Z'))).toBe(gameDay(at('2026-10-25T04:00:00Z')));
  });

  it('simulations: the recommended model A asks a regular player for the whole season', () => {
    const [p5, p10, p20, p40] = PLAYERS.map((p) => simulate(A, p, achievementXp(A)));
    // 5 a week: meaningful progress (over half the levels), not the whole season.
    expect(p5.completedWeek).toBeNull();
    expect(p5.weeks[7].level).toBeGreaterThan(A.levels / 2);
    // 10 a week: done in the last week with achievements; close without them.
    expect(p10.completedWeek).toBe(8);
    expect(simulate(A, PLAYERS[1], null).completedWeek).toBeNull();
    expect(simulate(A, PLAYERS[1], null).share).toBeGreaterThan(0.8);
    // 20 and 40 a week: faster, but at least five weeks.
    expect(p20.completedWeek).toBeGreaterThanOrEqual(5);
    expect(p40.completedWeek).toBeGreaterThanOrEqual(5);
    // Achievements help, but games stay the main source for players under the limit.
    for (const s of [p5, p10]) expect(s.weeks[7].achievementXp / s.weeks[7].total).toBeLessThan(0.25);
    // Nobody's achievement XP is left stuck in the bank by the end.
    for (const s of [p5, p10, p20, p40]) expect(s.bank).toBe(0);
  });

  it('season weeks count from the season start, the same instant for everyone', () => {
    const start = Date.parse('2027-01-04T10:00:00Z');
    expect(seasonWeek(start, start)).toBe(0);
    expect(seasonWeek(start + 7 * 86_400_000 - 1, start)).toBe(0);
    expect(seasonWeek(start + 7 * 86_400_000, start)).toBe(1);
    expect(seasonWeek(Date.parse('2027-03-01T09:59:59Z'), start)).toBe(7);
  });
});

describe('achievement proposal', () => {
  it('is the catalog the app shows, the nine existing ids kept', () => {
    const ids = PROPOSED_ACHIEVEMENTS.map((a) => a.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ACHIEVEMENTS.map((a) => a.id).sort()).toEqual([...ids].sort());
    expect(PROPOSED_ACHIEVEMENTS.filter((a) => a.existing)).toHaveLength(9);
  });

  it('has every difficulty, and nothing about drinking', () => {
    const by = (r: string) => PROPOSED_ACHIEVEMENTS.filter((a) => a.rarity === r).length;
    expect(by('common')).toBeGreaterThanOrEqual(8);
    expect(by('rare')).toBeGreaterThanOrEqual(8);
    expect(by('legendary')).toBeGreaterThanOrEqual(5);
    for (const a of PROPOSED_ACHIEVEMENTS) expect(`${a.name} ${a.desc} ${a.condition}`).not.toMatch(/drink|sip|shot|schluck|alcohol/i);
  });

  it('every multiplayer achievement needs real accounts and the room ledger', () => {
    for (const a of PROPOSED_ACHIEVEMENTS.filter((x) => x.accounts)) expect(a.needs).toBe('room-ledger');
  });

  it('verification gets stricter with the stakes', () => {
    for (const a of PROPOSED_ACHIEVEMENTS) {
      // Solo tier only for solo achievements, and every multiplayer one names a room tier.
      expect(a.tier === 'solo').toBe(!a.accounts);
      // Legendary multiplayer: strong; rare multiplayer: at least established.
      if (a.accounts && a.rarity === 'legendary') expect(a.tier).toBe('strong');
      if (a.accounts && a.rarity === 'rare') expect(['established', 'strong']).toContain(a.tier);
      // A high remaining risk is only accepted with the strongest tier.
      if (a.risk === 'high') expect(a.tier).toBe('strong');
    }
    expect(TIERS.strong.minAgeDays).toBeGreaterThan(TIERS.established.minAgeDays);
    expect(TIERS.strong.minPriorGames).toBeGreaterThan(TIERS.established.minPriorGames);
  });

  it('pays each achievement once, however often its condition is met again', () => {
    const xp = achievementXp(A);
    const stats = { games: 1, gameDays: 1, weekStreak: 0, roomGames: 0, roomWins: 0, longGames: 0, tried: 1, categories: 1, maxCrew: 0, people: 0, bestDay: 1, friends: 0 };
    expect(xp(stats)).toBe(A.achievementXp.common);
    expect(xp({ ...stats, games: 9 })).toBe(xp(stats));
  });

  describe('who counts as a real participant', () => {
    const start = Date.parse('2026-12-12T20:00:00Z');
    const session = { startedAt: start, finishedAt: start + 20 * 60_000, floorMinutes: 5 };
    const old: AccountInfo = { createdAt: start - 30 * 86_400_000, verifiedGames: 20 };
    const accounts = new Map<string, AccountInfo>(Array.from({ length: 8 }, (_, i) => [`acc-${i}`, old]));
    const seat = (account: string | null, more: Partial<SeatReport> = {}): SeatReport => ({ account, joinedAt: start - 60_000, finishedAt: session.finishedAt, ...more });
    const eight = Array.from({ length: 8 }, (_, i) => seat(`acc-${i}`));

    it('eight real, distinct, established accounts that played it through count', () => {
      expect(verifiedParticipants(session, eight, accounts)).toHaveLength(8);
    });

    it('crew entries typed into one phone never count', () => {
      const fake = [seat('acc-0'), ...Array.from({ length: 7 }, () => seat(null))];
      expect(verifiedParticipants(session, fake, accounts)).toEqual(['acc-0']);
    });

    it('one account in several seats counts once', () => {
      expect(verifiedParticipants(session, Array.from({ length: 8 }, () => seat('acc-0')), accounts)).toEqual(['acc-0']);
    });

    it('accounts the server does not know, or made just for this, do not count', () => {
      const fresh = new Map(accounts);
      fresh.set('new-1', { createdAt: start - MIN_ACCOUNT_AGE_MS + 1, verifiedGames: 50 });
      fresh.set('new-2', { createdAt: start - 60 * 86_400_000, verifiedGames: 2 });
      const seats = [...eight.slice(0, 5), seat('new-1'), seat('new-2'), seat('ghost')];
      expect(verifiedParticipants(session, seats, fresh)).toHaveLength(5);
    });

    it('late joiners and players who never reported the finish do not count', () => {
      const seats = [...eight.slice(0, 6), seat('acc-6', { joinedAt: start + 60_000 }), seat('acc-7', { finishedAt: undefined })];
      expect(verifiedParticipants(session, seats, accounts)).toHaveLength(6);
    });

    it('the basic room tier counts fresh accounts, but never typed-in crew or one account twice', () => {
      const fresh = new Map([['f1', { createdAt: start - 60_000, verifiedGames: 0 }], ['f2', { createdAt: start - 60_000, verifiedGames: 0 }]]);
      const seats = [seat('f1'), seat('f2'), seat('f2'), seat(null), seat(null)];
      expect(verifiedParticipants(session, seats, fresh, 'room').sort()).toEqual(['f1', 'f2']);
      expect(verifiedParticipants(session, seats, fresh, 'established')).toEqual([]);
    });

    it('the strong tier also needs 14 days and 10 games on 3 different game days', () => {
      const day = 86_400_000;
      const list = new Map<string, AccountInfo>([
        ['ok', { createdAt: start - 20 * day, verifiedGames: 12, gameDays: 3 }],
        ['one-day', { createdAt: start - 20 * day, verifiedGames: 40, gameDays: 1 }],
        ['young', { createdAt: start - 10 * day, verifiedGames: 40, gameDays: 9 }],
        ['few', { createdAt: start - 60 * day, verifiedGames: 9, gameDays: 9 }],
      ]);
      const seats = [...list.keys()].map((k) => seat(k));
      expect(verifiedParticipants(session, seats, list, 'strong')).toEqual(['ok']);
      expect(verifiedParticipants(session, seats, list, 'established').sort()).toEqual(['few', 'ok', 'one-day', 'young']);
    });

    it('a skipped or rushed game counts nobody', () => {
      expect(verifiedParticipants({ ...session, finishedAt: start + 2 * 60_000 }, eight, accounts)).toEqual([]);
    });
  });
});

describe('season rewards', () => {
  it('the asset checklist is exactly model A\'s two tracks, in existing Collection categories', () => {
    const track = (t: 'free' | 'premium') => Object.fromEntries(SEASON_ASSETS.filter((a) => a.track === t).map((a) => [a.level, a.rarity]));
    expect(track('free')).toEqual(Object.fromEntries(Object.entries(A.free)));
    expect(track('premium')).toEqual(Object.fromEntries(Object.entries(A.premium)));
    expect(SEASON_ASSETS).toHaveLength(34);
    const categories = new Set(COSMETICS.map((c) => c.category));
    for (const a of SEASON_ASSETS) expect(categories).toContain(a.category);
  });
});

describe('proposal document', () => {
  it('matches the computed tables', () => {
    const path = new URL('../../../docs/SEASON_ECONOMY_PROPOSAL.md', import.meta.url);
    const doc = readFileSync(path, 'utf8');
    const [head, rest] = doc.split('<!-- generated:start -->');
    const tail = rest.split('<!-- generated:end -->')[1];
    const next = `${head}<!-- generated:start -->\n${renderGenerated()}\n<!-- generated:end -->${tail}`;
    if (process.env.UPDATE_PROPOSAL) writeFileSync(path, next);
    expect(doc).toBe(next);
  });

  it('keeps the season at 8 weeks and calls 36 days only the minimum completion', () => {
    const doc = readFileSync(new URL('../../../docs/SEASON_ECONOMY_PROPOSAL.md', import.meta.url), 'utf8');
    expect(SEASON_WEEKS * 7).toBe(56);
    expect(doc).toContain('8 weeks (56 days)');
    // Every prose mention of the 36 days says what it is: a completion time, never the season's length
    // (table cells are labelled by their row or column header, which the generated tables set).
    for (const line of doc.split('\n').filter((l) => /\b36 days\b/.test(l) && !l.startsWith('| A |') && !l.startsWith('| B |'))) {
      expect(line).toMatch(/minimum|complet/i);
    }
    expect(doc).not.toMatch(/season (lasts|runs for|of) 36/i);
  });
});
