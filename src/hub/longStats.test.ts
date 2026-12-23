import { beforeEach, describe, expect, it, vi } from 'vitest';
import { HISTORY_MAX, loadHistory, recordFinished, resetStats } from '../lib/stats';
import { longStats, nightOf } from './longStats';

const at = (iso: string) => new Date(iso).getTime();

describe('long-term stats', () => {
  it('has nothing to say without a history (not zeros made up)', () => {
    const s = longStats([], at('2026-12-08T20:00:00'));
    expect(s).toMatchObject({ since: null, total: 0, nights: 0, bestNight: null, weekday: null, trends: [], recent: [] });
  });

  it('counts a game after midnight for the night before', () => {
    expect(nightOf(at('2026-12-06T01:30:00'))).toBe('2026-12-05');
    expect(nightOf(at('2026-12-06T07:00:00'))).toBe('2026-12-06');
  });

  it('works out nights, the best night, the weekday and the trends', () => {
    const now = at('2026-12-08T20:00:00');
    const h = [
      { g: 'kings-cup', at: at('2026-12-05T21:00:00'), n: 4 },
      { g: 'speed', at: at('2026-12-05T23:00:00'), n: 2 },
      { g: 'kings-cup', at: at('2026-12-06T01:00:00'), n: 4 },
      { g: 'trash', at: at('2026-11-20T20:00:00'), n: 2 },
      { g: 'kings-cup', at: at('2026-10-20T20:00:00'), n: 3 },
      { g: 'speed', at: at('2026-06-01T20:00:00'), n: 2 },
    ];
    const s = longStats(h, now, 3);
    expect(s.since).toBe(at('2026-06-01T20:00:00'));
    expect(s).toMatchObject({ total: 6, nights: 4, tried: 3, bestNight: { night: '2026-12-05', games: 3 }, weekday: 6 });
    expect(s.trends).toEqual([
      { game: 'kings-cup', now: 2, before: 1 },
      { game: 'speed', now: 1, before: 0 },
      { game: 'trash', now: 1, before: 0 },
    ]);
    expect(s.recent.map((e) => e.g)).toEqual(['kings-cup', 'speed', 'kings-cup']);
  });
});

describe('games taken out of the app', () => {
  it('stay in the nights, but not among the games tried (or there would be “49 of 47”)', () => {
    const now = at('2026-12-08T20:00:00');
    const s = longStats([{ g: 'titanic', at: now - 1000, n: 4 }, { g: 'speed', at: now - 500, n: 2 }], now);
    expect(s).toMatchObject({ total: 2, nights: 1, tried: 1 });
  });
});

describe('the history', () => {
  beforeEach(() => {
    const mem = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) });
    resetStats();
  });

  it('records each finished game once, with how many played', () => {
    recordFinished('speed', 1_000_000, ['a', 'b', 'b']);
    recordFinished('speed', 1_005_000, ['a', 'b']);
    recordFinished('trash', 2_000_000);
    expect(loadHistory()).toEqual([
      { g: 'speed', at: 1_000_000, n: 2 },
      { g: 'trash', at: 2_000_000, n: 0 },
    ]);
  });

  it('keeps the newest ones and drops damaged entries', () => {
    localStorage.setItem('prost:history', JSON.stringify([...Array.from({ length: HISTORY_MAX }, (_, i) => ({ g: 'speed', at: i, n: 1 })), null, { g: 3 }]));
    recordFinished('trash', 10_000_000_000);
    const h = loadHistory();
    expect(h).toHaveLength(HISTORY_MAX);
    expect(h.at(-1)).toEqual({ g: 'trash', at: 10_000_000_000, n: 0 });
    expect(h[0].at).toBe(1);
  });

  it('is cleared with the stats', () => {
    recordFinished('speed', 1);
    resetStats();
    expect(loadHistory()).toEqual([]);
  });
});
