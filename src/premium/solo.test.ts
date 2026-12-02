import { beforeEach, describe, expect, it, vi } from 'vitest';
import { newDeck } from '../lib/cards';
import { cardCode, dayKey, parseCards, recordPlay, seededShuffle, statsOf, weekKey } from './solo';

let mem: Map<string, string>;
beforeEach(() => {
  mem = new Map();
  vi.stubGlobal('localStorage', { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) });
});

describe('solo challenges', () => {
  it('daily and weekly keys: the phone’s date; a week from Monday', () => {
    expect(dayKey(new Date(2026, 11, 2))).toBe('2026-12-02');
    expect(weekKey(new Date(2026, 11, 2))).toBe(weekKey(new Date(2026, 11, 6)));
    expect(weekKey(new Date(2026, 11, 7))).not.toBe(weekKey(new Date(2026, 11, 6)));
  });
  it('the same seed deals the same cards for everyone, another seed others', () => {
    const d = newDeck();
    expect(seededShuffle(d, 'accordion:2026-12-02')).toEqual(seededShuffle(d, 'accordion:2026-12-02'));
    expect(seededShuffle(d, 'accordion:2026-12-02')).not.toEqual(seededShuffle(d, 'accordion:2026-12-03'));
    expect(seededShuffle(d, 'x')).toHaveLength(52);
  });
  it('card sequences: written as codes, read back; anything else refused', () => {
    const d = newDeck().slice(0, 5);
    expect(parseCards(d.map(cardCode).join(' '))).toEqual(d);
    expect(parseCards('AS 10H qd')).toEqual([{ value: 14, suit: 'spades' }, { value: 10, suit: 'hearts' }, { value: 12, suit: 'diamonds' }]);
    expect(parseCards('AS AS')).toBeNull();
    expect(parseCards('ZZ')).toBeNull();
    expect(parseCards('')).toEqual([]);
  });
  it('personal records: plays, wins, win rate, best, streaks', () => {
    recordPlay('beat-the-deck', { won: true, score: 10 });
    recordPlay('beat-the-deck', { won: true, score: 4 });
    recordPlay('beat-the-deck', { won: false, score: 20 });
    recordPlay('beat-the-deck', { won: true, score: 7 });
    expect(statsOf('beat-the-deck')).toEqual({ plays: 4, wins: 3, rate: 75, best: 4, streak: 1, bestStreak: 2 });
    expect(statsOf('accordion')).toEqual({ plays: 0, wins: 0, rate: 0, best: null, streak: 0, bestStreak: 0 });
  });
});
