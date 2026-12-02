import { describe, expect, it } from 'vitest';
import { importPreset } from './presets';
import { addGame, cleanTour, joinTour, leaders, newTour, splitTour, tourOver, withTour } from './tournament';

describe('tournament', () => {
  it('adds up each game and ends after the set number', () => {
    let t = newTour(3, 3);
    t = addGame(t, [1, 0, 0]);
    t = addGame(t, [0, 1, 0]);
    expect(tourOver(t)).toBe(false);
    t = addGame(t, [1, 0, 0]);
    expect(tourOver(t)).toBe(true);
    expect(t.score).toEqual([2, 1, 0]);
    expect(leaders(t, 'high')).toEqual([0]);
    expect(leaders(t, 'low')).toEqual([2]);
    // Nothing is added once it's over.
    expect(addGame(t, [5, 5, 5])).toBe(t);
  });
  it('ties share the lead', () => {
    expect(leaders({ games: 2, played: 2, score: [1, 1, 0] }, 'high')).toEqual([0, 1]);
  });
  it('a damaged one from storage or a peer is refused', () => {
    expect(cleanTour({ games: 99, played: 0, score: [0, 0] }, 2)).toBeNull();
    expect(cleanTour({ games: 3, played: 1, score: [0] }, 2)).toBeNull();
    expect(cleanTour({ games: 3, played: 1, score: [1, 0] }, 2)).toEqual({ games: 3, played: 1, score: [1, 0] });
    expect(cleanTour(null, 2)).toBeNull();
  });
});

describe('rules presets with the tournament length', () => {
  const spec = { game: 'g', kind: 'rules', data: (raw: unknown) => (raw && typeof raw === 'object' ? { mode: String((raw as { mode?: unknown }).mode ?? 'classic') } : null) };
  it('a preset keeps the tournament length beside the rules, and gives it back apart', () => {
    const p = importPreset({ v: 1, id: 'a', game: 'g', kind: 'rules', name: 'x', data: { mode: 'chaos', tour: 5 }, updatedAt: 0 }, withTour(spec));
    expect(splitTour(p.data)).toEqual({ rules: { mode: 'chaos' }, tour: 5 });
  });
  it('an older preset (no length) or an unknown length leaves the tournament as it is', () => {
    expect(splitTour(withTour(spec).data({ mode: 'chaos' })!)).toEqual({ rules: { mode: 'chaos' }, tour: undefined });
    expect(splitTour(withTour(spec).data({ mode: 'chaos', tour: 4 })!).tour).toBeUndefined();
    expect(splitTour(withTour(spec).data({ mode: 'chaos', tour: 0 })!).tour).toBe(0);
    expect(withTour(spec).data(null)).toBeNull();
  });
  it('saved with the length', () => {
    expect(joinTour({ mode: 'chaos' }, 7)).toEqual({ mode: 'chaos', tour: 7 });
  });
});
